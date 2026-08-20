import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("embedTexts", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns [] without touching the environment or SDK when given no texts", async () => {
    const { embedTexts } = await import("../voyage-client.js");
    await expect(embedTexts([], { inputType: "document" })).resolves.toEqual([]);
  });

  it("routes to the mock client and never constructs the real Voyage SDK when MOCK_EMBEDDINGS=true", async () => {
    vi.stubEnv("MOCK_EMBEDDINGS", "true");
    vi.stubEnv("VOYAGE_API_KEY", "");
    vi.doMock("voyageai", () => {
      throw new Error("voyageai SDK should not be imported when MOCK_EMBEDDINGS=true");
    });

    const { embedTexts } = await import("../voyage-client.js");
    const [vector] = await embedTexts(["hello"], { inputType: "document" });

    expect(vector).toHaveLength(1024);
  });

  it("throws when no key is configured and MOCK_EMBEDDINGS is not set", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "");
    vi.stubEnv("MOCK_EMBEDDINGS", "");

    const { embedTexts } = await import("../voyage-client.js");
    await expect(embedTexts(["hello"], { inputType: "document" })).rejects.toThrow(
      "VOYAGE_API_KEY is not configured"
    );
  });
});
