import { describe, expect, it, vi } from "vitest";
import { PostgresIdempotencyStore } from "../pipeline/idempotency.js";

describe("PostgresIdempotencyStore", () => {
  describe("hasProcessed", () => {
    it("returns true when the row's status is 'done'", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ status: "done" }] });
      const store = new PostgresIdempotencyStore({ query } as never);

      await expect(store.hasProcessed("delivery-1")).resolves.toBe(true);
      expect(query.mock.calls[0][0]).toContain("SELECT status FROM ingestion_idempotency");
      expect(query.mock.calls[0][1]).toEqual(["delivery-1"]);
    });

    it("returns false when the row exists but is still 'processing'", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [{ status: "processing" }] });
      const store = new PostgresIdempotencyStore({ query } as never);

      await expect(store.hasProcessed("delivery-1")).resolves.toBe(false);
    });

    it("returns false when no row exists at all (never claimed)", async () => {
      const query = vi.fn().mockResolvedValue({ rows: [] });
      const store = new PostgresIdempotencyStore({ query } as never);

      await expect(store.hasProcessed("delivery-1")).resolves.toBe(false);
    });
  });

  describe("markProcessed", () => {
    it("sets status='done' and completed_at=now() for the given delivery_id", async () => {
      const query = vi.fn().mockResolvedValue({});
      const store = new PostgresIdempotencyStore({ query } as never);

      await store.markProcessed("delivery-1");

      expect(query.mock.calls[0][0]).toContain("UPDATE ingestion_idempotency");
      expect(query.mock.calls[0][0]).toContain("status = 'done'");
      expect(query.mock.calls[0][1]).toEqual(["delivery-1"]);
    });
  });
});
