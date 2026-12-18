import { test } from "node:test";
import assert from "node:assert/strict";
import type { OpsStatusDto } from "../../functions/src/_reviewTypes";
import { unpackedNextStep } from "./status.ts";

type U = OpsStatusDto["unpacked"];
const base: U = {
  year: 2026, availableFrom: "2026-12-19", availableUntil: "2027-01-15", open: false,
  enabledFlag: false, notifyFlag: false, built: null, launchPushSent: false,
};
const built = { throughDate: "2026-12-18", generatedAtMs: 1, players: 21, totalClaims: 3489 };

test("before the window: it builds itself", () => {
  assert.match(unpackedNextStep(base, "2026-12-10"), /builds itself at 03:00 on 19 December/);
});

test("open but not built: force-run the build", () => {
  assert.match(unpackedNextStep({ ...base, open: true }, "2026-12-19"), /force-run/);
});

test("built: switch on unpacked_enabled, then unpacked_notify_enabled", () => {
  assert.match(unpackedNextStep({ ...base, open: true, built }, "2026-12-19"), /unpacked_enabled/);
  assert.match(unpackedNextStep({ ...base, open: true, built, enabledFlag: true }, "2026-12-19"), /unpacked_notify_enabled.*10:00/);
});

test("pushed, closed, or the template unreadable", () => {
  assert.match(unpackedNextStep({ ...base, open: true, built, enabledFlag: true, notifyFlag: true, launchPushSent: true }, "2026-12-20"), /Launch push sent/);
  assert.match(unpackedNextStep({ ...base, open: true, built, enabledFlag: true, notifyFlag: true }, "2026-12-19"), /waiting for the 10:00/);
  assert.match(unpackedNextStep({ ...base, built }, "2027-01-20"), /Closed on 15 January/);
  assert.match(unpackedNextStep({ ...base, open: true, built, enabledFlag: null, notifyFlag: null }, "2026-12-19"), /Can't read the client template/);
});
