import { test } from "node:test";
import assert from "node:assert/strict";
import { createLatestGate, keepSelection, pruneBatch, summariseBatchResults, toastLifetimeMs } from "./queue.ts";

test("only the newest request's response is applied", () => {
  const gate = createLatestGate();
  const poll = gate.begin(); // a poll starts...
  gate.bump(); // ...then a decision changes the queue locally
  const reload = gate.begin();
  assert.equal(gate.isCurrent(poll), false, "the stale poll lands late and is dropped");
  assert.equal(gate.isCurrent(reload), true);
});

test("a local change makes an in-flight response stale even with no newer request", () => {
  const gate = createLatestGate();
  const poll = gate.begin();
  gate.bump();
  assert.equal(gate.isCurrent(poll), false);
});

test("the batch keeps only reports that are still pending", () => {
  const batch = new Set(["a", "b", "c"]);
  const next = pruneBatch(batch, ["a", "c", "d"]);
  assert.deepEqual([...(next ?? [])].sort(), ["a", "c"]);
  assert.equal(pruneBatch(new Set(["a"]), ["a", "b"]), null, "unchanged → null, so React state isn't replaced");
});

test("batch reject summary counts failures by reason", () => {
  assert.deepEqual(summariseBatchResults([{ reportId: "a", ok: true }, { reportId: "b", ok: true }]), { text: "Rejected 2 reports.", ok: true });
  const mixed = summariseBatchResults([
    { reportId: "a", ok: true },
    { reportId: "b", ok: false, code: "failed-precondition", message: "Report already rejected" },
    { reportId: "c", ok: false, code: "failed-precondition", message: "Report already accepted" },
    { reportId: "d", ok: false, code: "not-found", message: "Report not found" },
  ]);
  assert.equal(mixed.ok, false);
  assert.equal(mixed.text, "Rejected 1 report. 3 failed: 2 already reviewed elsewhere, 1 not found.");
});

test("the OSM selection survives a reload, minus rows that went", () => {
  assert.deepEqual([...keepSelection(null, ["a", "b"])].sort(), ["a", "b"], "first load selects everything");
  assert.deepEqual([...keepSelection(new Set(["a"]), ["a", "b", "c"])], ["a"], "a deselected row stays deselected");
  assert.deepEqual([...keepSelection(new Set(["a", "gone"]), ["a", "b"])], ["a"]);
});

test("toasts with actions stay until dismissed", () => {
  assert.equal(toastLifetimeMs({ tone: "ok" }), 9_000);
  assert.equal(toastLifetimeMs({ tone: "error" }), 15_000);
  assert.equal(toastLifetimeMs({ tone: "ok", links: [{ label: "Download .osc" }] }), null);
});
