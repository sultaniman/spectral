# Browser benchmark

Run `pnpm benchmark` for the one-minute mono smoke scenario. Install the Playwright Chromium browser first with `pnpm exec playwright install chromium` if needed. The command builds the workspace and writes `benchmark-results/latest.json` and a timestamped report. Both are ignored by Git.

```sh
pnpm benchmark
pnpm benchmark -- --minutes=10 --channels=2 --sample-rate=48000
pnpm benchmark -- --full
```

The full matrix covers 1, 10, and 60 minute recordings in mono and stereo at 44.1 and 48 kHz. The longer fit scenarios may take considerable time.

Each scenario uses deterministic synthetic seekable PCM generated on demand, the actual tiled worker, controller and Canvas/SVG viewers. A synthetic waveform envelope is supplied to exercise SVG drawing. A separate generated one-minute PCM16 WAV records whole-buffer metadata parsing, browser decoding (including decoder buffer copies), and worker-side waveform extraction. Its size stays fixed as the range-readable workload grows.

The report records environment and analysis settings, individual source reads, completed worker jobs, viewer render samples and actions, plus percentile summaries in milliseconds and cache byte counters.

- First usable render is the first reported spectrogram content draw containing analysis data. Initial ready time measures completion of the requested viewport analysis.
- Navigation and display actions report ready time and elapsed time through two animation-frame opportunities, as well as cache counter changes, completed jobs, transferred bytes and long-task counts. A streaming reduction uses one worker job for multiple PCM blocks.
- Frame gaps include browser scheduling. Long-task reporting depends on browser support.
- The cache byte counters account for the session's retained tile and overview buffers. Total browser memory and temporary allocations require separate profiling.

Compare runs on the same machine and browser, with similar load and display settings. Use the timing observations to establish baselines before introducing performance thresholds.
