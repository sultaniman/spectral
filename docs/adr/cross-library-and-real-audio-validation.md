# Cross-library and real-audio validation

**Status** Accepted.

## Decision

Retain the existing deterministic NumPy and SciPy fixtures for individual transforms. Add a complementary comparison suite using [librosa 0.11.0](https://librosa.org/doc/0.11.0/index.html) and SciPy 1.15.3 on synthetic signals and excerpts of real recordings. Compare the public analysis pipeline using both Float32 and Float64 storage.

## Context

The existing [STFT](core-and-stft.md), [scalar spectra](magnitude-and-power.md), [decibel](decibel-conversion.md), [Mel](mel-spectrogram.md), [MFCC](mfcc.md), and [acoustic feature](acoustic-features.md) fixtures describe Spectral's mathematical conventions. A second library implementation provides an independent comparison for these definitions. Real recordings introduce natural spectral variation and changing energy across frames.

## Reference conventions

Use the effective Spectral configuration when calling the independent reference functions. In particular, reference-library defaults for centering, scaling and normalization can produce different numerical results.

| Quantity               | Reference and alignment                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Complex STFT           | [librosa STFT](https://librosa.org/doc/0.11.0/generated/librosa.stft.html) with left-aligned frames, explicit right padding and periodic Hann or rectangular windows. Use [SciPy STFT](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.signal.stft.html) with no boundary extension or additional padding for windows shorter than the FFT size, undoing its spectrum scaling. |
| Magnitude and power    | Magnitude and squared magnitude of the stored complex coefficients, with no one-sided doubling or FFT normalization.                                                                                                                                                                                                                                                                             |
| Decibels               | librosa [amplitude](https://librosa.org/doc/0.11.0/generated/librosa.amplitude_to_db.html) and [power](https://librosa.org/doc/0.11.0/generated/librosa.power_to_db.html) conversion with scalar reference and quantity-specific minimum value, and `top_db=None`.                                                                                                                               |
| Mel power              | [librosa Mel filter bank](https://librosa.org/doc/0.11.0/generated/librosa.filters.mel.html) projected onto stored linear power with an explicit range, HTK or Slaney scale and filter normalization.                                                                                                                                                                                            |
| MFCC                   | [librosa MFCC](https://librosa.org/doc/0.11.0/generated/librosa.feature.mfcc.html) on the precomputed log-Mel representation using orthonormal DCT-II and no liftering.                                                                                                                                                                                                                          |
| Centroid and bandwidth | librosa [centroid](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_centroid.html) and [bandwidth](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_bandwidth.html) on stored magnitude.                                                                                                                                                                       |
| Rolloff                | [librosa rolloff](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_rolloff.html) on stored power with explicit cumulative fraction and zero for silent frames.                                                                                                                                                                                                                  |
| Flux                   | L2 norm from [SciPy](https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.linalg.norm.html) on successive magnitude frames with zero for the first frame, following [Essentia's flux definition](https://essentia.upf.edu/reference/std_Flux.html).                                                                                                                                 |
| RMS                    | [librosa time-domain RMS](https://librosa.org/doc/0.11.0/generated/librosa.feature.rms.html) on explicitly right-padded PCM with uncentered rectangular frames.                                                                                                                                                                                                                                  |

Compute reference intermediates in Float64 and round at each public transform's storage boundary to the selected precision. Preserve frame-major layout and planar channel order in the committed arrays. Compare each quantity with a tolerance appropriate to its precision and scale, including absolute error near zero. Compare discrete rolloff bin selection and metadata independently.

## Fixture provenance and execution

Keep small licensed PCM excerpts in [`validation/audio`](../../validation/audio/README.md), with the original recording URL, source checksum, license, attribution, excerpt location, native sample rate, frame count, channel count and stored WAV checksum. Validate the reference inputs against the recorded source hashes. Commit expected numerical data so standard tests can run offline with JavaScript alone.

The initial corpus contains 400 ms excerpts of mono spoken narration at 16 kHz and stereo trumpet at 44.1 kHz. The numerical references use a 2,049-sample slice per channel from each excerpt, with its start offset recorded in the fixture. The full excerpts are available for decoding and integration tests. Synthetic stereo tones, chirps, silence and impulses cover additional configurations and partial final frames.

Numerical comparisons use a deterministic signed PCM16 conversion with scale `1 / 32768`. The browser decoding test separately checks both recordings at their native sample rate, with a maximum tolerated sample error of one PCM16 quantization step. The tolerance accounts for browser PCM-to-float conversion differences.

Python remains a development dependency, with direct reference versions pinned in [`requirements.txt`](../../validation/python/requirements.txt). Regenerate numerical values from the committed fixture inputs using [`generate_cross_library_fixtures.py`](../../validation/python/generate_cross_library_fixtures.py) and [`cross-library.json`](../../validation/fixtures/cross-library.json). Regeneration does not require the remote audio recordings.

## Verification

Run the numerical suite and generate the local report with `pnpm validation:cross-library:report`. Existing numerical suites remain part of `pnpm test`. The report records measured errors for the comparison cases and quantities. These results describe the covered configurations and precision modes.

Initial verification covers eight cases and 127,324 scalar comparisons across the end-to-end and isolated paths. The largest observed error relative to its permitted tolerance is approximately 0.644 (Float64 power decibels in the synthetic tone case). The maximum Mel frequency coordinate error is 5.46e-12 Hz. Browser-native decoding of both excerpts passes the single-step PCM16 tolerance.
