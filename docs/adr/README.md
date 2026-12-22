# Architecture decisions

Accepted decisions describe the contracts, numerical conventions, and implementation trade-offs of the current code. The [product specification](../specs/spectral-product-and-technical-spec.md) retains the broader scope and delivery roadmap.

| Decision                                                              | Area                                                                                     |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Core package and batch STFT](core-and-stft.md)                       | Browser-safe package boundary, PCM, source reads, framing, FFT, and numerical validation |
| [Audio file parsing and decoding](audio-file-parsing-and-decoding.md) | WAV/MP3 metadata, Web Audio decoding, and buffer ownership                               |
| [Magnitude and power](magnitude-and-power.md)                         | Raw one-sided scalar spectra, units, precision, and metadata                             |
| [Decibel conversion](decibel-conversion.md)                           | Explicit reference and floor, shared scalar conversion                                   |
| [Mel spectrograms](mel-spectrogram.md)                                | Frequency conventions, triangular filters, and nonuniform coordinates                    |
| [Mel-frequency cepstral coefficients](mfcc.md)                        | Orthonormal DCT-II and coefficient metadata                                              |
| [Frame-wise acoustic features](acoustic-features.md)                  | Centroid, bandwidth, rolloff, flux, and RMS                                              |
| [Visualization coordinate model](visualization-coordinate-model.md)   | Borrowed results, axis cells, display scales, and readouts                               |
| [Viewport navigation](viewport-navigation.md)                         | Stateless zoom, pan, clamping, and visible cells                                         |
| [Intensity and color mapping](intensity-and-color-mapping.md)         | Dynamic range, color interpolation, palette data, and lookup tables                      |

Use descriptive kebab-case filenames for new decisions. Record changes to an accepted decision through a new ADR that links to the previous one.
