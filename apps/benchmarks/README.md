# Browser benchmark

Run `pnpm benchmark` for the one-minute mono smoke scenario. Install the Playwright
Chromium browser first with `pnpm exec playwright install chromium` if needed. The command
builds the workspace and writes `benchmark-results/latest.json` and a timestamped report.
Both are ignored by Git.

```sh
pnpm benchmark
pnpm benchmark -- --minutes=10 --channels=2 --sample-rate=48000
pnpm benchmark -- --full
```

The full matrix covers 1, 10, and 60 minute recordings in mono and stereo at 44.1 and 48
kHz. The longer fit scenarios may take considerable time.

Each scenario uses deterministic synthetic seekable PCM generated on demand, the actual
tiled worker, controller and Canvas/SVG viewers. A synthetic waveform envelope is supplied
to exercise SVG drawing. A separate generated one-minute PCM16 WAV records whole-buffer
metadata parsing, browser decoding (including decoder buffer copies), and worker-side
waveform extraction. Its size stays fixed as the range-readable workload grows.

The report records environment and analysis settings, individual source reads, completed
worker jobs, viewer render samples and actions, plus percentile summaries in milliseconds
and cache byte counters.

- First usable render is the first reported spectrogram content draw containing analysis
  data. Initial ready time measures completion of the requested viewport analysis.
- Navigation and display actions report ready time and elapsed time through two
  animation-frame opportunities, as well as cache counter changes, completed jobs,
  transferred bytes and long-task counts. A streaming reduction uses one worker job for
  multiple PCM blocks.
- Frame gaps include browser scheduling. Long-task reporting depends on browser support.
- The cache byte counters account for the session's retained tile and overview buffers.
  Total browser memory and temporary allocations require separate profiling.
- The raster cache counters account for packed colored columns retained by the spectrogram
  viewer. Per-action deltas track reuse and capacity eviction independently of analysis
  tiles.

Compare runs on the same machine and browser, with similar load and display settings. Use
the timing observations to establish baselines before introducing performance thresholds.

## Recorded reference runs

On 2026-12-22, a full matrix and two later custom runs used an Apple M1 Max (10 logical
CPUs, 32 GiB), Darwin 27.2.0 arm64, Node 26.12.0 and headless Chromium 159.0.8154.6 at
device pixel ratio 1. The matching scenarios below use stereo 48 kHz synthetic PCM,
float32 power, a 1024-sample periodic Hann window and FFT, hop 256, 128 frames per tile,
16 tiles and a 64 MiB tile budget. Times are single observations, not thresholds or
evidence of causation.

| Scenario   | Full matrix first render / first fit ready | Later custom first render / first fit ready | Later fit reads / worker input / overview output |
| ---------- | ------------------------------------------ | ------------------------------------------- | ------------------------------------------------ |
| 10 minutes | 71.2 ms / 9,373.2 ms                       | 39.0 ms / 8,854.6 ms                        | 441 / 231,745,536 bytes / 8,396,784 bytes        |
| 60 minutes | 70.4 ms / 54,854.7 ms                      | 40.7 ms / 54,483.1 ms                       | 2,638 / 1,390,497,792 bytes / 8,396,784 bytes    |

The same runs recorded the following spectrogram content redraw and animation-frame gap
distributions. Counts are the number of content redraw samples; differences in sample
counts and run conditions limit direct comparisons.

| Scenario   | Content redraw P95, full → custom | Redraw samples, full → custom | Frame gap P95, full → custom | Custom peak raster bytes |
| ---------- | --------------------------------- | ----------------------------- | ---------------------------- | ------------------------ |
| 10 minutes | 24.1 → 4.8 ms                     | 263 → 42                      | 50.0 → 16.7 ms               | 4,364,184                |
| 60 minutes | 23.1 → 4.8 ms                     | 1,360 → 42                    | 50.0 → 16.8 ms               | 4,349,544                |

Each matching run recorded a peak of 8,404,992 bytes in analysis tiles and 16,801,776
bytes in tiles plus overview. Raster bytes are separate from these analysis cache
counters. Frame gaps include browser scheduling; these single-run observations do not
establish a performance guarantee.

First fit scanned the source in one streaming worker job and reported zero long tasks in
both later runs. Warm fit reported 0.1 ms and 0.2 ms ready time respectively, with no
reads or worker jobs and 896 raster cache hits in each. Action elapsed time includes two
animation-frame opportunities; warm fit elapsed was approximately 33 ms. The fixed-size
overview keeps retained output bounded, but first fit still reads and analyzes the
recording. These counters do not measure total browser memory or temporary allocations.

The full report was `benchmark-results/2026-12-22T17-26-22.079Z-full.json`; the later
reports were `benchmark-results/2026-12-22T17-42-42.901Z-custom.json` and
`benchmark-results/2026-12-22T17-44-03.278Z-custom.json`. Reports are ignored generated
artifacts and may not be present in another checkout. Reproduce the workloads with:

```sh
pnpm benchmark -- --full
pnpm benchmark -- --minutes=10 --channels=2 --sample-rate=48000
pnpm benchmark -- --minutes=60 --channels=2 --sample-rate=48000
```

The earlier full report predates raster-cache counters, so those counters cannot be
compared across all three reports. See the
[worker reductions](../../docs/adr/worker-reductions.md) and
[raster cache](../../docs/adr/canvas2d-raster-cache.md) decisions for implementation and
ownership constraints.
