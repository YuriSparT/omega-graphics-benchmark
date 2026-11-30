import {
  VERSION,PROFILES,SCENARIOS,RESOLUTIONS,LIMITS,workload,validationPlan
} from "./workloads.js";

import {
  createRenderer,detectCapabilities,Unavailable,checkAbort
} from "./renderers.js";

import { benchmark,detectCadence } from "./runner.js";
import { progressionLimit,comparePixels } from "./analysis.js";
import {
  SCHEMA,parseReport,comparison,rate,exportCSV,exportValidationCSV
} from "./report.js";

import {
  saveSnapshot,loadSnapshot,clearSnapshot,
  summarizeRun,summarizeValidation
} from "./storage.js";

const $=id=>document.getElementById(id);

let controller=null;
let runs=[];
let previous=[];
let capabilities=null;
let validations=[];
let hardware={};

const selected=id=>[
  ...$(id).querySelectorAll("input:checked")
].map(o=>o.value);

const fmt=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):"—";

function options(id,values,initial) {
  for(const value of values) {
    const option=document.createElement("option");
    option.value=value;
    option.textContent=value;
    option.selected=value===initial;
    $(id).append(option);
  }
}

options("scenarios",SCENARIOS,"Instancing");
options("profiles",PROFILES,"Medium");

for(const [id,title] of [
  ["apis","Rendering APIs"],
  ["resolutions","Resolution"],
  ["scenarios","Workload"],
  ["profiles","Profile"],
  ["modes","Measurement mode"]
]) {
  const select=$(id);
  const group=document.createElement("fieldset");
  const legend=document.createElement("legend");

  group.id=id;
  legend.textContent=title;
  group.append(legend);

  for(const option of select.options) {
    const label=document.createElement("label");
    const input=document.createElement("input");

    input.type="checkbox";
    input.value=option.value;
    input.checked=option.selected;

    label.append(input,document.createTextNode(option.textContent));
    group.append(label);
  }

  select.parentElement.replaceWith(group);
}

async function persist() {
  $("storageStatus").textContent="Saving local results...";

  try {
    await saveSnapshot({
      version:"0.2.1",
      runs,validations,capabilities,hardware
    });

    $("storageStatus").textContent="Local results saved.";

  } catch(error) {
    $("storageStatus").textContent=
      "Local storage failed. Export your results before closing.";
    console.error(error);
  }
}

function renderValidationList() {
  const select=$("validationSelect");

  select.replaceChildren();

  validations.forEach((v,i)=>{
    const option=document.createElement("option");
    option.value=String(i);
    option.textContent=`${v.scenario} / ${v.preset}`;
    select.append(option);
  });

  if(validations.length) {
    select.value=String(validations.length-1);
  }

  const passed=validations.filter(
    v=>v.withinTolerance===true
  ).length;

  $("validationCount").textContent=
    `${passed}/${validations.length} comparisons passed `+
    `(35 possible pairs).`;

  $("validation").textContent=JSON.stringify(
    validations.map(summarizeValidation),null,2
  );
}

let previewToken=0;

function showSavedPreview() {
  const token=++previewToken;
  const v=validations[Number($("validationSelect").value)];

  for(const [key,id] of [
    ["WebGPU","gpuPreview"],
    ["WebGL2","glPreview"]
  ]) {
    const canvas=$(id);
    const ctx=canvas.getContext("2d");
    ctx.clearRect(0,0,canvas.width,canvas.height);

    const data=v?.previews?.[key];

    if(typeof data!=="string" ||
       data.length>4000000 ||
       !data.startsWith("data:image/png;base64,")) continue;

    const image=new Image();

    image.onload=()=>{
      if(token!==previewToken) return;
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
    };

    image.src=data;
  }
}

$("validationSelect").addEventListener("change",showSavedPreview);

function status(message) {
  $("status").textContent=message;
}

function row(body,values) {
  const tr=document.createElement("tr");

  for(const value of values) {
    const td=document.createElement("td");
    td.textContent=String(value??"—");
    tr.append(td);
  }

  body.append(tr);
}

function refresh() {
  $("results").replaceChildren();

  for(const r of runs) {
    let delta=null;

    for(const old of previous) {
      delta=comparison(r,old);
      if(delta!==null) break;
    }

    row($("results"),[
      r.api,r.scenario,`${r.width}×${r.height}`,
      r.preset,r.mode,r.status,
      fmt(rate(r)),
      fmt(r.metrics?.minimumFPS),
      fmt(r.metrics?.maximumFPS),
      fmt(r.metrics?.low1FPS),
      fmt(r.metrics?.low01FPS),
      fmt(r.metrics?.p95FrameMs??r.amortizedBatch?.p95Ms),
      fmt(r.cpu?.meanMs,3),
      fmt(r.gpu?.meanMs,3),
      r.gpu?.count??"—",
      Number.isFinite(r.gpuCoverage)
        ?fmt(r.gpuCoverage*100,1)+"%":"—",
      fmt(r.wait?.meanMs,3),
      fmt(r.batchSubmission?.meanMs,3),
      r.gpuStatus??"—",
      r.mode==="presented"
        ?(r.possibleRefreshCap?"Possible":"Not detected")
        :"N/A",
      delta===null?"—":`${delta>=0?"+":""}${fmt(delta)}%`
    ]);
  }

  $("json").disabled=Boolean(controller)||
    (!runs.length&&!validations.length);

  $("jsonSummary").disabled=$("json").disabled;
  $("validationCSV").disabled=
    Boolean(controller)||!validations.length;
  $("csv").disabled=Boolean(controller)||!runs.length;
}

function refreshPrevious() {
  $("previous").replaceChildren();

  for(const r of previous) {
    row($("previous"),[
      r.api,r.scenario,`${r.width}×${r.height}`,
      r.preset,r.mode,fmt(rate(r))
    ]);
  }

  refresh();
}

function lock(busy) {
  for(const control of document.querySelectorAll(
    "#config input,#config select,#config button"
  )) control.disabled=busy;

  $("cancel").disabled=!busy;
  $("compare").disabled=busy;
  $("validate").disabled=busy;
  $("import").disabled=busy;
  $("clearLocal").disabled=busy;
  $("validationSelect").disabled=busy;

  $("gpuLabel").disabled=busy||!$("consent").checked;
  $("cpuLabel").disabled=busy||!$("consent").checked;

  refresh();
}

$("consent").addEventListener("change",()=>lock(false));

function hardwareLabels() {
  if(!$("consent").checked) return {};

  const output={};

  for(const [key,id] of [["gpu","gpuLabel"],["cpu","cpuLabel"]]) {
    const value=$(id).value.trim();

    if(
      /[\r\n\t]/.test(value) ||
      /[a-z]:[\\/]/i.test(value) ||
      /(?:sk-|ghp_|AKIA)[a-z0-9_-]{12,}/i.test(value)
    ) {
      throw new Error("Remove sensitive hardware labels");
    }

    if(value) output[key]=value.slice(0,100);
  }

  return output;
}

function draw(canvas,values,caption) {
  const c=canvas.getContext("2d");
  const w=canvas.width,h=canvas.height;

  c.clearRect(0,0,w,h);
  c.fillStyle="#a5b6ca";
  c.font="13px system-ui";
  c.fillText(caption,12,18);

  if(!values.length) return;

  const max=Math.max(1,...values)*1.1;
  c.strokeStyle="#314155";

  for(let i=1;i<=3;i++) {
    const y=24+(h-30)*i/4;
    c.beginPath(); c.moveTo(0,y); c.lineTo(w,y); c.stroke();
  }

  c.strokeStyle="#70b8ff";
  c.beginPath();

  values.forEach((v,i)=>{
    const x=i/Math.max(1,values.length-1)*(w-1);
    const y=h-6-v/max*(h-32);

    if(i===0) c.moveTo(x,y);
    else c.lineTo(x,y);
  });

  c.stroke();
  c.fillText(`Max ${fmt(max/1.1)}`,w-120,18);
}

function chart(samples,mode) {
  draw($("timeChart"),samples,
    mode==="offscreen"?"Amortized batch ms":"Frame interval ms"
  );

  draw($("fpsChart"),samples.map(x=>x>0?1000/x:0),
    mode==="offscreen"?"Batch renders/s":"Interval FPS"
  );

  $("liveLabel").textContent=
    mode==="offscreen"
      ?"Offscreen: batch wall time / completed renders."
      :"Presented: consecutive browser frame timestamps.";
}

function download(name,data,type) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement("a");

  a.href=url;
  a.download=name;
  document.body.append(a);
  a.click();
  a.remove();

  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function exportReport(summary) {
  download(
    summary
      ?"omega-benchmark-v021-summary.json"
      :"omega-benchmark-v021.json",
    JSON.stringify({
      schemaVersion:SCHEMA,
      version:"0.2.1",
      capabilities,hardware,
      runs:summary?runs.map(summarizeRun):runs,
      validations:validations.map(summarizeValidation)
    },null,2),
    "application/json"
  );
}

$("json").addEventListener("click",()=>exportReport(false));
$("jsonSummary").addEventListener("click",()=>exportReport(true));

$("validationCSV").addEventListener("click",()=>download(
  "omega-validation-v021.csv",
  exportValidationCSV(validations),"text/csv"
));

$("csv").addEventListener("click",()=>download(
  "omega-benchmark-v021.csv",
  exportCSV(runs,hardware),"text/csv"
));

$("import").addEventListener("change",async event=>{
  const file=event.target.files[0];

  if(!file) return;

  try {
    if(file.size>64*1024*1024) throw new Error("File too large");

    previous=parseReport(await file.text());

    $("importStatus").textContent=
      `Imported ${previous.length} results. `+
      "Only matching v0.2.1 configurations receive deltas.";

    refreshPrevious();

  } catch {
    $("importStatus").textContent=
      "Invalid or unsupported report. Import rejected.";
  }

  event.target.value="";
});

async function detect() {
  capabilities=await detectCapabilities();

  $("capabilities").textContent=
    JSON.stringify(capabilities,null,2);
}

$("detect").addEventListener("click",async()=>{
  if(controller) return;

  $("detect").disabled=true;

  try { await detect(); }
  catch { status("Capability detection failed."); }
  finally { $("detect").disabled=false; }
});

$("cancel").addEventListener("click",()=>controller?.abort());

function plan() {
  const apis=selected("apis");
  const resolutions=selected("resolutions");
  const scenarios=selected("scenarios");
  const modes=selected("modes");
  const progressive=$("progressive").checked;
  const profiles=progressive?PROFILES:selected("profiles");

  const seconds=Number($("duration").value);

  if(
    !apis.length||!resolutions.length||!scenarios.length||
    !modes.length||!profiles.length||
    !Number.isInteger(seconds)||seconds<5||seconds>60
  ) throw new Error("Invalid selection");

  const jobs=[];

  for(const mode of modes) {
    for(const scenario of scenarios) {
      for(const res of resolutions) {
        for(const api of apis) {
          for(const preset of profiles) {
            const [width,height]=RESOLUTIONS[res];

            jobs.push({
              method:VERSION,api,scenario,preset,
              mode,width,height,
              durationSeconds:seconds,
              warmupSeconds:2,
              timers:$("timers").checked,
              liveChart:$("live").checked,
              progressive
            });
          }
        }
      }
    }
  }

  if(jobs.length>LIMITS.maxJobs) {
    throw new Error("Select no more than 40 runs");
  }

  return jobs;
}

async function session(fn) {
  if(controller) return;

  controller=new AbortController();
  const signal=controller.signal;

  const visibility=()=>{
    if(document.hidden) controller?.abort();
  };

  document.addEventListener("visibilitychange",visibility);
  lock(true);

  try {
    if(document.hidden) controller.abort();

    await fn(signal);

  } catch(error) {
    status(signal.aborted?"Cancelled.":String(error.message));

  } finally {
    document.removeEventListener("visibilitychange",visibility);
    controller=null;
    lock(false);
  }
}

$("config").addEventListener("submit",event=>{
  event.preventDefault();

  let jobs;

  try {
    jobs=plan();

    if(runs.length && !confirm(
      "Replace the latest run history? Export it first if needed."
    )) return;

    hardware=hardwareLabels();
  } catch(error) {
    status(error.message);
    return;
  }

  session(async signal=>{
    runs=[];
    refresh();
    chart([],"presented");
    await persist();

    await detect();

    let refreshHz=null;

    if(jobs.some(j=>j.mode==="presented")) {
      status("Measuring unloaded browser frame cadence...");
      refreshHz=await detectCadence(signal);
      capabilities.baselineCadenceHz=refreshHz;

      $("capabilities").textContent=
        JSON.stringify(capabilities,null,2);
    }

    const stopped=new Map();

    for(let i=0;i<jobs.length;i++) {
      if(signal.aborted) break;

      const job=jobs[i];
      const key=[
        job.api,job.scenario,job.mode,job.width,job.height
      ].join("|");

      if(stopped.has(key)) {
        runs.push({
          ...job,status:"skipped",
          reason:stopped.get(key)
        });

        refresh();
        await persist();
        continue;
      }

      status(
        `Run ${i+1}/${jobs.length}: `+
        `${job.api} / ${job.scenario} / ${job.preset} / ${job.mode}`
      );

      const canvas=document.createElement("canvas");
      canvas.width=job.width;
      canvas.height=job.height;

      $("viewport").replaceChildren();

      if(job.mode==="presented") {
        $("viewport").append(canvas);
      } else {
        const label=document.createElement("p");
        label.textContent="Rendering to an offscreen framebuffer.";
        $("viewport").append(label);
      }

      let renderer=null;

      try {
        const w=workload(job.scenario,job.preset);
        const before=performance.now();

        renderer=await createRenderer(
          job.api,canvas,w,
          job.mode==="offscreen",job.timers
        );

        const setupMs=performance.now()-before;

        checkAbort(signal);

        const result=await benchmark(
          renderer,{...job,refreshHz},signal,chart
        );

        const run={
          ...job,...result,setupMs,
          status:"completed",
          instances:w.count,
          triangles:w.triangles,
          shaderIterations:w.loops,
          drawCallsPerRender:1
        };

        runs.push(run);

        if(job.progressive) {
          const reason=progressionLimit(run);

          if(reason) {
            run.progressionThreshold=reason;
            stopped.set(key,reason);
          }
        }

      } catch(error) {
        console.error(error);

        runs.push({
          ...job,
          status:signal.aborted?"cancelled":
            error instanceof Unavailable?"unsupported":"failed"
        });

      } finally {
        try { renderer?.dispose(); } catch {}
        $("viewport").replaceChildren();
        refresh();
      }

      // Save only after the measured workload has stopped.
      await persist();
    }

    status(signal.aborted
      ?"Cancelled. Completed results remain available."
      :"Suite finished. Review status and measurement limitations.");
  });
});

async function validateScene(scenario,preset,signal) {
  const w=workload(scenario,preset);
  const images=[];
  const previews={};
  previewToken++;

  for(const id of ["gpuPreview","glPreview"]) {
    const canvas=$(id);
    canvas.getContext("2d").clearRect(
      0,0,canvas.width,canvas.height
    );
  }

  for(const api of ["WebGPU","WebGL2"]) {
    checkAbort(signal);

    const canvas=document.createElement("canvas");
    canvas.width=640;
    canvas.height=360;

    let renderer;

    try {
      renderer=await createRenderer(api,canvas,w,true,false);
      renderer.render(1.25,false);

      await renderer.finish(signal);

      const image=await renderer.pixels();

      const target=api==="WebGPU"
        ?$("gpuPreview"):$("glPreview");

      target.getContext("2d").putImageData(
        new ImageData(new Uint8ClampedArray(image),640,360),0,0
      );

      images.push(image);
      previews[api]=target.toDataURL("image/png");

    } finally {
      renderer?.dispose();
    }
  }

  return {
    scenario,preset,
    width:640,height:360,
    timeSeconds:1.25,
    ...comparePixels(images[0],images[1]),
    previews
  };
}

async function validate(all) {
  await session(async signal=>{
    const jobs=all?validationPlan():[{
      scenario:selected("scenarios")[0]||"Instancing",
      preset:selected("profiles")[0]||"Low"
    }];

    if(all) {
      validations=[];
      renderValidationList();
      await persist();
    }

    for(let i=0;i<jobs.length;i++) {
      checkAbort(signal);

      const {scenario,preset}=jobs[i];

      status(
        `Validating ${i+1}/${jobs.length}: ${scenario} / ${preset}`
      );

      let result;

      try {
        result=await validateScene(scenario,preset,signal);
        result.status="completed";

      } catch(error) {
        if(signal.aborted) throw error;

        console.error(error);

        result={
          scenario,preset,
          status:error instanceof Unavailable?"unsupported":"failed"
        };
      }

      validations=validations.filter(
        v=>v.scenario!==scenario||v.preset!==preset
      );

      validations.push(result);

      renderValidationList();
      await persist();
      refresh();
    }

    status("Validation finished. Review each comparison.");
    showSavedPreview();
  });
}

$("compare").addEventListener("click",()=>validate(false));
$("validate").addEventListener("click",()=>validate(true));


$("clearLocal").addEventListener("click",()=>{
  if(!confirm("Clear locally saved benchmark results and images?")) {
    return;
  }

  session(async()=>{
    await clearSnapshot();

    runs=[];
    validations=[];
    previous=[];
    hardware={};
    capabilities=null;

    $("gpuLabel").value="";
    $("cpuLabel").value="";
    $("consent").checked=false;
    $("capabilities").textContent="Capabilities not yet checked.";
    $("importStatus").textContent="";

    refreshPrevious();
    renderValidationList();
    showSavedPreview();
    chart([],"presented");

    $("storageStatus").textContent="Local results cleared.";
    status("Ready.");
  });
});

session(async()=>{
  try {
    const saved=await loadSnapshot();

    if(!saved) {
      $("storageStatus").textContent="No previous local results.";
      return;
    }

    runs=saved.runs;
    validations=saved.validations;
    capabilities=saved.capabilities;
    hardware=saved.hardware||{};

    if(capabilities) {
      $("capabilities").textContent=
        JSON.stringify(capabilities,null,2);
    }

    if(hardware.gpu||hardware.cpu) {
      $("consent").checked=true;
      $("gpuLabel").value=hardware.gpu||"";
      $("cpuLabel").value=hardware.cpu||"";
    }

    const latest=[...runs].reverse().find(
      r=>r.status==="completed"
    );

    if(latest) {
      const samples=latest.mode==="offscreen"
        ?(latest.batchTimesMs||[]).slice(-240)
          .map(x=>x/latest.batchSize)
        :(latest.frameTimesMs||[]).slice(-240);

      chart(samples,latest.mode);
    }

    renderValidationList();
    showSavedPreview();
    refresh();

    $("storageStatus").textContent="Previous local results recovered.";
    status("Saved benchmark results recovered.");

  } catch(error) {
    $("storageStatus").textContent=
      "Recovery unavailable. New results can still be exported.";
    console.error(error);
  }
});
