export interface SseFrame {
  event: string;
  data: string;
}

/**
 * Minimal `text/event-stream` framer — reads whatever NestJS's `@Sse()`
 * decorator writes (each event as `event: <type>\ndata: <json>\n\n`, with an
 * optional leading `id:` line this ignores since nothing here needs to
 * resume from a specific event id). Hand-rolled rather than a library
 * because the only reason to reach for one (native EventSource) is exactly
 * what's unusable here — EventSource can't set the Authorization header
 * every other request in this app relies on. See use-realtime-sync.ts, the
 * one consumer of this — it carries every real-time signal this app has
 * (new notifications and org/project domain events alike), not just
 * notifications, hence the generic name.
 */
export async function* parseSseStream(body: ReadableStream<Uint8Array>): AsyncGenerator<SseFrame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });

      let separatorIndex: number;
      while ((separatorIndex = buffer.indexOf("\n\n")) !== -1) {
        const rawFrame = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);

        let event = "message";
        const dataLines: string[] = [];
        for (const line of rawFrame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        if (dataLines.length > 0) yield { event, data: dataLines.join("\n") };
      }
    }
  } finally {
    reader.releaseLock();
  }
}
