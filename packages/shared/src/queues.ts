export const QUEUE_NAMES = {
  ingestion: "ingestion-events",
  ingestionDlq: "ingestion-events-dlq",
  // FR-3.4 AI docs generation — same "don't block the hot path" shape as
  // ingestion: a slow/failed doc-generation run must never touch webhook
  // processing. See llm-integration.md §4/§7 for the flow this backs and
  // the tree_nodes review-status schema gap that currently blocks the
  // consuming processor from being more than a stub.
  docsGeneration: "docs-generation-jobs"
} as const;
