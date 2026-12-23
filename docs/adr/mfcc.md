# Orthonormal Mel-frequency cepstral coefficients

**Status** Accepted.

## Decision

`mfcc` accepts a precomputed [Mel power spectrogram in decibels](mel-spectrogram.md),
applies the orthonormal type-II discrete cosine transform across its Mel bands, and
retains the explicitly requested prefix of coefficients beginning at zero.

## Context

The log-Mel representation already carries explicit filter, decibel reference and floor
settings. Keeping these as separate transforms allows users to inspect each intermediate
stage and reproduce the cepstral convention independently.

## Numerical convention and consequences

For `N` Mel bands with stored dB values `L[j]`, coefficient `k` is

```text
C[k] = sqrt(scale / N) * sum(L[j] * cos(pi * k * (j + 0.5) / N))
scale = 1 for k = 0, otherwise 2
```

`coefficientCount` ranges from one through `N`. Coefficient zero is the sum of the frame
values divided by `sqrt(N)`; a constant frame produces only coefficient zero in exact
arithmetic. The input already incorporates the explicit reference and floor.

- Compute independent per-frame, per-channel projections with Float64 weights and
  accumulation, then round to the source storage precision. Reject nonfinite input or
  output.
- The direct DCT computes `N * coefficientCount` terms per frame and channel and reuses a
  Float64 weight array of length `N`.
- `MfccResult` has quantity `cepstral-coefficient`, a coefficient-index axis from zero,
  and `valueUnit: null`. It retains the time axis, sample rate, channel order and labels.
  The configuration records STFT, Mel, decibel, coefficient count and DCT conventions so
  consumers can interpret scale. Storage is frame-major with coefficient count as its
  stride.
- The transform borrows input and returns owned arrays and metadata under the shared
  checked output budget. Empty input produces empty channels.

## Reference and verification

[MFCC implementation](../../packages/core/src/features/mfcc.ts). The convention
corresponds to
[SciPy 1.15.3 orthonormal DCT-II](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.fft.dct.html)
applied to a precomputed log-power Mel spectrogram, as accepted by
[librosa 0.11 MFCC](https://librosa.org/doc/0.11.0/generated/librosa.feature.mfcc.html).
Fixtures use NumPy decibel conversion and SciPy Float64 DCT with matching storage
rounding. Tests cover isolated and end-to-end transforms, multiple channels, full and
truncated coefficient counts, and both precisions. Run `pnpm validation:mfcc:report` for
the numerical report.
