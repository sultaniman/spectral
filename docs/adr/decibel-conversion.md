# Decibel conversion with explicit reference and floor

**Status** Accepted.

## Decision

Provide a shared scalar `createDecibelConverter` and `decibelSpectrogram` for raw
magnitude and power, including Mel power. Both require a positive finite reference in the
source quantity's units and a finite floor at or below zero.

## Context

Spectrograms can span extreme finite ratios. A configurable reference and floor make the
dB values comparable across channels and allow analysis and display to share the same
conversion. Display range selection remains a visualization decision.

## Consequences

- Magnitude uses `20 * (log10(x) - log10(ref))`. Power uses
  `10 * (log10(x) - log10(ref))`. Subtracting logarithms avoids overflow and underflow
  from forming the ratio directly.
- A value equal to its reference produces zero dB. Zero maps to the explicit floor. Clamp
  positive values to that floor in Float64. Reject negative and nonfinite source values.
- A squared magnitude reference produces mathematically equivalent power dB before storage
  rounding. The reference applies equally across channels, bins and frames.
- `decibelSpectrogram` preserves source precision and rounds on storage. A Float32 floor
  must be representable. It records the source quantity, reference, reference unit and
  floor in `result.decibel`, sets quantity `decibels` and unit `dB`, and retains STFT or
  Mel coordinates and configuration.
- The transform borrows its input synchronously and returns owned arrays and metadata
  under the shared checked output budget. Empty input yields empty channel arrays. The
  scalar converter supports per-value use without allocating an additional spectrum.

## Reference and verification

[Scalar converter](../../packages/core/src/dsp/decibel.ts) |
[Spectrogram converter](../../packages/core/src/stft/decibels.ts). Logarithmic conventions
correspond to
[librosa magnitude](https://librosa.org/doc/0.11.0/generated/librosa.amplitude_to_db.html)
and [power](https://librosa.org/doc/0.11.0/generated/librosa.power_to_db.html) formulas,
with Spectral's explicit floor. Reference fixtures use quantized magnitude and power,
independent NumPy calculations, both storage precisions and the full pipeline. Run
`pnpm validation:decibels:report` for measured errors and tolerance gates.
