export async function processSlackEvent(payload: unknown): Promise<void> {
  console.log("[worker] processing slack event", {
    hasPayload: Boolean(payload)
  });
}
