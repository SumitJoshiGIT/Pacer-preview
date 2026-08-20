import { decrypt, getPathOwners, retrieveContext, synthesizeAnswer, type RetrievalCitation, type SlackQueryJob } from "@aetherintel/shared";
import { pool } from "../pipeline/pool.js";

const SLACK_API_BASE = "https://slack.com/api";

interface ChannelBinding {
  projectId: string;
  slackInstallationId: string;
}

interface Installation {
  orgId: string;
  botToken: string;
}

async function resolveChannelBinding(channelId: string): Promise<ChannelBinding | null> {
  const result = await pool.query<{ project_id: string; slack_installation_id: string }>(
    `SELECT project_id, slack_installation_id FROM slack_channel_projects WHERE channel_id = $1`,
    [channelId]
  );
  const row = result.rows[0];
  return row ? { projectId: row.project_id, slackInstallationId: row.slack_installation_id } : null;
}

async function resolveRepositoryId(projectId: string): Promise<string | null> {
  const result = await pool.query<{ id: string }>(`SELECT id FROM repositories WHERE project_id = $1`, [projectId]);
  return result.rows[0]?.id ?? null;
}

async function resolveInstallation(slackInstallationId: string): Promise<Installation | null> {
  const result = await pool.query<{ org_id: string; bot_access_token_encrypted: string }>(
    `SELECT org_id, bot_access_token_encrypted FROM slack_installations WHERE id = $1`,
    [slackInstallationId]
  );
  const row = result.rows[0];
  return row ? { orgId: row.org_id, botToken: decrypt(row.bot_access_token_encrypted) } : null;
}

async function postMessage(botToken: string, channel: string, threadTs: string, text: string): Promise<void> {
  const response = await fetch(`${SLACK_API_BASE}/chat.postMessage`, {
    method: "POST",
    headers: { Authorization: `Bearer ${botToken}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel, thread_ts: threadTs, text })
  });
  const data = (await response.json()) as { ok: boolean; error?: string };
  if (!data.ok) {
    console.error("[worker][slack] chat.postMessage failed", { channel, error: data.error });
  }
}

function formatCitations(citations: RetrievalCitation[]): string {
  if (citations.length === 0) {
    return "";
  }
  const lines = citations.map((citation) => `• (${citation.sourceType}) ${citation.id}`);
  return `\n\n*Sources:*\n${lines.join("\n")}`;
}

/**
 * Delegation: only fires when the answer actually cited a graph-derived
 * structural (source_type: 'code') result — a pure discussion-history
 * answer has no single file to attribute ownership of. Resolves the
 * citation's node_hash back to a path, folds ownership for just that path
 * (getPathOwners, packages/shared/src/ownership), then checks
 * slack_identity_links for a real Slack @mention — falling back to naming
 * the owner in plain text when no identity link exists (see the Slack bot
 * plan's Context section for why most PR/review-only contributors can't be
 * auto-linked).
 */
async function resolveDelegationLine(orgId: string, repositoryId: string, citations: RetrievalCitation[]): Promise<string | null> {
  const codeCitation = citations.find((citation) => citation.sourceType === "code");
  if (!codeCitation) {
    return null;
  }

  const pathResult = await pool.query<{ path: string | null }>(`SELECT path FROM tree_nodes WHERE node_hash = $1 LIMIT 1`, [
    codeCitation.id
  ]);
  const path = pathResult.rows[0]?.path;
  if (!path) {
    return null;
  }

  const [topOwner] = await getPathOwners(pool, repositoryId, path);
  if (!topOwner) {
    return null;
  }

  let mention = topOwner.authorName ?? topOwner.authorEmail ?? "an unknown author";
  if (topOwner.authorEmail) {
    const linkResult = await pool.query<{ slack_user_id: string }>(
      `SELECT slack_user_id FROM slack_identity_links WHERE org_id = $1 AND git_author_email = $2`,
      [orgId, topOwner.authorEmail]
    );
    const slackUserId = linkResult.rows[0]?.slack_user_id;
    if (slackUserId) {
      mention = `<@${slackUserId}>`;
    }
  }

  const sharePct = Math.round(topOwner.share * 100);
  return `\n\n_Likely owner of \`${path}\`: ${mention} (${sharePct}% of recent changes)_`;
}

/**
 * Answers a Slack question end to end: resolve which project the channel is
 * bound to, retrieve + synthesize (packages/shared, same logic apps/api's
 * RetrievalService uses), append citations + a delegation line, post one
 * final message back to Slack (buffered, not streamed — Slack has no
 * token-streaming UI primitive worth building against).
 */
export async function processSlackQueryEvent(job: SlackQueryJob): Promise<void> {
  const binding = await resolveChannelBinding(job.channelId);
  if (!binding) {
    console.log("[worker][slack] channel not bound to a project — skipping", { channelId: job.channelId });
    return;
  }

  const [repositoryId, installation] = await Promise.all([
    resolveRepositoryId(binding.projectId),
    resolveInstallation(binding.slackInstallationId)
  ]);
  if (!repositoryId || !installation) {
    console.log("[worker][slack] no repository or Slack installation resolved — skipping", {
      channelId: job.channelId,
      projectId: binding.projectId
    });
    return;
  }

  const context = await retrieveContext(pool, job.question, repositoryId);
  const answerText = await synthesizeForSlack(job.question, context.text);
  const delegationLine = await resolveDelegationLine(installation.orgId, repositoryId, context.citations);
  const message = `${answerText}${formatCitations(context.citations)}${delegationLine ?? ""}`;

  await postMessage(installation.botToken, job.channelId, job.threadTs, message);
}

async function synthesizeForSlack(question: string, contextText: string): Promise<string> {
  try {
    const result = await synthesizeAnswer({ question, context: contextText });
    if (result.ok) {
      let buffered = "";
      for await (const chunk of result.stream) {
        buffered += chunk;
      }
      return buffered || "_(no answer generated)_";
    }
    return degradedAnswer(contextText);
  } catch (err) {
    // Known gap (.dev/errors-retrieval-llm-fallback-gap.md): a
    // missing-provider-key config error throws instead of the graceful
    // {ok:false} fallback runWithFallback is supposed to produce. Caught
    // here so a BullMQ job never fails/retry-loops over this — degrade to
    // raw context instead, same as the {ok:false} branch above.
    console.error("[worker][slack] synthesizeAnswer threw unexpectedly", err);
    return degradedAnswer(contextText);
  }
}

function degradedAnswer(contextText: string): string {
  return contextText
    ? `${contextText}\n\n_(AI synthesis isn't available right now — showing raw retrieved context.)_`
    : "I couldn't find anything relevant, and AI synthesis isn't available right now.";
}
