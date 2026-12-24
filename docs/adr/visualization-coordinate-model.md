# Renderer-independent visualization coordinates

**Status** Accepted.

## Decision

Use the private `@spectrals/visualization` workspace package for axis geometry, scale
mappings, and spectral readouts. It borrows dense scalar STFT or Mel power and decibel
results from core. Both built-in renderers and custom React, Solid, or headless clients
use these public operations.

## Context

The numerical results carry actual coordinates, with uniform FFT bins and nonuniform Mel
centers. Renderers need the same data lookup and display mapping rules to preserve meaning
across visualization backends. Copying the full value matrix for each custom view would
also inflate memory usage.

## Consequences

`createSpectrogramModel` borrows the original result, validates structure and axis
geometry without scanning the value matrix, and exposes the result itself. The caller
keeps its metadata and arrays stable for the model lifetime. Uniform metadata is copied as
scalars and the Mel frequency axis borrows its coordinate arrays.

`valueAt(channelIndex, frameIndex, binIndex)` returns the actual stored value.
`query(channelIndex, seconds, hz)` returns the channel, frame and bin indices, actual
frame start and bin center, and value. Invalid explicit indices throw `RangeError`;
coordinate misses, including nonfinite coordinates, return `undefined`.

### Cell geometry

| Axis             | Display cell convention                                                                                                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Time             | Left-aligned `[t[i], t[i+1])`, with `t[i] = start + i * step`; empty input has no time extent. The last display edge may differ from decoded duration.             |
| Linear frequency | Arithmetic midpoints between stored bin centers, clipped to first and last center; the highest frequency endpoint is included.                                     |
| Mel frequency    | Arithmetic midpoints in hertz between explicit centers, with outer edges supplied by the first and last filter points; the highest frequency endpoint is included. |

Axis models expose `unit`, `count`, `extent`, `coordinateAt`, `cellBounds` and `indexAt`.
Internal boundary ties select the following cell. Lookup evaluates the same edges as cell
bounds to preserve exact floating-point boundary behavior. Reject degenerate or
unrepresentable coordinate grids. Mel points must be finite, nonnegative, strictly
increasing, and agree with the centers. The partitioned Mel display cells coexist with
overlapping triangular filter support retained in the source metadata.

### Display scales

`createLinearScale(domain, range)` and `createFrequencyScale(domainHz, range, scale)` map
an increasing numeric coordinate extent onto an oriented position interval. Frequency
display scales support identity, natural logarithm, and the shared HTK or Slaney
[Mel conversion](mel-spectrogram.md). A logarithmic domain requires a positive minimum.

For transform `g`, domain `[a, b]`, and positions `start` and `end`, the mapping is
`start + (g(x) - g(a)) / (g(b) - g(a)) * (end - start)`. The inverse uses the same
normalized fraction and the inverse of `g`. Preserve endpoints exactly and allow finite,
representable extrapolation within the scale's physical domain. Descending position
intervals support vertical frequency axes. Reject nonfinite or collapsed spans. Interior
roundtrips are subject to floating-point rounding.

Display scaling preserves the analysis coordinates and stored values. The package stays
independent of DOM elements, rendering backends, and framework state.

## Verification

[Public visualization API](../../packages/visualization/src/index.ts) |
[Axes](../../packages/visualization/src/axes.ts) |
[Scales](../../packages/visualization/src/scales.ts) |
[Spectrogram model](../../packages/visualization/src/spectrogram.ts). Unit tests cover
uniform and nonuniform axes, exact edges, roundtrips, invalid inputs, both precisions,
multiple channels, and result ownership. Browser integrations query the expected spectral
peaks from decoded WAV and MP3 using the built package.
