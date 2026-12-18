// A minimal server-sent events reader. EventSource can't send the dashboard's
// X-Review-Token header, so the stream is read with fetch and parsed here.

export interface SseEvent {
  event: string;
  data: string;
}

/** Returns a function to feed text chunks; complete events go to `onEvent`. */
export function createSseParser(onEvent: (e: SseEvent) => void): (chunk: string) => void {
  let buffer = "";
  let event = "";
  let data: string[] = [];
  return (chunk: string) => {
    buffer += chunk;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      if (line === "") {
        if (data.length > 0) onEvent({ event: event || "message", data: data.join("\n") });
        event = "";
        data = [];
        continue;
      }
      if (line.startsWith(":")) continue; // a comment (keep-alive)
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
  };
}

/** Delay before reconnect attempt `n` (0-based): 1 s, 2 s, 4 s ... capped at 30 s. */
export function nextBackoffMs(attempt: number): number {
  return Math.min(30_000, 1_000 * 2 ** attempt);
}
