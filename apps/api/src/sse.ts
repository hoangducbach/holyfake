import type { SSEStreamingApi } from "hono/streaming";

/**
 * The plumbing every SSE route shares: writes go out one at a time and in order, a heartbeat
 * comment keeps proxies from closing an idle stream, and `finished` resolves once the stream should
 * close (an `end` event was written, the client left, or a write failed).
 */
export function sseSession(stream: SSEStreamingApi, heartbeatSeconds: number) {
  let finish: () => void = () => {};
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let queue = Promise.resolve();
  const write = (frame: () => Promise<void>) => {
    // A failed write means the client is gone.
    queue = queue.then(frame).catch(() => finish());
    return queue;
  };
  const send = (event: string, data: unknown) =>
    write(() => stream.writeSSE({ event, data: JSON.stringify(data) }));
  const heartbeat = setInterval(
    () => write(() => stream.write(": hb\n\n").then(() => {})),
    heartbeatSeconds * 1000,
  );
  stream.onAbort(() => finish());
  void finished.then(() => clearInterval(heartbeat));
  return {
    send,
    /** Writes the `end` event, then finishes. */
    end: (reason: string) => {
      send("end", { reason }).then(() => finish());
    },
    finished,
  };
}
