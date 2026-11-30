export function summarize(samples) {
  if (!samples.length || samples.some(x => !Number.isFinite(x) || x <= 0)) {
    throw new Error("Invalid frame samples");
  }

  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = values =>
    values.reduce((sum, value) => sum + value, 0) / values.length;

  const average = mean(sorted);
  const percentile = p => sorted[Math.ceil(p * n) - 1];

  const low = fraction => {
    const count = Math.max(1, Math.ceil(n * fraction));
    return 1000 / mean(sorted.slice(-count));
  };

  return {
    sampleCount: n,
    averageFPS: 1000 / average,
    minimumFPS: 1000 / sorted[n - 1],
    maximumFPS: 1000 / sorted[0],
    low1FPS: low(0.01),
    low01FPS: low(0.001),
    meanFrameMs: average,
    medianFrameMs: n % 2
      ? sorted[(n - 1) / 2]
      : (sorted[n / 2 - 1] + sorted[n / 2]) / 2,
    p95FrameMs: percentile(0.95),
    p99FrameMs: percentile(0.99),
    standardDeviationMs: Math.sqrt(
      mean(sorted.map(x => (x - average) ** 2))
    ),
    framesOver33msPercent: 100 *
      sorted.filter(x => x > 1000 / 30).length / n,
    low01SmallSample: n < 1000
  };
}

export function toCSV(results) {
  const columns = [
    "api", "width", "height", "preset", "instances", "status",
    "sampleCount", "averageFPS", "minimumFPS", "maximumFPS",
    "low1FPS", "low01FPS", "meanFrameMs", "medianFrameMs",
    "p95FrameMs", "p99FrameMs", "standardDeviationMs",
    "framesOver33msPercent", "low01SmallSample", "setupMs"
  ];

  const cell = value => {
    let text = String(value ?? "");
    if (/^[=+@\-\t\r]/.test(text) && typeof value === "string") {
      text = "'" + text;
    }
    return '"' + text.replaceAll('"', '""') + '"';
  };

  return [
    columns.join(","),
    ...results.map(run => {
      const row = { ...run, ...run.metrics };
      return columns.map(key => cell(row[key])).join(",");
    })
  ].join("\r\n");
}
