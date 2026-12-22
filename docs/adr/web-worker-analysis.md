# Web Worker analysis

## Context

Dense analysis runs synchronous DSP over potentially large PCM buffers. The controller already accepts asynchronous analysis providers and coordinates their progress, cancellation, and results. Moving the existing transforms into a dedicated worker lets the browser continue handling rendering and interaction during analysis.

## Decision

The private `@spectral/workers` package provides a standalone `createWorkerAnalyzer()` and a controller-compatible `createWorkerAnalysisExecutor(plan)`. Both use the same typed, versioned message protocol and core transforms. The standalone API supports STFT, magnitude, power, Mel, decibel spectrograms, MFCC, RMS, spectral centroid, bandwidth, rolloff, flux, and waveform envelopes. The controller executor accepts scalar spectrogram plans.

Each analyzer accepts one active job. It creates a dedicated module worker for the job and terminates it when the result arrives, an error occurs, cancellation is requested, or the analyzer is disposed. Termination can interrupt synchronous DSP. The worker reports progress at completed transform stages, with each stage weighted equally. Job IDs and protocol versions associate responses with their originating request. The controller guards against stale results using its existing task lifecycle.

The default worker URL resolves relative to the published package entry. The worker asset bundles the core transforms and can execute independently of the document's import map. Applications with custom bundling or deployment arrangements can supply a `createWorker` factory.

## Buffer ownership

The client copies the visible samples of each PCM channel into fresh typed arrays, preserving the original precision and source metadata. It transfers the copies to the worker, so the caller can continue using its PCM for playback, readouts, and waveform rendering. Result buffers, including typed-array axis metadata, transfer back to the caller. The result uses the same contracts as core analysis and can be passed directly to visualization APIs or the controller.

Copying the source costs memory and time proportional to the input size on the calling thread. Core execution limits continue to apply to individual transforms. The worker lifecycle bounds concurrent work per analyzer. The [chunked STFT and incremental analysis decision](chunked-stft-and-incremental-analysis.md) extends this lifecycle to bounded `AudioSource` reads and streaming tiles.

## References

- [MDN Worker constructor and module workers](https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker)
- [MDN Worker termination](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate)
- [MDN transferable objects and buffer ownership](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)
