// Seeded, repeatable generator of real GitHub activity (pushes, branches,
// PRs, issues, comments) against tmp/testrepo, for stress-testing the
// ingestion pipeline beyond what manual git/gh testing can produce.
//
// Never resets tmp/testrepo — always builds on whatever state it's
// currently in. "Repeatable" means a given --seed always draws the same
// sequence of operation types/parameters, not identical resulting SHAs.
//
// Usage: pnpm simulate:github [--seed <n>] [--ops <n>]

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_DIR = resolve(__dirname, "../tmp/testrepo");
const EXPECTED_REMOTE_SLUG = "SumitJoshiGIT/testrepo";

// Only branches/PRs/issues under this prefix/tag are ever mutated or
// deleted by this script, so it can never touch a human-created ref like
// `feature/add-notes`.
const SIM_BRANCH_PREFIX = "sim";
const SIM_ISSUE_TAG = "[sim]";

const AUTHORS = [
  { name: "Ada Simuser", email: "ada.sim@example.com" },
  { name: "Grace Simuser", email: "grace.sim@example.com" },
  { name: "Lin Simuser", email: "lin.sim@example.com" },
  { name: "Marco Simuser", email: "marco.sim@example.com" },
];

const DIRS = ["src", "src/lib", "src/components", "docs"];
const WORDS = [
  "auth", "graph", "queue", "worker", "token", "cache", "stream", "notify",
  "parser", "router", "schema", "index", "store", "client", "event",
];

interface BranchInfo {
  hasOpenPr: boolean;
  prNumber?: number;
}

interface SimState {
  files: string[];
  branches: Map<string, BranchInfo>;
  openIssues: number[];
}

interface OpContext {
  rng: () => number;
  state: SimState;
  seed: number;
  opIndex: number;
}

interface OpResult {
  description: string;
  ref?: string;
}

// --- seeded PRNG (mulberry32) --------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function weightedPick<T>(rng: () => number, items: { item: T; weight: number }[]): T {
  const total = items.reduce((sum, i) => sum + i.weight, 0);
  let r = rng() * total;
  for (const i of items) {
    if (r < i.weight) return i.item;
    r -= i.weight;
  }
  return items[items.length - 1].item;
}

function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

// --- git/gh shell helpers -------------------------------------------------

function run(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { cwd: REPO_DIR, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function git(args: string[]): string {
  return run("git", args);
}

function gh(args: string[]): string {
  return run("gh", args);
}

function assertRepoReady(): void {
  if (!existsSync(join(REPO_DIR, ".git"))) {
    throw new Error(`${REPO_DIR} is not a git repository — refusing to run`);
  }
  const remote = git(["remote", "get-url", "origin"]);
  if (!remote.includes(EXPECTED_REMOTE_SLUG)) {
    throw new Error(`origin remote "${remote}" does not match expected ${EXPECTED_REMOTE_SLUG} — refusing to run`);
  }
}

function checkoutBranch(branchName: string): void {
  try {
    git(["checkout", branchName]);
  } catch {
    git(["checkout", "-b", branchName, `origin/${branchName}`]);
  }
  try {
    git(["pull", "origin", branchName, "--ff-only"]);
  } catch {
    // fine — a freshly created local branch has no upstream history to pull yet
  }
}

// --- content generation ----------------------------------------------------

function randomSlug(rng: () => number): string {
  return `${pick(rng, WORDS)}-${pick(rng, WORDS)}`;
}

function randomFilePath(rng: () => number, ext: string): string {
  const dir = pick(rng, DIRS);
  return `${dir}/${randomSlug(rng)}.${ext}`;
}

function randomFileContent(rng: () => number, path: string): string {
  const lines = randInt(rng, 3, 12);
  if (path.endsWith(".md")) {
    const out = [`# ${path}`, ""];
    for (let i = 0; i < lines; i++) out.push(`- note ${i}: ${randomSlug(rng)}`);
    return out.join("\n") + "\n";
  }
  const out = [`export const ${randomSlug(rng).replace(/-/g, "_")} = {`];
  for (let i = 0; i < lines; i++) out.push(`  field_${i}: ${randInt(rng, 0, 999)},`);
  out.push("};", "");
  return out.join("\n");
}

function writeGeneratedFile(path: string, content: string): void {
  mkdirSync(dirname(join(REPO_DIR, path)), { recursive: true });
  writeFileSync(join(REPO_DIR, path), content);
}

function modifyExistingFile(path: string, rng: () => number): void {
  const full = join(REPO_DIR, path);
  const existing = existsSync(full) ? readFileSync(full, "utf8") : "";
  const suffix = path.endsWith(".md")
    ? `- update ${randomSlug(rng)}\n`
    : `export const touched_${randInt(rng, 0, 99999)} = ${randInt(rng, 0, 999)};\n`;
  writeFileSync(full, existing + suffix);
}

function commit(message: string, rng: () => number): { sha: string; author: (typeof AUTHORS)[number] } {
  const author = pick(rng, AUTHORS);
  // Per-invocation -c override instead of `git config` so repo config never
  // gets mutated as a side effect of running this script repeatedly.
  git(["-c", `user.name=${author.name}`, "-c", `user.email=${author.email}`, "commit", "-m", message]);
  return { sha: git(["rev-parse", "HEAD"]), author };
}

// --- startup state reconciliation ------------------------------------------

function loadState(): SimState {
  git(["checkout", "main"]);
  git(["pull", "origin", "main", "--ff-only"]);

  const files = git(["ls-tree", "-r", "HEAD", "--name-only"]).split("\n").filter(Boolean);

  const branches = new Map<string, BranchInfo>();
  const remoteBranches = git(["branch", "-r", "--format=%(refname:short)"]).split("\n").filter(Boolean);
  for (const raw of remoteBranches) {
    const name = raw.replace(/^origin\//, "");
    if (name.startsWith(`${SIM_BRANCH_PREFIX}/`)) branches.set(name, { hasOpenPr: false });
  }

  const prs: { number: number; headRefName: string }[] = JSON.parse(
    gh(["pr", "list", "--state", "open", "--json", "number,headRefName"]),
  );
  for (const pr of prs) {
    if (branches.has(pr.headRefName)) branches.set(pr.headRefName, { hasOpenPr: true, prNumber: pr.number });
  }

  const issues: { number: number; title: string }[] = JSON.parse(
    gh(["issue", "list", "--state", "open", "--json", "number,title"]),
  );
  const openIssues = issues.filter((i) => i.title.startsWith(SIM_ISSUE_TAG)).map((i) => i.number);

  return { files, branches, openIssues };
}

// --- operations --------------------------------------------------------
// Each returns null when there's no eligible target (e.g. no open PR to
// comment on yet) — the main loop falls back to a push-to-main in that case,
// since that's always eligible.

async function opPushToMain(ctx: OpContext): Promise<OpResult> {
  const { rng, state } = ctx;
  git(["checkout", "main"]);
  git(["pull", "origin", "main", "--ff-only"]);

  const changeCount = randInt(rng, 1, 4);
  const changes: string[] = [];
  // Files touched by modify/rename/delete must predate this batch — picking
  // a file this same batch just `add`ed would hand git an uncommitted path
  // (git rm/mv on a staged-but-uncommitted file errors out). Each file is
  // also removed from the pool once used so one batch never double-touches it.
  const available = [...state.files];
  for (let i = 0; i < changeCount; i++) {
    const kind =
      available.length === 0
        ? "add"
        : weightedPick(rng, [
            { item: "add", weight: 50 },
            { item: "modify", weight: 30 },
            { item: "rename", weight: 10 },
            { item: "delete", weight: 10 },
          ]);

    if (kind === "add") {
      const path = randomFilePath(rng, pick(rng, ["ts", "md"]));
      writeGeneratedFile(path, randomFileContent(rng, path));
      git(["add", path]);
      state.files.push(path);
      changes.push(`add ${path}`);
    } else if (kind === "modify") {
      const idx = Math.floor(rng() * available.length);
      const path = available.splice(idx, 1)[0];
      modifyExistingFile(path, rng);
      git(["add", path]);
      changes.push(`modify ${path}`);
    } else if (kind === "rename") {
      const idx = Math.floor(rng() * available.length);
      const path = available.splice(idx, 1)[0];
      const ext = path.includes(".") ? path.split(".").pop()! : "ts";
      const newPath = randomFilePath(rng, ext);
      mkdirSync(dirname(join(REPO_DIR, newPath)), { recursive: true });
      git(["mv", path, newPath]);
      state.files = state.files.filter((f) => f !== path);
      state.files.push(newPath);
      changes.push(`rename ${path} -> ${newPath}`);
    } else {
      const idx = Math.floor(rng() * available.length);
      const path = available.splice(idx, 1)[0];
      git(["rm", path]);
      state.files = state.files.filter((f) => f !== path);
      changes.push(`delete ${path}`);
    }
  }

  const { sha, author } = commit(`chore(sim): ${changes.join(", ")}`, rng);
  git(["push", "origin", "main"]);
  return { description: `pushed ${changeCount} change(s) to main by ${author.name} (${changes.join(", ")})`, ref: sha };
}

async function opCreateBranch(ctx: OpContext): Promise<OpResult> {
  const { rng, state, seed, opIndex } = ctx;
  const branchName = `${SIM_BRANCH_PREFIX}/${seed}/${opIndex}-${randomSlug(rng)}`;

  git(["checkout", "main"]);
  git(["pull", "origin", "main", "--ff-only"]);
  git(["checkout", "-b", branchName]);

  const commitCount = randInt(rng, 1, 2);
  for (let i = 0; i < commitCount; i++) {
    const path = randomFilePath(rng, pick(rng, ["ts", "md"]));
    writeGeneratedFile(path, randomFileContent(rng, path));
    git(["add", path]);
    commit(`feat(sim): add ${path}`, rng);
    state.files.push(path);
  }

  git(["push", "-u", "origin", branchName]);
  state.branches.set(branchName, { hasOpenPr: false });
  git(["checkout", "main"]);
  return { description: `created branch ${branchName} with ${commitCount} commit(s)`, ref: branchName };
}

function eligibleBranches(state: SimState, predicate: (info: BranchInfo) => boolean): string[] {
  return [...state.branches.entries()].filter(([, info]) => predicate(info)).map(([name]) => name);
}

async function pushCommitToBranch(branchName: string, rng: () => number, state: SimState): Promise<{ sha: string; author: (typeof AUTHORS)[number]; path: string }> {
  checkoutBranch(branchName);
  const path = randomFilePath(rng, pick(rng, ["ts", "md"]));
  writeGeneratedFile(path, randomFileContent(rng, path));
  git(["add", path]);
  const { sha, author } = commit(`feat(sim): update ${path}`, rng);
  git(["push", "origin", branchName]);
  state.files.push(path);
  git(["checkout", "main"]);
  return { sha, author, path };
}

async function opPushToBranch(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, () => true);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const { sha, author, path } = await pushCommitToBranch(branchName, rng, state);
  return { description: `pushed ${path} to ${branchName} by ${author.name}`, ref: sha };
}

async function opPushToPrBranch(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const { sha, author, path } = await pushCommitToBranch(branchName, rng, state);
  return { description: `pushed ${path} to ${branchName} (open PR) by ${author.name} — expect synchronize`, ref: sha };
}

async function opDeleteBranch(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => !info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  git(["push", "origin", "--delete", branchName]);
  try {
    git(["branch", "-D", branchName]);
  } catch {
    // no local copy — fine
  }
  state.branches.delete(branchName);
  return { description: `deleted branch ${branchName} — expect a no-op branch-deletion push`, ref: branchName };
}

async function opOpenPr(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => !info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const title = `${SIM_ISSUE_TAG} ${randomSlug(rng)}`;
  const output = gh([
    "pr", "create",
    "--head", branchName,
    "--base", "main",
    "--title", title,
    "--body", "Automated test PR generated by scripts/simulate-github-activity.ts",
  ]);
  const prNumber = Number(output.match(/\/pull\/(\d+)/)?.[1]);
  state.branches.set(branchName, { hasOpenPr: true, prNumber });
  return { description: `opened PR #${prNumber} from ${branchName}`, ref: String(prNumber) };
}

async function opClosePr(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const info = state.branches.get(branchName)!;
  gh(["pr", "close", String(info.prNumber)]);
  state.branches.set(branchName, { hasOpenPr: false });
  return { description: `closed PR #${info.prNumber} (${branchName}) without merging`, ref: String(info.prNumber) };
}

async function opMergePr(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const info = state.branches.get(branchName)!;
  try {
    gh(["pr", "merge", String(info.prNumber), "--squash", "--delete-branch"]);
  } catch {
    return { description: `PR #${info.prNumber} (${branchName}) could not be merged (likely a conflict) — skipped` };
  }
  state.branches.delete(branchName);
  git(["fetch", "origin", "main"]);
  const mergeSha = git(["rev-parse", "origin/main"]);
  return {
    description: `merged PR #${info.prNumber} (${branchName}) via squash — also fires a push event to main (${mergeSha.slice(0, 7)})`,
    ref: mergeSha,
  };
}

async function opCommentPr(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  const candidates = eligibleBranches(state, (info) => info.hasOpenPr);
  if (candidates.length === 0) return null;
  const branchName = pick(rng, candidates);
  const info = state.branches.get(branchName)!;
  gh(["pr", "comment", String(info.prNumber), "--body", `Automated note: ${randomSlug(rng)}`]);
  return { description: `commented on PR #${info.prNumber} (${branchName}) — embedding-deferred no-op expected`, ref: String(info.prNumber) };
}

async function opOpenIssue(ctx: OpContext): Promise<OpResult> {
  const { rng, state } = ctx;
  const title = `${SIM_ISSUE_TAG} ${randomSlug(rng)}`;
  const output = gh(["issue", "create", "--title", title, "--body", "Automated test issue generated by scripts/simulate-github-activity.ts"]);
  const issueNumber = Number(output.match(/\/issues\/(\d+)/)?.[1]);
  if (issueNumber) state.openIssues.push(issueNumber);
  return { description: `opened issue #${issueNumber} — embedding-deferred no-op expected`, ref: String(issueNumber) };
}

async function opCloseIssue(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  if (state.openIssues.length === 0) return null;
  const issueNumber = pick(rng, state.openIssues);
  gh(["issue", "close", String(issueNumber)]);
  state.openIssues = state.openIssues.filter((n) => n !== issueNumber);
  return { description: `closed issue #${issueNumber}`, ref: String(issueNumber) };
}

async function opCommentIssue(ctx: OpContext): Promise<OpResult | null> {
  const { rng, state } = ctx;
  if (state.openIssues.length === 0) return null;
  const issueNumber = pick(rng, state.openIssues);
  gh(["issue", "comment", String(issueNumber), "--body", `Automated note: ${randomSlug(rng)}`]);
  return { description: `commented on issue #${issueNumber} — embedding-deferred no-op expected`, ref: String(issueNumber) };
}

// --- operation pool + main loop --------------------------------------------

const OPERATIONS: { type: string; weight: number; run: (ctx: OpContext) => Promise<OpResult | null> }[] = [
  { type: "push-main", weight: 20, run: opPushToMain },
  { type: "branch-create", weight: 15, run: opCreateBranch },
  { type: "branch-push", weight: 10, run: opPushToBranch },
  { type: "branch-delete", weight: 5, run: opDeleteBranch },
  { type: "pr-open", weight: 12, run: opOpenPr },
  { type: "pr-synchronize", weight: 10, run: opPushToPrBranch },
  { type: "pr-close", weight: 4, run: opClosePr },
  { type: "pr-merge", weight: 4, run: opMergePr },
  { type: "pr-comment", weight: 6, run: opCommentPr },
  { type: "issue-open", weight: 8, run: opOpenIssue },
  { type: "issue-close", weight: 4, run: opCloseIssue },
  { type: "issue-comment", weight: 6, run: opCommentIssue },
];

function parseArgs(argv: string[]): { seed?: number; ops: number } {
  let seed: number | undefined;
  let ops = 20;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed") seed = Number(argv[++i]);
    else if (argv[i] === "--ops") ops = Number(argv[++i]);
  }
  return { seed, ops };
}

async function main(): Promise<void> {
  const { seed: seedArg, ops } = parseArgs(process.argv.slice(2));
  const seed = seedArg ?? Date.now() % 1_000_000;

  console.log("=== simulate-github-activity ===");
  console.log(`seed=${seed} ops=${ops} repo=${EXPECTED_REMOTE_SLUG}`);
  console.log(`replay this exact sequence with: pnpm simulate:github --seed ${seed} --ops ${ops}\n`);

  assertRepoReady();
  const rng = mulberry32(seed);
  const state = loadState();

  const summary: Record<string, number> = {};
  const shas: string[] = [];

  for (let i = 1; i <= ops; i++) {
    const chosen = weightedPick(rng, OPERATIONS.map((o) => ({ item: o, weight: o.weight })));
    const ctx: OpContext = { rng, state, seed, opIndex: i };

    let result = await chosen.run(ctx);
    let actualType = chosen.type;
    if (!result) {
      console.log(`[${i}/${ops}] ${chosen.type}: no eligible target — falling back to push-main`);
      result = await opPushToMain(ctx);
      actualType = "push-main";
    }

    summary[actualType] = (summary[actualType] ?? 0) + 1;
    console.log(`[${i}/${ops}] ${actualType}: ${result.description}`);
    if (result.ref && /^[0-9a-f]{40}$/.test(result.ref)) shas.push(result.ref);

    // Self-paced — the GitHub API client has no built-in backoff, and gh's
    // own OAuth-token rate limit is separate from the worker's installation
    // token budget, but there's no reason to hammer either.
    await sleep(400 + Math.floor(rng() * 400));
  }

  console.log("\n=== summary ===");
  console.log(`seed: ${seed}`);
  for (const [type, count] of Object.entries(summary)) console.log(`  ${type}: ${count}`);
  console.log(`branches remaining: ${[...state.branches.keys()].join(", ") || "(none)"}`);
  console.log(`open issues remaining: ${state.openIssues.join(", ") || "(none)"}`);

  if (shas.length > 0) {
    console.log("\n=== manual verification ===");
    console.log("Confirm real per-file tree_nodes landed for the most recent commits, e.g.:\n");
    for (const sha of shas.slice(-5)) {
      console.log(
        `  SELECT path, node_hash, metrics FROM tree_nodes tn JOIN commit_trees ct ON ct.id = tn.commit_tree_id WHERE ct.commit_sha = '${sha}';`,
      );
    }
  }
}

main().catch((err) => {
  console.error("simulate-github-activity failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
