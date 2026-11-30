import test from "node:test";
import assert from "node:assert/strict";

import {
  workload,PROFILES,SCENARIOS,LIMITS,makeTexture,VERSION
} from "../src/workloads.js";

import {
  timeStats,possibleCap,progressionLimit,comparePixels
} from "../src/analysis.js";

import {
  parseReport,csvCell,comparison,exportCSV
} from "../src/report.js";

test("all 35 workload configurations stay within limits",()=>{
  for(const scenario of SCENARIOS) {
    for(const preset of PROFILES) {
      const w=workload(scenario,preset);

      assert.ok(w.count<=LIMITS.maxInstances);
      assert.ok(w.triangles<=LIMITS.maxTriangles);
      assert.ok(w.loops<=LIMITS.maxIterations);
      assert.equal(w.mesh.length,w.vertices*8);
      assert.equal(w.instances.length,w.count*8);
      assert.ok(w.mesh.every(Number.isFinite));
      assert.ok(w.instances.every(Number.isFinite));
    }
  }
});

test("procedural workload is deterministic",()=>{
  const a=workload("Geometry","Low");
  const b=workload("Geometry","Low");

  assert.deepEqual(a.mesh,b.mesh);
  assert.deepEqual(a.instances,b.instances);
});

test("procedural texture is deterministic",()=>{
  const a=makeTexture(),b=makeTexture();

  assert.equal(a.pixels.length,256*256*4);
  assert.deepEqual(a,b);
});

test("invalid workload is rejected",()=>{
  assert.throws(()=>workload("Unknown","Extreme"));
  assert.throws(()=>workload("Geometry","Unknown"));
});

test("extreme geometry exceeds low geometry",()=>{
  assert.ok(
    workload("Geometry","Extreme").triangles>
    workload("Geometry","Low").triangles
  );
});

test("zero CPU duration remains a valid timing sample",()=>{
  assert.equal(timeStats([0,2,4]).meanMs,2);
  assert.equal(timeStats([]),null);
});

test("refresh cap detection is conservative",()=>{
  assert.equal(possibleCap(60,60),true);
  assert.equal(possibleCap(45,60),false);
  assert.equal(possibleCap(120,60),false);
  assert.equal(possibleCap(60,null),false);
});

test("progressive load stops at documented threshold",()=>{
  assert.ok(progressionLimit({
    status:"completed",
    mode:"offscreen",
    throughputFPS:45
  }));

  assert.equal(progressionLimit({
    status:"completed",
    mode:"offscreen",
    throughputFPS:120
  }),false);
});

test("pixel comparison rejects a blank frame",()=>{
  const data=new Uint8Array(400);

  assert.equal(comparePixels(data,data).withinTolerance,false);
});

test("matching non-flat images pass pixel tolerance",()=>{
  const data=new Uint8Array(400);

  for(let i=0;i<50;i++) data[i*4]=200;

  assert.equal(comparePixels(data,data).withinTolerance,true);
});

test("legacy JSON remains importable",()=>{
  const r=parseReport(JSON.stringify({
    schemaVersion:1,
    runs:[{
      api:"WebGPU",preset:"Low",width:1920,height:1080,
      status:"completed",metrics:{averageFPS:60}
    }]
  }))[0];

  assert.equal(r.method,"legacy-cubes");
  assert.equal(r.metrics.averageFPS,60);
});

test("invalid JSON schema is rejected",()=>{
  assert.throws(()=>parseReport('{"schemaVersion":99,"runs":[]}'));
});

test("only identical benchmark methods are compared",()=>{
  const a={
    method:VERSION,api:"WebGPU",scenario:"Geometry",
    mode:"presented",width:1920,height:1080,preset:"Low",
    status:"completed",durationSeconds:30,warmupSeconds:2,
    timers:true,liveChart:false,
    metrics:{averageFPS:60}
  };

  const b={...a,metrics:{averageFPS:50}};

  assert.ok(Math.abs(comparison(a,b)-20)<1e-8);
  assert.equal(comparison(a,{...b,method:"legacy-cubes"}),null);
  assert.equal(comparison(a,{...b,mode:"offscreen"}),null);
  assert.equal(comparison(a,{...b,timers:false}),null);
});

test("CSV handles formula injection and quotes",()=>{
  assert.ok(csvCell(" =2+2").includes("'"));
  assert.equal(csvCell('a"b'),'"a""b"');
});

test("offscreen export does not manufacture presented FPS",()=>{
  const csv=exportCSV([{
    method:VERSION,mode:"offscreen",throughputFPS:120
  }]);

  assert.ok(csv.includes("throughputFPS"));
  assert.ok(csv.includes('"120"'));
});
