import { test } from "node:test";
import assert from "node:assert/strict";
import { createSseParser, nextBackoffMs, type SseEvent } from "./sse.ts";

test("parses events split across chunks", () => {
  const got: SseEvent[] = [];
  const push = createSseParser((e) => got.push(e));
  push('event: status\ndata: {"ready":true}\n\nevent: repo');
  push('rts\ndata: {"version":2}\n');
  assert.equal(got.length, 1, "the second event isn't finished until its blank line");
  push("\n");
  assert.deepEqual(got, [
    { event: "status", data: '{"ready":true}' },
    { event: "reports", data: '{"version":2}' },
  ]);
});

test("ignores comments and keep-alives, handles CRLF, defaults the event name", () => {
  const got: SseEvent[] = [];
  const push = createSseParser((e) => got.push(e));
  push(": keep-alive\n\n");
  push("data: hello\r\n\r\n");
  push("data:no-space\n\n");
  assert.deepEqual(got, [
    { event: "message", data: "hello" },
    { event: "message", data: "no-space" },
  ]);
});

test("joins multi-line data with newlines", () => {
  const got: SseEvent[] = [];
  createSseParser((e) => got.push(e))("event: x\ndata: a\ndata: b\n\n");
  assert.deepEqual(got, [{ event: "x", data: "a\nb" }]);
});

test("reconnect backoff grows and caps", () => {
  assert.equal(nextBackoffMs(0), 1_000);
  assert.equal(nextBackoffMs(1), 2_000);
  assert.equal(nextBackoffMs(3), 8_000);
  assert.equal(nextBackoffMs(10), 30_000);
});
