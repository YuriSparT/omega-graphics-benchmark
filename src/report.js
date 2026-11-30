import { PROFILES, SCENARIOS, VERSION } from "./workloads.js";

export const SCHEMA=2;

const numericKeys=[
  "sampleCount","averageFPS","minimumFPS","maximumFPS",
  "low1FPS","low01FPS","meanFrameMs","medianFrameMs",
  "p95FrameMs","p99FrameMs","standardDeviationMs",
  "framesOver33msPercent"
];

function number(x) {
  return typeof x==="number" && Number.isFinite(x) && x>=0
    ?x:null;
}

function readStats(value) {
  if(!value || typeof value!=="object") return null;

  const result={};

  for(const key of [
    "count","meanMs","medianMs","p95Ms","p99Ms",
    "minMs","maxMs","standardDeviationMs"
  ]) result[key]=number(value[key]);

  return result;
}

export function parseReport(source) {
  if(typeof source!=="string" || source.length>64*1024*1024) {
    throw new Error("Import is too large");
  }

  const doc=JSON.parse(source);

  if(
    !doc || ![1,2].includes(doc.schemaVersion) ||
    !Array.isArray(doc.runs) || doc.runs.length>512
  ) {
    throw new Error("Unsupported report schema");
  }

  return doc.runs.map(r=>{
    if(
      !r || !["WebGPU","WebGL2"].includes(r.api) ||
      !PROFILES.includes(r.preset) ||
      !Number.isInteger(r.width) ||
      !Number.isInteger(r.height) ||
      r.width<1 || r.height<1 ||
      r.width*r.height>3840*2160 ||
      !["completed","failed","unsupported","cancelled","skipped"]
        .includes(r.status)
    ) {
      throw new Error("Invalid report entry");
    }

    const legacy=doc.schemaVersion===1;

    if(!legacy && (
      !SCENARIOS.includes(r.scenario) ||
      !["presented","offscreen"].includes(r.mode)
    )) {
      throw new Error("Invalid scenario or mode");
    }

    const metrics={};

    for(const key of numericKeys) {
      metrics[key]=number(r.metrics?.[key]);
    }

    return {
      method:legacy?"legacy-cubes":
        [VERSION,"procedural-2"].includes(r.method)?r.method:"unknown",
      scenario:legacy?"Legacy cubes":r.scenario,
      mode:legacy?"presented":r.mode,
      api:r.api,
      width:r.width,
      height:r.height,
      preset:r.preset,
      status:r.status,
      durationSeconds:number(r.durationSeconds),
      warmupSeconds:number(r.warmupSeconds),
      batchSize:number(r.batchSize),
      timers:Boolean(r.timers),
      liveChart:Boolean(r.liveChart),
      metrics,
      throughputFPS:number(r.throughputFPS),
      cpu:readStats(r.cpu),
      gpu:readStats(r.gpu),
      gpuStatus:[
        "available","unsupported","disabled","disjoint",
        "partial","no-samples"
      ].includes(r.gpuStatus)?r.gpuStatus:null
    };
  });
}

export function signature(r) {
  return JSON.stringify([
    r.method,r.api,r.scenario,r.mode,
    r.width,r.height,r.preset,
    r.durationSeconds,r.warmupSeconds,
    r.batchSize??null,Boolean(r.timers),Boolean(r.liveChart)
  ]);
}

export function rate(r) {
  return r.mode==="offscreen"
    ?r.throughputFPS:r.metrics?.averageFPS;
}

export function comparable(current,previous) {
  if(
    current.method!==VERSION ||
    previous.method!==VERSION ||
    current.status!=="completed" ||
    previous.status!=="completed"
  ) return false;

  return signature(current)===signature(previous);
}

export function comparison(current,previous) {
  if(!comparable(current,previous)) return null;

  const a=rate(current), b=rate(previous);

  if(!Number.isFinite(a)||!Number.isFinite(b)||b<=0) {
    return null;
  }

  return (a/b-1)*100;
}

export function csvCell(value) {
  let s=String(value??"");

  if(
    typeof value==="string" &&
    (/^\s*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))
  ) s="'"+s;

  return '"'+s.replaceAll('"','""')+'"';
}

export function exportCSV(runs,hardware={}) {
  const columns=[
    "method","api","scenario","preset","mode",
    "width","height","status","instances","triangles",
    "shaderIterations","durationSeconds","warmupSeconds",
    "wallMs","setupMs","measuredFrames","batchSize",
    "averageFPS","minimumFPS","maximumFPS","low1FPS","low01FPS",
    "meanFrameMs","p95FrameMs","p99FrameMs",
    "standardDeviationMs","framesOver33msPercent",
    "throughputFPS","batchMeanMs","batchP95Ms",
    "cpuMeanMs","cpuP95Ms","gpuMeanMs","gpuP95Ms",
    "gpuSampleCount","gpuStatus","gpuCoverage",
    "batchWaitMeanMs","batchSubmissionMeanMs","stopReason",
    "refreshHz","possibleRefreshCap","gpuLabel","cpuLabel"
  ];

  const rows=runs.map(r=>({
    ...r,...r.metrics,
    batchMeanMs:r.batch?.meanMs,
    batchP95Ms:r.batch?.p95Ms,
    cpuMeanMs:r.cpu?.meanMs,
    cpuP95Ms:r.cpu?.p95Ms,
    gpuMeanMs:r.gpu?.meanMs,
    gpuP95Ms:r.gpu?.p95Ms,
    gpuSampleCount:r.gpu?.count,
    batchWaitMeanMs:r.wait?.meanMs,
    batchSubmissionMeanMs:r.batchSubmission?.meanMs,
    gpuLabel:hardware.gpu,
    cpuLabel:hardware.cpu
  }));

  return [
    columns.join(","),
    ...rows.map(row=>columns.map(k=>csvCell(row[k])).join(","))
  ].join("\r\n");
}


export function exportValidationCSV(values) {
  const columns = [
    "scenario","preset","width","height","timeSeconds",
    "meanAbsoluteDifference","differentPixelsPercent",
    "nonFlat","withinTolerance","status"
  ];

  return [
    columns.join(","),
    ...values.map(r=>columns.map(k=>csvCell(r[k])).join(","))
  ].join("\r\n");
}
