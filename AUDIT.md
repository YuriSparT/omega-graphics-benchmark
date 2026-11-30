# Release candidate audit - 0.2.1

## Previously observed validation

Version 0.2.0:
- 23 unit tests passed.
- Static screening passed.
- 10 offscreen runs completed.
- Seven Low-profile visual comparisons passed at 640 x 360.

These results do not certify version 0.2.1.

## Source and architecture review

The update is limited to the standalone benchmark.
No game engine, proprietary assets or external application
integration is required.

Runtime package dependencies remain empty.

Review the installed file tree and existing Git history
before authorizing public distribution.

## Automated installation checks

The updater runs syntax checks, unit tests and the static
audit against staged files and the installed project.

Actual console output determines the result.

## Release gates

- [ ] All local syntax checks and unit tests pass.
- [ ] Static screening passes.
- [ ] WebGPU and WebGL 2 render successfully.
- [ ] All 35 visual comparison pairs are reviewed.
- [ ] Offscreen scheduling changes are measured repeatedly.
- [ ] Heavy workload limits and cancellation are verified.
- [ ] Local recovery and deletion are verified.
- [ ] Full and summary exports are verified.
- [ ] Existing reports remain importable.
- [ ] Hardware labels require user consent.
- [ ] Every source file and repository path is reviewed.
- [ ] Copyright and MIT licensing rights are confirmed.
- [ ] CI action revisions and their dependencies are reviewed.
- [ ] Hosted CI passes after authorized repository setup.
- [ ] Repository owner explicitly approves publication.

## Limitations

Static screening is not a full security certification,
legal determination or substitute for manual source review.

No unobserved benchmark results, public adoption metrics
or hosted CI results are claimed.
