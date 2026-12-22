# Chunked STFT and incremental analysis

## Context

The existing [batch STFT](core-and-stft.md) and [Web Worker analysis](web-worker-analysis.md) accept in-memory PCM. Long recordings require bounded range reads and a result representation that can be consumed progressively. The `AudioSource` contract already exposes absolute sample offsets, channel metadata, optional length, seekability, and cancellation.

## Decision

`stftChunks(source, options, execution)` exposes an asynchronous iterator of `{ startFrame, result }` pairs. Each result contains independently owned coefficient buffers and standard STFT metadata. `startFrame` is the absolute analysis frame index. The time axis begins at `startFrame * (hopSize / sampleRate)`. Results remain frame-major and use the same coefficient precision, normalization, window and frequency coordinates as batch analysis.

For `K` output frames, window length `W`, and hop `H`, the reader requires at most `W + (K - 1) * H` input samples per channel. Successive blocks retain the overlapping samples needed by the next frame and read only the additional samples. A short read establishes EOF for an unknown-length source. A source with a declared length must fulfill requests up to that length. At EOF, emit every remaining frame whose start is inside the source and zero-pad its incomplete window, matching the batch convention.

With `W = 6`, `H = 2`, and `K = 2`, each full block requires eight samples. The next block retains samples 4 through 7.

```text
sample index   0 1 2 3 4 5 6 7 8 9 10 11
frame 0        x x x x x x
frame 1            x x x x x x
frame 2                x x x x x x
frame 3                    x x x x x  x
block 0        [-------------]
block 1                [--------------]
                       ^-----^
                       retained
```

The reader supports seekable half-open analysis-frame ranges via `startFrame` and `endFrame`. It reads any right-hand halo needed to compute the last requested frame. A sequential source starts at analysis frame zero and is read in order. The iterator pulls one block at a time and performs no speculative reads while the consumer holds a yielded result.

`readStftBlocks` and `stftBlock` expose the same input-block and analysis-kernel boundary for execution adapters. `analyzeAudioSource` in `@spectral/workers` accepts STFT and scalar spectrogram plans, including magnitude, power, Mel, and explicit-reference decibel conversion. It runs one block per worker job, using the existing copying, transfer, cancellation, and termination lifecycle. Each returned scalar tile can be passed directly to the visualization model with its absolute time axis.

## Resource bounds and ownership

The default maximum tile contains 256 analysis frames. Individual reads request at most 65,536 samples per channel. `maxInputBytes` defaults to 64 MiB per PCM block, and `maxOutputBytes` bounds result value arrays per transform and tile, using the existing core default of 128 MiB. For worker plans, set this limit in `plan.execution`. Scratch space, provider buffers, overlap and transfer copies, and consumer-retained output are additional memory costs. Consumers can choose tighter limits to match their application.

The reader owns its overlap storage. Each yielded PCM block and result owns its visible buffers independently of later blocks. Consuming a result and releasing it permits bounded working memory regardless of source duration. The optional `AbortSignal` is propagated to source reads and worker jobs. Early iterator return stops subsequent reads and work.

The dense controller remains available for complete results. Incremental callers can render a tile independently or request a bounded seekable range. The [viewport-driven tile cache decision](viewport-driven-tile-cache.md) extends bounded seekable ranges with shared cache access and navigation. Stateful feature transforms such as spectral flux require explicit cross-tile state before offering equivalent incremental APIs.

## Verification

Compare individual tiles and their concatenated values against the existing batch implementation, including overlapping windows, short tails, both PCM precisions, and known and unknown lengths. Check sequential read offsets, read caps, seekable ranges, cancellation and consumer backpressure. In Chromium, validate the worker pipeline and each scalar tile's global time metadata through the visualization model.
