import { test } from "node:test";
import assert from "node:assert/strict";
import { commandAppliesIn, keyToCommand, nextCentre, type KeyInput } from "./keys.ts";

const k = (key: string, extra: Partial<KeyInput> = {}): KeyInput => ({
  key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, inTextField: false, ...extra,
});

test("navigation keys", () => {
  assert.deepEqual(keyToCommand(k("j"), "idle", false), { type: "next" });
  assert.deepEqual(keyToCommand(k("ArrowDown"), "accept", false), { type: "next" });
  assert.deepEqual(keyToCommand(k("k"), "idle", false), { type: "prev" });
  assert.deepEqual(keyToCommand(k("ArrowUp"), "idle", false), { type: "prev" });
});

test("digits pick cyphers when idle or accepting, presets when rejecting", () => {
  assert.deepEqual(keyToCommand(k("3"), "idle", false), { type: "cypher", digit: 3 });
  assert.deepEqual(keyToCommand(k("0"), "accept", false), { type: "cypher", digit: 0 });
  assert.deepEqual(keyToCommand(k("2"), "reject", false), { type: "preset", index: 1 });
  assert.equal(keyToCommand(k("0"), "reject", false), null);
});

test("Enter confirms only when a decision is staged; Shift overrides", () => {
  assert.equal(keyToCommand(k("Enter"), "idle", false), null);
  assert.deepEqual(keyToCommand(k("Enter"), "accept", false), { type: "confirm", override: false });
  assert.deepEqual(keyToCommand(k("Enter", { shiftKey: true }), "reject", false), { type: "confirm", override: true });
});

test("inside a text field only Esc and Enter do anything", () => {
  const t = { inTextField: true };
  assert.equal(keyToCommand(k("j", t), "accept", false), null);
  assert.equal(keyToCommand(k("3", t), "accept", false), null);
  assert.deepEqual(keyToCommand(k("Escape", t), "accept", false), { type: "cancel" });
  assert.deepEqual(keyToCommand(k("Enter", t), "accept", false), { type: "confirm", override: false });
  assert.equal(keyToCommand(k("Enter", t), "idle", false), null);
});

test("g prefix switches views and swallows anything else", () => {
  assert.deepEqual(keyToCommand(k("g"), "idle", false), { type: "goPrefix" });
  assert.deepEqual(keyToCommand(k("h"), "idle", true), { type: "view", view: "history" });
  assert.deepEqual(keyToCommand(k("o"), "idle", true), { type: "view", view: "osm" });
  assert.deepEqual(keyToCommand(k("q"), "idle", true), { type: "view", view: "queue" });
  assert.deepEqual(keyToCommand(k("s"), "idle", true), { type: "view", view: "status" });
  assert.deepEqual(keyToCommand(k("p"), "idle", true), { type: "view", view: "players" });
  assert.deepEqual(keyToCommand(k("b"), "idle", true), { type: "view", view: "postboxes" });
  assert.deepEqual(keyToCommand(k("f"), "idle", true), { type: "view", view: "flags" });
  assert.equal(keyToCommand(k("a"), "idle", true), null);
});

test("modifier chords are left to the browser", () => {
  assert.equal(keyToCommand(k("r", { ctrlKey: true }), "idle", false), null);
  assert.equal(keyToCommand(k("a", { metaKey: true }), "idle", false), null);
  assert.equal(keyToCommand(k("j", { altKey: true }), "idle", false), null);
});

test("letters", () => {
  assert.deepEqual(keyToCommand(k("a"), "idle", false), { type: "stageAccept" });
  assert.deepEqual(keyToCommand(k("r"), "accept", false), { type: "stageReject" });
  assert.deepEqual(keyToCommand(k("R", { shiftKey: true }), "idle", false), { type: "batchReject" });
  assert.deepEqual(keyToCommand(k("x"), "idle", false), { type: "toggleBatch" });
  assert.deepEqual(keyToCommand(k("v"), "accept", false), { type: "centreView" });
  assert.equal(keyToCommand(k("v", { inTextField: true }), "accept", false), null);
  assert.deepEqual(keyToCommand(k("?", { shiftKey: true }), "idle", false), { type: "help" });
  assert.equal(keyToCommand(k("z"), "idle", false), null);
});

test("Caps Lock doesn't change what a letter does", () => {
  // Caps Lock on: the browser reports "J"/"R" with no Shift held.
  assert.deepEqual(keyToCommand(k("J"), "idle", false), { type: "next" });
  assert.deepEqual(keyToCommand(k("R"), "idle", false), { type: "stageReject" }, "not batch reject");
  assert.deepEqual(keyToCommand(k("H"), "idle", true), { type: "view", view: "history" });
  // Caps Lock plus Shift gives a lower-case key with Shift held: still batch reject.
  assert.deepEqual(keyToCommand(k("r", { shiftKey: true }), "idle", false), { type: "batchReject" });
});

test("v cycles map, aerial and Street View, skipping aerial without a key", () => {
  assert.equal(nextCentre("map", true), "aerial");
  assert.equal(nextCentre("aerial", true), "street");
  assert.equal(nextCentre("street", true), "map");
  assert.equal(nextCentre("map", false), "street");
  assert.equal(nextCentre("aerial", false), "street", "a stale aerial choice still moves on");
});

test("/ focuses the search box of the current view", () => {
  assert.deepEqual(keyToCommand(k("/"), "idle", false), { type: "focusSearch" });
  assert.equal(keyToCommand(k("/", { inTextField: true }), "idle", false), null, "typing a slash in a field is just a slash");
});

test("report commands only act in Queue and History; other views keep their keys", () => {
  for (const view of ["osm", "flags", "players", "postboxes", "status"] as const) {
    assert.equal(commandAppliesIn({ type: "next" }, view), false, `j in ${view}`);
    assert.equal(commandAppliesIn({ type: "prev" }, view), false);
    assert.equal(commandAppliesIn({ type: "stageAccept" }, view), false);
    assert.equal(commandAppliesIn({ type: "centreView" }, view), false);
    assert.equal(commandAppliesIn({ type: "view", view: "queue" }, view), true, "g shortcuts work everywhere");
    assert.equal(commandAppliesIn({ type: "help" }, view), true);
    assert.equal(commandAppliesIn({ type: "goPrefix" }, view), true);
  }
  assert.equal(commandAppliesIn({ type: "focusSearch" }, "flags"), true);
  assert.equal(commandAppliesIn({ type: "focusSearch" }, "queue"), false, "the queue has no search box");
  assert.equal(commandAppliesIn({ type: "next" }, "queue"), true);
  assert.equal(commandAppliesIn({ type: "next" }, "history"), true);
  assert.equal(commandAppliesIn({ type: "toggleBatch" }, "history"), false, "batching is queue-only");
});
