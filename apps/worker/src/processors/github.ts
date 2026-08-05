export async function processGithubEvent(payload: unknown): Promise<void> {
  console.log("[worker] processing github event", {
    hasPayload: Boolean(payload)
  });
}
