# Mel projection of raw power spectra

**Status** Accepted.

## Decision

`melSpectrogram` projects stored [raw STFT power](magnitude-and-power.md) onto triangular
Mel bands. Expose HTK and Slaney frequency conversions, choose the scale and normalization
explicitly, and retain actual nonuniform band centers in hertz. The same conversion
functions serve display coordinates independently of the analysis.

## Context

Mel frequencies are spaced uniformly in the chosen perceptual scale and nonuniformly in
hertz. The input power scale, filter normalization, and true frequency coordinates must be
recoverable for later log conversion, MFCC extraction, and visualization.

## Numerical convention

Require `bandCount`, minimum and maximum frequencies satisfying
`0 <= minFrequency < maxFrequency <= sampleRate / 2`, scale (`htk` or `slaney`), and
normalization (`none` or `slaney`). Generate `bandCount + 2` equally spaced Mel points,
convert them back to hertz, preserve the requested endpoints, and require strict increase.

- HTK uses `2595 * log10(1 + hz / 700)` and its inverse.
- Slaney uses `hz / (200 / 3)` below 1000 Hz, and `15 + ln(hz / 1000) / (ln(6.4) / 27)`
  above that breakpoint.
- For a band's adjacent points `left`, `center`, `right`, evaluate its weight at FFT
  frequency `f` as
  `max(0, min((f - left) / (center - left), (right - f) / (right - center)))`.
- With Slaney area normalization, multiply each weight by `2 / (right - left)`. The
  unnormalized result retains the input power unit. Area-normalized power carries the
  source unit divided by hertz when known. A calibrated power spectral density needs
  additional normalization.

Multiply stored raw power by weights, sum in Float64 per frame and channel, and round once
to input precision. A band with no positive weights yields zero. Preserve the one-sided
raw scale without an additional bin-width factor.

## Consequences

- `MelSpectrogramResult` retains source time coordinates and channel metadata. Its
  frequency axis contains explicit `Float64Array` band centers in hertz, and
  `filterPointsHz` retains all triangular filter boundaries. Configuration records the
  input STFT and the Mel options.
- Each owned channel array has frame-major offset `frameIndex * binCount + bandIndex`.
  Borrow input during conversion, preserve storage precision, and enforce the shared
  output allocation budget.
- Limit analysis to 65,536 bands, including empty inputs, to bound frequency metadata.
  Store contiguous weights per band rather than a dense matrix. Reject invalid axes,
  degenerate geometry, negative/nonfinite input powers and nonfinite calculated or stored
  results. Empty input retains the requested coordinates with empty channel arrays.
- Existing [decibel conversion](decibel-conversion.md) accepts Mel power and retains its
  band metadata.

## Reference and verification

[Mel scale](../../packages/core/src/mel/scale.ts) |
[Filter bank](../../packages/core/src/mel/filter-bank.ts) |
[Projection](../../packages/core/src/mel/spectrogram.ts). Placement and area normalization
follow
[librosa 0.11 Mel filter conventions](https://librosa.org/doc/0.11.0/generated/librosa.filters.mel.html).
Independent dense NumPy fixtures validate both scales, normalizations, precision modes,
realistic sample rates, and the complete STFT pipeline. Run `pnpm validation:mel:report`
for measured errors and tolerance gates.
