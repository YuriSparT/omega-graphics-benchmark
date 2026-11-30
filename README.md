# OMEGA Graphics Benchmark

Version 0.2.1

An independent, dependency-free browser graphics benchmark for
WebGPU and WebGL 2 developers.

## Getting started

Requirements:

- Python 3 for the local development server.
- Node.js 20 or later for automated tests.
- A compatible modern browser.

From the project directory:

    node --test
    node audit.mjs
    python -m http.server 8080 --bind 127.0.0.1

Open http://127.0.0.1:8080.

Choose rendering APIs, scenarios, profiles, resolutions and duration.
Use checkboxes to select multiple values.

## Features

- Native WebGPU and WebGL 2.
- Presented frame cadence and offscreen throughput.
- Optional hardware GPU timing.
- CPU submission timing.
- Five workload levels and four resolutions.
- Seven deterministic procedural scenarios.
- Progressive load testing.
- Live charts.
- JSON and CSV exports.
- Legacy and current JSON imports.
- Matched configuration comparison.
- Cross-renderer pixel-readback validation.

## Measurement methodology

### Presented mode

Consecutive requestAnimationFrame timestamps measure browser
frame cadence. This is not a guarantee of physical display presentation.

The baseline is measured over approximately 1.5 seconds with no
benchmark rendering. Results within 4 percent of the estimated
baseline are flagged as potentially refresh-limited.

Each run warms up for approximately two seconds and waits for
the warm-up GPU work before collecting samples.

Average FPS is 1000 divided by the mean positive frame interval.
Minimum and maximum FPS are reciprocals of the longest and
shortest interval.

The 1% and 0.1% low metrics use the reciprocal of the mean
of the slowest 1% and 0.1% of intervals, rounded up.

These tail metrics are less reliable with small sample counts.
At least 1000 frames are necessary for even one full 0.1% sample.

### CPU submission time

Measured using performance.now() around JavaScript rendering
and submission calls.

It includes command preparation and relevant instrumentation
overhead, but does not measure all CPU activity in a frame.

Zero samples may occur due to browser timer precision.

### GPU render time

WebGPU uses the optional timestamp-query feature with
beginning and end timestamps for the render pass.

WebGL 2 uses EXT_disjoint_timer_query_webgl2 around clearing
and drawing. Disjoint results are invalidated for the run.

Both implementations limit outstanding timing queries to eight.
Unavailable, incomplete or invalid timing is reported explicitly.
GPU timing is sampled rather than guaranteed for every frame.

GPU measurements cover the rendering operations, not the entire
browser compositor or display pipeline.

Timestamp precision and implementation details can differ.
The two API measurements are useful comparisons, not identical
hardware performance counters.

### Offscreen mode

Rendering targets an independent framebuffer or texture.

The loop is not scheduled by requestAnimationFrame. Work is
submitted in deterministic batches of one, two, four or eight
renders, depending on the workload and resolution. Both APIs
use the same policy. Each batch is fenced before further submissions.

The resulting throughput is completed renders per wall-clock
second. It includes CPU submission, synchronization, scheduling
and instrumentation overhead.

Amortized batch times must not be confused with individual
GPU frame times. Offscreen results do not claim presented FPS,
1% low FPS or 0.1% low FPS.

### Progressive testing

Profiles increase from Low to Extreme.

The suite stops higher profiles in a given configuration when:

- Median measured GPU time exceeds 16.67 ms; or
- Offscreen throughput falls below 60 renders/s; or
- Presented cadence falls below 90% of the unloaded baseline.

These are screening thresholds, not definitive identification
of a CPU or GPU bottleneck.

### Scenarios

Geometry: increasing sphere tessellation and object count.

Lighting: increasing directional lighting calculations.

Transparency: alpha-blended overlapping procedural cubes.

Particles: instanced camera-facing procedural quads.

Instancing: increasing numbers of instanced cubes.

Textures: deterministic texture sampling with increasing reads.

Shader complexity: fullscreen dependent fragment calculations with increasing iteration counts.

Both rendering APIs receive the same generated geometry,
instance data, texture and mathematical shading inputs.

The workloads use one instanced draw per render. They are
controlled synthetic workloads, not a complete game engine.

### Cross-renderer validation

The automated browser validation renders a fixed 640 x 360
offscreen scene at time 1.25 seconds with each API.

It compares RGB bytes after normalizing framebuffer row order.

The provisional tolerance requires:

- Non-flat images from both APIs.
- Mean absolute channel difference of at most four.
- At most three percent of pixels differing by more than
  twelve intensity levels in any RGB channel.

Passing these checks does not prove perfect rendering equivalence.
Review the actual images and driver-specific differences.

### Reproducibility

Compare matching versions, scenarios, modes, resolutions,
profiles, durations and instrumentation settings.

Disable live charts for less measurement interference.

Keep the tab visible and system power and thermal conditions
consistent. Repeat tests and report variability.

A single run is insufficient to establish a universal API ranking.

## Safety limits

- Maximum resolution: 3840 x 2160.
- Maximum instances: 65536.
- Maximum triangles per render: 2,000,000.
- Maximum shader iterations: 64.
- Maximum suite size: 40 runs.
- Maximum duration per run: 60 seconds.
- One to eight renders per offscreen batch.
- Maximum 120,000 measured renders per run.
- Fifteen-second GPU fence timeout.

Cancellation cannot preempt GPU commands already submitted.
Heavy workloads may affect device temperature and responsiveness.

## Import and export

Version 1 JSON reports can be inspected.

Only matching procedural-3 configurations can receive
automatic performance deltas.

Version 2 JSON exports include available raw samples.
CSV exports include flattened summary data.

Hardware labels are optional and manually supplied.
Do not include sensitive information.

Imports are limited to 64 MiB and 512 result entries. Use summary JSON for large reports.
Imported data is not executed.

## Privacy

No telemetry, accounts, network APIs or third-party assets.
The application operates locally in the browser.

The application does not request unmasked adapter identifiers.

## Validation

Run:

    node --test
    node audit.mjs

Then use Validate all 35 scene/profile pairs in a compatible browser.

Review actual output, test cancellation and unsupported API
handling, and validate each supported resolution.

No benchmark performance numbers are claimed by the source code.

## License

MIT. See LICENSE.

The repository owner must confirm licensing rights and the
copyright notice before public distribution.

## API references

- https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedFeatures
- https://developer.mozilla.org/en-US/docs/Web/API/EXT_disjoint_timer_query
- https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/clientWaitSync


## Release candidate measurement changes

WebGL 2 fence polling uses cooperative message tasks, with
periodic timer yields. This reduces reliance on nested
setTimeout scheduling but does not eliminate browser,
driver or operating-system scheduling effects.

Offscreen results record batch submission and completion-wait
times separately. Wait time may contain actual GPU work and
synchronization overhead; it is not an isolated GPU timer.
Neither value is subtracted to manufacture an adjusted score.

WebGPU timestamp precision may be quantized for privacy and
security. Timer resolution and sampling coverage are reported
as limitations. Zero-duration or unavailable GPU timings
must not be interpreted as unlimited performance.

GPU coverage is the number of valid GPU samples divided by
the number of measured renders. Incomplete samples are
identified as partial when applicable.

The fullscreen shader workload increases pixel processing
rather than increasing the object count at the same time.
The new workload method is procedural-3; previous versions
are importable but not directly comparable.

The sample safety cap can end measurement before the requested
duration. Actual elapsed time and the stop reason are exported.

## Local recovery

The latest suite and visual comparisons are saved to IndexedDB
after completed jobs, outside the timed measurement interval.

The recovery data remains in the same browser origin and may
be cleared using Clear local results or browser site settings.
Use a single active benchmark tab. Private browsing, storage
quota limits or browser eviction can prevent recovery.

Storage failures are reported. Export important results
before closing the application.

Manually entered hardware labels are saved only as part of
the user's opted-in benchmark data. Do not enter identifiers
or credentials.

All 35 scenario/profile pairs may be validated at 640 x 360.
The locally saved visual comparison selector displays actual
rendered PNG previews. JSON and validation CSV exports contain
the comparison metrics, not the stored PNG data.

Validation-only JSON export is supported.

## Continuous integration

The GitHub Actions workflow runs syntax checks, unit tests
and the static audit on Node.js 24 and 26.

It does not run real GPU benchmarks and does not publish
the application. Hosted CI remains unverified until the
workflow is executed in an authorized repository.
