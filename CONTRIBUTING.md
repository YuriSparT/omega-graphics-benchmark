# Contributing

This project welcomes independently authored improvements to
browser graphics benchmarking.

## Development

Use the local HTTP server described in README.md.

Before proposing a change:

1. Run node --test.
2. Run node audit.mjs.
3. Test WebGPU and WebGL 2 where available.
4. Run the browser cross-renderer validation for all 35 pairs.
5. Review the actual rendered images.
6. Test cancellation, resource cleanup and unsupported capabilities.
7. Verify JSON/CSV exports and legacy imports.

## Benchmark integrity

Never fabricate measurements, downloads, users or contributions.

Record workload settings, browser, device and test conditions
when sharing performance results.

Keep timing methods explicitly separated.

New workloads should use deterministic and equivalent inputs
across rendering APIs.

Do not remove unfavorable results or silently change workload
quality to improve scores.

## Ownership

Contribute only code and materials you have the right to license.

Do not include proprietary game code, confidential files,
third-party assets without permission, credentials or private paths.

New dependencies require license and security review.

Keep changes focused and documented.


## Release candidate review

Test local recovery by completing a short suite, closing
the page and reopening the same local origin.

Test validation-only export, summary export, storage failure
handling and comparison with older report methods.

Performance comparisons require repeated runs with matching
workloads and documented system conditions. Offscreen
throughput is not displayed FPS.

Review CI action commit pins and permissions before updating
the workflow.
