export const QUEUE_NAMES = {
  ingestion: "ingestion-events",
  ingestionDlq: "ingestion-events-dlq",
  // FR-3.4 AI docs generation — same "don't block the hot path" shape as
  // ingestion: a slow/failed doc-generation run must never touch webhook
  // processing. See llm-integration.md §4/§7 for the flow this backs and
  // the tree_nodes review-status schema gap that currently blocks the
  // consuming processor from being more than a stub.
  docsGeneration: "docs-generation-jobs",
  // Outbound Slack Q&A — deliberately separate from `ingestion`, which is an
  // unrelated *inbound* concern (apps/worker/src/processors/slack.ts, still
  // a stub, stores Slack chat as embeddings). This queue exists so
  // SlackWebhookController can ack Slack's 3-second webhook window
  // immediately and let apps/worker do the real retrieval + synthesis +
  // chat.postMessage work asynchronously.
  slackQuery: "slack-query-events"
} as const;
