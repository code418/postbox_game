import { test } from "node:test";
import assert from "node:assert/strict";
import { metresBetween } from "./geo.ts";

test("distance between two points, in metres", () => {
  assert.equal(metresBetween({ lat: 51.5, lng: -0.12 }, { lat: 51.5, lng: -0.12 }), 0);
  // One thousandth of a degree of latitude is about 111 m anywhere.
  assert.ok(Math.abs(metresBetween({ lat: 51.5, lng: -0.12 }, { lat: 51.501, lng: -0.12 }) - 111.2) < 0.5);
  // Longitude shrinks with latitude: about 69 m per thousandth at 51.5°N.
  assert.ok(Math.abs(metresBetween({ lat: 51.5, lng: -0.12 }, { lat: 51.5, lng: -0.119 }) - 69.2) < 0.5);
});
