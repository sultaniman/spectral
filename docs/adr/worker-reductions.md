# Worker-side waveform and spectrogram reductions

## Context

The [waveform envelope](waveform-envelope-and-svg.md) and [spectrogram overview](spectrogram-overview.md) reduce many audio samples or analysis frames to a compact display representation. The initial browser benchmarks identified expensive work during overview preparation, including source reads and aggregation on the main thread. The viewer also extracted waveform extrema synchronously during content drawing.

## Decision

Each reduction uses one dedicated analysis worker for its complete job. A caller supplies bounded PCM blocks sequentially, awaiting acknowledgement before requesting and transferring the next block. The worker retains only the reduction accumulators and the current block's intermediate results. At completion it transfers the compact result buffers and the client terminates the worker.

Spectrogram overview jobs retain the original transform plan, scalar or decibel quantity, precision, and absolute frame coordinates. Each computed STFT block updates the maximum for its global time bucket and frequency bin. Buckets can span block boundaries, so their accumulated values remain in the worker until the entire source has been consumed. The existing detailed tile provider and independent overview byte budget still govern display availability.

A persistent overview worker uses blocks of up to 512 analysis frames, further constrained by the input and transform budgets. The smaller blocks reduce uninterrupted PCM preparation on the caller thread. They eliminated the long tasks observed in the ten-minute synthetic stereo workload while retaining a faster first-fit time than the original per-chunk worker approach.

`extractWaveformEnvelope` accepts in-memory PCM or a known-length range-readable source. The waveform reduction uses the same absolute bucket edges as `waveformEnvelope`, preserving exact minimum and maximum values, sample polarity, metadata, and boundary semantics. Input block sizes and output allocations have explicit limits. Client PCM remains borrowed and transferred blocks are copied.

The built-in waveform viewer requests envelopes asynchronously. For dense PCM, its request covers the visible frame range with the existing width-based bucket count. For known-length seekable sources, it requests a whole-recording envelope with up to 2,048 buckets and reuses it during navigation. Explicit envelopes supplied by integrations take precedence. Sequential sources can provide an envelope or custom loader. React and Solid forward the optional custom envelope loader. Obsolete requests are aborted and completions are checked against the current source, range, and viewer lifecycle before publishing.

During navigation, the viewer reprojects its latest available envelope and retains a whole-recording envelope when available to cover zooming out. Precise viewport-specific extraction resumes after an 80 ms pause in navigation. Source or loader replacement clears both representations. Wheel events accumulate into one controller viewport update per animation frame.

The worker's execution and reduction durations contribute to the existing `onPerformance` job sample. Input bytes accumulate across acknowledged blocks and output bytes measure the final compact result. Source reading, transfer preparation and browser drawing retain separately measurable costs.

## Verification

Compare streamed reductions with batch references across split buckets, stereo channels, both precision modes, negative decibel values, empty ranges and range boundaries. Browser tests verify a single worker per reduction job, bounded reads, transferable buffer ownership, and stale waveform completion handling. Repeat the browser benchmarks with identical workload and cache settings to measure changes in first fit latency, transferred bytes, frame gaps and long tasks.
