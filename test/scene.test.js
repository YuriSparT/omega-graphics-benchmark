import test from "node:test";
import assert from "node:assert/strict";
import { makeCube, makeInstances, PRESETS } from "../src/scene.js";

test("procedural cube contains 36 vertices", () => {
  assert.equal(makeCube().length, 36 * 6);
});

test("instance generation is deterministic", () => {
  assert.deepEqual(makeInstances(512), makeInstances(512));
});

test("all workload presets have valid instance data", () => {
  for (const count of Object.values(PRESETS)) {
    const data = makeInstances(count);
    assert.equal(data.length, count * 8);
    assert.ok(data.every(Number.isFinite));
  }
});
