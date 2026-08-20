import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "../encryption.js";

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("ENCRYPTION_KEY", randomBytes(32).toString("base64"));
});

describe("encrypt/decrypt", () => {
  it("round-trips a plaintext value", () => {
    const ciphertext = encrypt("xoxb-real-slack-bot-token");
    expect(decrypt(ciphertext)).toBe("xoxb-real-slack-bot-token");
  });

  it("produces a different ciphertext each time (random IV), but both decrypt correctly", () => {
    const a = encrypt("same plaintext");
    const b = encrypt("same plaintext");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("same plaintext");
    expect(decrypt(b)).toBe("same plaintext");
  });

  it("throws when the authTag has been tampered with", () => {
    const ciphertext = encrypt("secret");
    const [iv, authTag, data] = ciphertext.split(".");
    const tamperedTag = Buffer.from(authTag, "base64");
    tamperedTag[0] ^= 0xff;
    const tampered = [iv, tamperedTag.toString("base64"), data].join(".");
    expect(() => decrypt(tampered)).toThrow();
  });

  it("throws on a malformed encoded value", () => {
    expect(() => decrypt("not-a-valid-encoded-value")).toThrow("Malformed encrypted value");
  });

  it("throws when ENCRYPTION_KEY is not configured", () => {
    vi.unstubAllEnvs();
    expect(() => encrypt("x")).toThrow("ENCRYPTION_KEY is not configured");
  });

  it("throws when ENCRYPTION_KEY does not decode to 32 bytes", () => {
    vi.unstubAllEnvs();
    vi.stubEnv("ENCRYPTION_KEY", Buffer.from("too short").toString("base64"));
    expect(() => encrypt("x")).toThrow("must decode to 32 bytes");
  });
});
