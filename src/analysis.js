export function timeStats(samples) {
  const a=samples.filter(
    x=>Number.isFinite(x) && x>=0
  ).sort((x,y)=>x-y);

  if(!a.length) return null;

  const mean=a.reduce((s,x)=>s+x,0)/a.length;

  return {
    count:a.length,
    meanMs:mean,
    medianMs:a.length%2
      ?a[(a.length-1)/2]
      :(a[a.length/2-1]+a[a.length/2])/2,
    p95Ms:a[Math.ceil(a.length*0.95)-1],
    p99Ms:a[Math.ceil(a.length*0.99)-1],
    minMs:a[0],
    maxMs:a[a.length-1],
    standardDeviationMs:Math.sqrt(
      a.reduce((s,x)=>s+(x-mean)**2,0)/a.length
    )
  };
}

export function possibleCap(fps,hz) {
  return Number.isFinite(fps) &&
    Number.isFinite(hz) && hz>0 &&
    fps/hz>=0.96 && fps/hz<=1.04;
}

export function progressionLimit(result) {
  if(result.status!=="completed") return false;

  if(result.gpu?.medianMs>1000/60) {
    return "GPU median exceeds 16.67 ms";
  }

  if(result.mode==="offscreen") {
    if(result.throughputFPS<60) {
      return "Offscreen throughput below 60 renders/s";
    }
  } else if(
    result.refreshHz &&
    result.metrics.averageFPS<result.refreshHz*0.9
  ) {
    return "Presented cadence below 90% of baseline";
  }

  return false;
}

export function comparePixels(a,b) {
  if(!a.length || a.length!==b.length || a.length%4) {
    throw new Error("Invalid image data");
  }

  let sum=0, different=0, visibleA=0, visibleB=0;

  for(let i=0;i<a.length;i+=4) {
    let peak=0, variationA=0, variationB=0;

    for(let j=0;j<3;j++) {
      const d=Math.abs(a[i+j]-b[i+j]);
      sum+=d;
      peak=Math.max(peak,d);

      variationA=Math.max(variationA,Math.abs(a[i+j]-a[j]));
      variationB=Math.max(variationB,Math.abs(b[i+j]-b[j]));
    }

    if(peak>12) different++;
    if(variationA>12) visibleA++;
    if(variationB>12) visibleB++;
  }

  const count=a.length/4;
  const meanAbsoluteDifference=sum/(count*3);
  const differentPixelsPercent=different/count*100;
  const nonFlat=visibleA>count*0.01 && visibleB>count*0.01;

  return {
    meanAbsoluteDifference,
    differentPixelsPercent,
    nonFlat,
    withinTolerance:
      nonFlat &&
      meanAbsoluteDifference<=4 &&
      differentPixelsPercent<=3
  };
}
