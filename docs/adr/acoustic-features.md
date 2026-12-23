# Frame-wise acoustic feature conventions

**Status** Accepted.

## Decision

Return a scalar time series per channel for each acoustic feature. Use stored linear
magnitude for centroid, bandwidth and flux, stored power for rolloff, and planar
time-domain PCM for RMS. Keep each feature's input quantity and framing convention
explicit.

## Context

Users need numerical feature values that can be compared and visualized independently of a
spectrogram renderer. Feature definitions vary by library, particularly the spectral
weighting, distance norm, windowing and zero-frame behavior. Recording these choices
prevents accidental convention changes.

## Numerical conventions

For stored magnitude `M[k]`, stored power `P[k]`, and frequency `f[k]` in hertz:

| Feature             | Convention                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `spectralCentroid`  | Magnitude-weighted mean `sum(M[k] * f[k]) / sum(M[k])`                                                                  |
| `spectralBandwidth` | Magnitude-weighted root mean square deviation around the unrounded centroid                                             |
| `spectralRolloff`   | First bin whose cumulative stored power reaches the specified fraction of total power, with finite fraction in `(0, 1]` |
| `spectralFlux`      | L2 distance of consecutive magnitude frames, with zero for the first frame and both directions of change contributing   |
| `rmsEnergy`         | Rectangular PCM-window root mean square amplitude `sqrt(sum(x[j]^2) / windowLength)`                                    |

Centroid, bandwidth and rolloff return zero hertz for an all-zero frame. At a rolloff
fraction of one, use the highest positive-power bin. Scale the weights to avoid
unnecessary overflow. Bandwidth uses square-root weights to retain very small
contributors, and flux and RMS use scaled norms to handle extreme finite samples.

RMS uses left-aligned frame starts `0, hopSize, 2 * hopSize, ...` while they fall inside
the PCM. Missing tail samples are zero, with the full window length as the denominator.
The result has `ceil(input.frameCount / hopSize)` frames at time step
`hopSize / sampleRate`, with explicit positive safe-integer window and hop sizes and hop
at most window length. RMS output precision is chosen independently of input precision.

## Consequences

- The frame-major result has one value per channel and frame, with sample rate, channel
  labels, time axis, quantity, unit, and effective settings. Frequency features use hertz;
  flux preserves the magnitude unit and RMS preserves the PCM unit.
- Centroid, bandwidth, and rolloff accept STFT blocks with absolute time coordinates and
  preserve their time axis. Flux requires a zero-time origin until the incremental API can
  supply the preceding frame across block boundaries.
- Float64 arithmetic rounds once to storage precision, inherited from spectral inputs or
  specified for RMS. The source remains borrowed during computation and results own their
  buffers and metadata under the shared 128 MiB default output budget. Empty input returns
  empty arrays per channel.
- Feature metadata records weighting or norm, STFT configuration for spectral features,
  and RMS framing settings. Invalid inputs and nonfinite calculated or stored values are
  rejected.

## Reference and verification

[Spectral feature code](../../packages/core/src/features/spectral.ts) |
[RMS](../../packages/core/src/features/rms.ts). References include librosa's
[centroid](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_centroid.html),
[second-order normalized bandwidth](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_bandwidth.html),
[rolloff](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_rolloff.html),
and [RMS](https://librosa.org/doc/0.11.0/generated/librosa.feature.rms.html), as well as
Essentia's [unrectified L2 flux](https://essentia.upf.edu/reference/std_Flux.html).
Spectral's specified weighting and framing apply. Independent NumPy fixtures cover
isolated and complete pipelines, both precisions, silence, multichannel inputs, overlap
and partial tails. Run `pnpm validation:acoustic-features:report` for numerical evidence.
