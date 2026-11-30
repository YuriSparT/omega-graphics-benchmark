import test from "node:test";
import assert from "node:assert/strict";

import {
  workload,validationPlan,batchSizeFor,VERSION
} from "../src/workloads.js";

import { createTaskYield } from "../src/scheduling.js";

import {
  validSnapshot,summarizeRun,summarizeValidation
} from "../src/storage.js";

import {
  parseReport,comparison,exportValidationCSV
} from "../src/report.js";

test("all 35 visual comparison pairs are unique",()=>{
  const jobs=validationPlan();

  assert.equal(jobs.length,35);
  assert.equal(new Set(jobs.map(JSON.stringify)).size,35);
});

test("shader complexity uses fullscreen geometry",()=>{
  const low=workload("Shader complexity","Low");
  const high=workload("Shader complexity","Extreme");

  assert.equal(low.count,1);
  assert.equal(high.count,1);
  assert.equal(high.vertices,6);
  assert.ok(high.loops>low.loops);
});

test("heavy workloads use smaller bounded batches",()=>{
  const light={
    scenario:"Instancing",preset:"Low",
    width:1280,height:720
  };

  const heavy={
    scenario:"Shader complexity",preset:"Extreme",
    width:3840,height:2160
  };

  assert.equal(batchSizeFor(light),8);
  assert.equal(batchSizeFor(heavy),1);
});

test("batch policy is independent of rendering API",()=>{
  const job={
    scenario:"Geometry",preset:"Ultra",
    width:2560,height:1440
  };

  assert.equal(
    batchSizeFor({...job,api:"WebGPU"}),
    batchSizeFor({...job,api:"WebGL2"})
  );
});

test("task polling yields and disposes safely",async()=>{
  const scheduler=createTaskYield();

  try {
    await scheduler.next();
    await scheduler.next();
  } finally {
    scheduler.close();
  }
});

test("local snapshot schema accepts validation-only results",()=>{
  assert.equal(validSnapshot({
    version:"0.2.1",runs:[],validations:[{}]
  }),true);
});

test("local snapshot rejects unsupported versions and sizes",()=>{
  assert.equal(validSnapshot({
    version:"0.2.0",runs:[],validations:[]
  }),false);

  assert.equal(validSnapshot({
    version:"0.2.1",runs:Array(41).fill({}),validations:[]
  }),false);
});

test("summary export preserves metrics without raw samples",()=>{
  const result=summarizeRun({
    throughputFPS:120,
    gpu:{meanMs:1.2},
    gpuRenderTimesMs:[1,1.4],
    waitTimesMs:[2,3]
  });

  assert.equal(result.throughputFPS,120);
  assert.equal(result.gpu.meanMs,1.2);
  assert.equal("gpuRenderTimesMs" in result,false);
  assert.equal("waitTimesMs" in result,false);
});

test("validation export excludes locally stored images",()=>{
  const result=summarizeValidation({
    withinTolerance:true,
    previews:{WebGPU:"image"}
  });

  assert.equal(result.withinTolerance,true);
  assert.equal("previews" in result,false);
});

test("older offscreen results remain importable but not comparable",()=>{
  const old=parseReport(JSON.stringify({
    schemaVersion:2,
    runs:[{
      method:"procedural-2",
      api:"WebGPU",
      scenario:"Shader complexity",
      preset:"Low",
      mode:"offscreen",
      width:2560,height:1440,
      status:"completed",
      throughputFPS:100
    }]
  }))[0];

  assert.equal(old.method,"procedural-2");

  assert.equal(comparison({
    ...old,method:VERSION,throughputFPS:200
  },old),null);
});

test("validation CSV exports comparison metrics",()=>{
  const csv=exportValidationCSV([{
    scenario:"Geometry",preset:"Low",
    withinTolerance:true
  }]);

  assert.ok(csv.includes("withinTolerance"));
  assert.ok(csv.includes('"Geometry"'));
  assert.ok(csv.includes('"true"'));
});
