import { describe, expect, it } from "vitest";
import { parseSseStream } from "./sse-client";

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const frames = [];
  for await (const frame of parseSseStream(stream)) frames.push(frame);
  return frames;
}

describe("parseSseStream", () => {
  it("parses a single event+data frame", async () => {
    const frames = await collect(streamOf(['event: notification\ndata: {"id":"n-1"}\n\n']));
    expect(frames).toEqual([{ event: "notification", data: '{"id":"n-1"}' }]);
  });

  it("defaults to event type 'message' when none is given", async () => {
    const frames = await collect(streamOf(['data: {"id":"n-1"}\n\n']));
    expect(frames[0].event).toBe("message");
  });

  it("parses multiple frames delivered in a single chunk", async () => {
    const frames = await collect(
      streamOf(['event: ping\ndata: {}\n\nevent: notification\ndata: {"id":"n-2"}\n\n']),
    );
    expect(frames).toEqual([
      { event: "ping", data: "{}" },
      { event: "notification", data: '{"id":"n-2"}' },
    ]);
  });

  it("reassembles a single frame split across multiple chunks", async () => {
    const frames = await collect(streamOf(["event: notif", "ication\ndata: {\"id\"", ':"n-3"}\n\n']));
    expect(frames).toEqual([{ event: "notification", data: '{"id":"n-3"}' }]);
  });

  it("ignores an id: line and frames with no data line", async () => {
    const frames = await collect(streamOf(["id: 5\nevent: ping\n\n", 'event: notification\ndata: {"id":"n-4"}\n\n']));
    expect(frames).toEqual([{ event: "notification", data: '{"id":"n-4"}' }]);
  });

  it("yields nothing for an empty stream", async () => {
    const frames = await collect(streamOf([]));
    expect(frames).toEqual([]);
  });
});
