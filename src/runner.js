import { summarize } from "./metrics.js";
import {
  timeStats,possibleCap
} from "./analysis.js";
import { checkAbort } from "./renderers.js";
import { LIMITS,batchSizeFor } from "./workloads.js";

function nextFrame(signal) {
  return new Promise((resolve,reject)=>{
    let id;

    function abort() {
      cancelAnimationFrame(id);
      signal.removeEventListener("abort",abort);
      reject(new DOMException("Cancelled","AbortError"));
    }

    if(signal.aborted) {
      reject(new DOMException("Cancelled","AbortError"));
      return;
    }

    signal.addEventListener("abort",abort,{once:true});

    id=requestAnimationFrame(t=>{
      signal.removeEventListener("abort",abort);
      resolve(t);
    });
  });
}

export async function detectCadence(signal) {
  const samples=[];
  let previous=await nextFrame(signal);
  const start=previous;

  do {
    const now=await nextFrame(signal);
    const delta=now-previous;

    if(delta>0) samples.push(delta);
    previous=now;

  } while(previous-start<1500 && samples.length<300);

  const stats=timeStats(samples);

  return stats?.medianMs>0?1000/stats.medianMs:null;
}

export async function benchmark(renderer,job,signal,progress) {
  const warmupMs=2000;
  const durationMs=job.durationSeconds*1000;
  const frameTimes=[];
  const cpuTimes=[];
  const batchTimes=[];
  const batchCounts=[];
  const waitTimes=[];
  const submissionTimes=[];

  let measuredFrames=0;
  let lastProgress=0;
  let start;

  function submit(t,measure) {
    checkAbort(signal);

    const before=performance.now();
    renderer.render(t,measure);
    const elapsed=performance.now()-before;

    if(measure) cpuTimes.push(elapsed);
  }

  function update(series,now) {
    if(now-lastProgress<1000) return;
    lastProgress=now;

    if(job.liveChart) progress(series.slice(-240),job.mode);
  }

  if(job.mode==="presented") {
    const warmStart=await nextFrame(signal);
    let now=warmStart;

    while(now-warmStart<warmupMs) {
      now=await nextFrame(signal);
      submit((now-warmStart)/1000,false);
    }

    await renderer.wait(signal);

    start=await nextFrame(signal);
    submit(0,false);

    let previous=start;

    while(previous-start<durationMs &&
          measuredFrames<LIMITS.maxSamples) {
      now=await nextFrame(signal);

      if(now>previous) {
        frameTimes.push(now-previous);
        submit((now-start)/1000,true);
        measuredFrames++;
      }

      previous=now;
      update(frameTimes,now);
    }

    await renderer.finish(signal);

    const metrics=summarize(frameTimes);
    const gpu=renderer.gpuSamples();

    return {
      metrics,
      wallMs:previous-start,
      measuredFrames,
      refreshHz:job.refreshHz,
      possibleRefreshCap:possibleCap(
        metrics.averageFPS,job.refreshHz
      ),
      cpu:timeStats(cpuTimes),
      gpu:timeStats(gpu),
      gpuStatus:renderer.timerStatus()==="available" &&
        gpu.length<measuredFrames
        ?"partial":renderer.timerStatus(),
      gpuCoverage:job.timers && measuredFrames
        ?gpu.length/measuredFrames:null,
      stopReason:measuredFrames>=LIMITS.maxSamples
        ?"sample-limit":"duration",
      frameTimesMs:frameTimes,
      cpuSubmissionTimesMs:cpuTimes,
      gpuRenderTimesMs:gpu
    };
  }

  // Offscreen mode does not use requestAnimationFrame.
  // Only completed, fenced batches contribute to throughput.

  const batchSize=batchSizeFor(job);

  async function batch(measure,origin) {
    const before=performance.now();

    for(let i=0;i<batchSize;i++) {
      submit((performance.now()-origin)/1000,measure);
    }

    const submitted=performance.now();
    await renderer.wait(signal);
    const completed=performance.now();

    return {
      total:completed-before,
      submission:submitted-before,
      wait:completed-submitted
    };
  }

  const warmStart=performance.now();

  while(performance.now()-warmStart<warmupMs) {
    await batch(false,warmStart);
  }

  start=performance.now();
  let elapsed=0;

  do {
    const timing=await batch(true,start);

    batchTimes.push(timing.total);
    waitTimes.push(timing.wait);
    submissionTimes.push(timing.submission);
    batchCounts.push(batchSize);
    measuredFrames+=batchSize;

    elapsed=performance.now()-start;

    update(
      batchTimes.slice(-240).map(x=>x/batchSize),
      performance.now()
    );

  } while(elapsed<durationMs &&
          measuredFrames+batchSize<=LIMITS.maxSamples);

  await renderer.finish(signal);

  const gpu=renderer.gpuSamples();

  return {
    throughputFPS:measuredFrames*1000/elapsed,
    wallMs:elapsed,
    measuredFrames,
    batchSize,
    batch:timeStats(batchTimes),
    amortizedBatch:timeStats(batchTimes.map(x=>x/batchSize)),
    cpu:timeStats(cpuTimes),
    gpu:timeStats(gpu),
    gpuStatus:renderer.timerStatus()==="available" &&
        gpu.length<measuredFrames
        ?"partial":renderer.timerStatus(),
      gpuCoverage:job.timers && measuredFrames
        ?gpu.length/measuredFrames:null,
      stopReason:measuredFrames>=LIMITS.maxSamples
        ?"sample-limit":"duration",
    wait:timeStats(waitTimes),
    batchSubmission:timeStats(submissionTimes),
    waitTimesMs:waitTimes,
    batchSubmissionTimesMs:submissionTimes,
    batchTimesMs:batchTimes,
    batchFrameCounts:batchCounts,
    cpuSubmissionTimesMs:cpuTimes,
    gpuRenderTimesMs:gpu
  };
}
