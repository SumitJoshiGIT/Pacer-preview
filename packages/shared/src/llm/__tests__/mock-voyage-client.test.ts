import { describe, expect, it } from "vitest";
import { mockEmbedTexts } from "../mock-voyage-client.js";

describe("mockEmbedTexts", () => {
  it("returns an empty array for empty input", async () => {
    await expect(mockEmbedTexts([])).resolves.toEqual([]);
  });

  it("returns a 1024-dimension vector per input text", async () => {
    const [vector] = await mockEmbedTexts(["hello world"]);
    expect(vector).toHaveLength(1024);
  });

  it("is deterministic: the same text always yields the same vector", async () => {
    const [first] = await mockEmbedTexts(["const x = 1;"]);
    const [second] = await mockEmbedTexts(["const x = 1;"]);
    expect(first).toEqual(second);
  });

  it("produces different vectors for different texts", async () => {
    const [a, b] = await mockEmbedTexts(["const x = 1;", "const y = 2;"]);
    expect(a).not.toEqual(b);
  });

  it("returns unit-normalized vectors", async () => {
    const [vector] = await mockEmbedTexts(["some document text"]);
    const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
    expect(magnitude).toBeCloseTo(1, 5);
  });
});
