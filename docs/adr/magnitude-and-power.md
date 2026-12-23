# Raw magnitude and power spectrograms

**Status** Accepted.

## Decision

Expose `magnitudeSpectrogram` and `powerSpectrogram` as independent scalar conversions of
a previously computed [STFT](core-and-stft.md). Both preserve its raw one-sided
coefficient scaling, including DC and Nyquist.

## Context

Consumers need real-valued spectra for feature extraction, display, and interchange.
Retaining complex coefficients separately permits further analysis without recomputing the
FFT. Density and amplitude normalization have different numerical meanings and require
explicit conventions.

## Consequences

- For stored real and imaginary components `r` and `i`, magnitude is `hypot(r, i)` and
  carries the input value unit. Power is `r * r + i * i` and carries its squared unit or
  `null` when unspecified. Power spectral density requires additional calibration.
- Compute from the stored coefficients in Float64, then round to the source result's
  storage precision. Float32 coefficients have already undergone storage rounding.
- Each result contains an independently owned scalar array per channel, with frame-major
  offset `frameIndex * binCount + binIndex`. The result retains transform identity, axes,
  shape, channel order, labels, sample rate and effective STFT settings, with a
  corresponding magnitude or power quantity.
- Borrow the source synchronously. Reject invalid shapes, incompatible channel lengths or
  precision, nonfinite results, and over-budget output. The destination requires
  `frameCount * binCount * channelCount * bytesPerElement`, with the shared 128 MiB
  default limit. Empty input returns empty arrays per channel.

## Verification

[Scalar spectrogram implementation](../../packages/core/src/stft/spectrogram.ts). The
independent NumPy references use quantized STFT coefficients, Float64 magnitude and
squared magnitude, and matching output precision. Fixtures exercise isolated conversion
and the full pipeline. Run `pnpm validation:spectrogram:report` to regenerate the
numerical report.
