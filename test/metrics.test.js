import test from "node:test";
import assert from "node:assert/strict";
import { summarize, toCSV } from "../src/metrics.js";

test("constant frame pacing produces consistent FPS", () => {
  const result = summarize(Array(1000).fill(20));

  assert.equal(result.averageFPS, 50);
  assert.equal(result.minimumFPS, 50);
  assert.equal(result.maximumFPS, 50);
  assert.equal(result.low1FPS, 50);
  assert.equal(result.low01FPS, 50);
  assert.equal(result.standardDeviationMs, 0);
  assert.equal(result.low01SmallSample, false);
});

test("variable frame pacing is measured correctly", () => {
  const result = summarize([10, 20, 30, 40]);

  assert.equal(result.averageFPS, 40);
  assert.equal(result.minimumFPS, 25);
  assert.equal(result.maximumFPS, 100);
  assert.equal(result.medianFrameMs, 25);
  assert.equal(result.p99FrameMs, 40);
  assert.equal(result.low01SmallSample, true);
});

test("slow tail detects an isolated long frame", () => {
  const result = summarize([...Array(999).fill(10), 100]);

  assert.equal(result.low01FPS, 10);
  assert.ok(result.low1FPS < result.averageFPS);
});

test("invalid samples are rejected", () => {
  for (const samples of [[], [0], [-1], [NaN], [Infinity]]) {
    assert.throws(() => summarize(samples));
  }
});

test("CSV export escapes formula-like strings", () => {
  const csv = toCSV([{ api: "=1+1", status: "completed" }]);

  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes("averageFPS"));
});
