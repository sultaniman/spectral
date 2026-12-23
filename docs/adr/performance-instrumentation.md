# Performance instrumentation and browser benchmarks

## Context

The analysis pipeline supports whole-buffer and seekable chunked sources. The shared
viewer renders Canvas2D spectrograms and SVG waveforms on the browser's main thread. A
wide viewport can request a reduced-resolution overview in addition to the bounded
full-resolution cache.

Before changing these execution and rendering paths, we need repeatable measurements of
their latency, throughput, memory usage, and responsiveness.

## Decision

Keep production measurements local and opt-in where observation requires extra timing
work. The worker client reports elapsed job time and worker execution duration, which are
measured independently using each context's monotonic clock. The elapsed time includes
client-side preparation, worker initialization, messaging, execution, result delivery, and
worker cleanup. Transferred byte counts describe the payloads and can be accumulated
across jobs. For streaming reductions, one job can transfer multiple acknowledged input
blocks; see the [worker reduction decision](worker-reductions.md).

The tiled analysis session exposes cumulative cache counters alongside current retained
tile and overview bytes. Hits and misses count tile membership for each changed detail
target range or when returning from overview mode. Evictions count tiles removed to admit
new ones. These values describe buffers retained by the session. Caller-retained
snapshots, temporary allocations, browser decoding buffers, and worker allocations may
increase process memory independently of the cache budget.

Viewer render samples record the cost of the animation-frame callback and indicate when
the content surface was redrawn. Content timings include numerical cell lookup, intensity
mapping, raster allocation and upload, or waveform preparation and SVG updates, as
applicable. Overlay-only changes can be measured with the same interface. Spectrogram
samples also expose raster cache lookups, misses, capacity evictions, retained columns and
bytes; benchmark actions report their deltas. See the
[raster cache decision](canvas2d-raster-cache.md) for cache ownership and invalidation.
Completion of a draw callback is a JavaScript-side milestone; presentation by the browser
compositor may occur later.

The [browser benchmark harness](../../apps/benchmarks/README.md) exercises the production
controller, worker, and viewer packages with deterministic, range-readable synthetic PCM.
A separate encoded WAV workload measures the browser's whole-buffer decoding and waveform
extraction paths. Reports retain workload configuration and runtime information so results
can be compared under equivalent conditions.

Use the benchmark results to decide whether to optimize worker lifecycle, aggregation,
rasterization, cache resolution, or audio decoding. Report timings and distributions
without imposing pass/fail latency thresholds until representative baselines are
available.

## Measurement conventions

- Measure durations in milliseconds and buffer sizes in bytes.
- Describe the sample rate, channel count, recording length, analysis plan, cache budget,
  plot size, and device pixel ratio.
- Distinguish initial visible content, completed analysis for the requested viewport, and
  the next render opportunity.
- Report scheduled animation-frame gaps as a responsiveness indicator. Use long-task
  observations when the browser supports them.
- Compare cold and warm viewport requests, full-recording fit, and display-only changes
  with the same analysis settings.
- Compare known retained buffer bytes independently of any optional browser memory
  estimate.

## References

- [Monotonic browser performance clock](https://developer.mozilla.org/en-US/docs/Web/API/Performance/now)
- [PerformanceObserver supported entry types](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceObserver/supportedEntryTypes_static)
- [Browser animation frame scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- [Long animation frame timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/Long_animation_frame_timing)
