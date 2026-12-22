# Spectral learning checklist

**Current focus** Intensity mapping, dynamic range, and color maps.

Check off a topic once you can explain it, work through a small example, and relate it to Spectral's implementation or a numerical reference. Add new topics as development progresses.

## Audio fundamentals and ingestion

- [ ] **Digital audio and PCM.** Understand sample rate, amplitude, bit depth, sample frames, channels, duration, and real-valued waveform samples.
- [ ] **Sampling theory.** Understand the Nyquist frequency, aliasing, and why sample rate limits the frequencies that can be represented.
- [ ] **Audio containers and codecs.** Understand WAV/RIFF chunk structure, integer and floating-point PCM, MP3 frame headers, and metadata extraction.
- [ ] **Decoding and resampling.** Explain how browser-native decoding produces PCM, and how the decoded sample rate determines analysis coordinates.
- [ ] **Buffer representation and ownership.** Understand planar versus interleaved audio, typed arrays, buffer copying, and seekable range reads.
- [ ] **Practice.** Load a stereo WAV, inspect its metadata, decode it at a different sample rate, and calculate the duration and sample count from the decoded PCM.

[Audio ingestion implementation](../../packages/audio-file/src/index.ts) | [PCM contracts](../adr/core-and-stft.md)

## Fourier analysis and STFT

- [ ] **Sinusoids.** Understand frequency, amplitude, phase, periodicity, and the relationship between time and frequency domains.
- [ ] **Complex numbers.** Interpret real and imaginary components, magnitude, phase, and complex exponential notation in the DFT.
- [ ] **DFT and FFT.** Understand the discrete Fourier transform, what the FFT computes, radix-2 decomposition, and the cost of each algorithm.
- [ ] **FFT bins.** Calculate frequency coordinates from sample rate and FFT size. Understand DC, Nyquist, negative frequencies, and the one-sided spectrum of a real signal.
- [ ] **Window functions.** Explain rectangular and periodic Hann windows, spectral leakage, and the effect of windowing on amplitude and frequency resolution.
- [ ] **STFT framing.** Understand frame length, FFT size, hop size, overlap, zero padding, frame alignment, and the time-frequency resolution trade-off.
- [ ] **Spectrogram coordinates and layout.** Locate a coefficient by frame, frequency bin, and channel. Derive time coordinates and frequency coordinates from the transform configuration.
- [ ] **Practice.** Generate a sinusoid with a known frequency. Predict its dominant FFT bin, then change the window size and hop size and inspect the resulting STFT.

[STFT design](../adr/core-and-stft.md) | [FFT implementation](../../packages/core/src/dsp/fft.ts) | [STFT implementation](../../packages/core/src/stft/stft.ts)

## Magnitude, power, and decibels

- [ ] **Magnitude and phase.** Calculate magnitude from real and imaginary STFT coefficients and recover their phase.
- [ ] **Power spectrogram.** Calculate squared magnitude and understand how its units relate to the input quantity.
- [ ] **Normalization and spectral density.** Investigate FFT scaling, window normalization, one-sided scaling, power spectral density, and their effect on reported values.
- [ ] **Logarithms and decibels.** Explain logarithmic ratios and why amplitude and power use different dB conversion factors.
- [ ] **Reference levels.** Understand how an explicit reference sets the zero-dB point and investigate common reference conventions such as dBFS and dB SPL.
- [ ] **Floors and dynamic range.** Understand zero and near-zero values, numerical floors, clamping, and display range mapping.
- [ ] **Practice.** Calculate the dB change when magnitude doubles and power quadruples. Compare both conversions in Spectral using consistent references, then test silence and extreme ratios.

[Magnitude and power design](../adr/magnitude-and-power.md) | [Decibel conversion design](../adr/decibel-conversion.md)

## Mel filter banks and Mel spectrograms

- [ ] **Mel scale.** Explain the motivation for a perceptual frequency scale and how hertz and Mel coordinates relate.
- [ ] **Scale conventions.** Compare the HTK and Slaney Mel formulas and understand how the convention changes filter placement.
- [ ] **Filter bank construction.** Convert Mel-spaced frequency points to hertz, map them to FFT frequencies, and build overlapping triangular filters.
- [ ] **Frequency limits and filter count.** Explore how `fMin`, `fMax`, sample rate, FFT size, and the number of Mel bands affect the result. Inspect cases where sparse FFT bins interact with narrow filters.
- [ ] **Filter normalization.** Compare peak-normalized and area-normalized filters and investigate their effect on band values and units.
- [ ] **Mel projection.** Follow the weighted aggregation of frequency-bin power into Mel bands. Understand the filter bank matrix dimensions and the resulting spectrogram axes and layout.
- [ ] **Log-Mel spectrogram.** Understand when to apply decibel or logarithmic conversion to Mel-band values, which reference to use, and how this affects silence and dynamic range.
- [ ] **Practice.** Plot a small Mel filter bank. Apply it to a power spectrum with a single active bin, calculate a band's weighted value by hand, and compare the result with a configured Python reference.

[Mel decision](../adr/mel-spectrogram.md) | [Filter-bank implementation](../../packages/core/src/mel/filter-bank.ts) | [Mel spectrogram implementation](../../packages/core/src/mel/spectrogram.ts) | [Mel report generator](../../validation/reports/generate-mel-report.ts)

## MFCCs and cepstral analysis

- [ ] **Discrete cosine transform.** Understand the DCT-II basis, orthonormal scaling, and its relationship to the spectral envelope.
- [ ] **Cepstral coefficients.** Explain why the zero-order coefficient summarizes the log-Mel frame and what variation across higher coefficients represents.
- [ ] **Coefficient truncation.** Explore how retaining fewer coefficients changes the representation of broad spectral shape and fine spectral detail.
- [ ] **Reference and floor effects.** Investigate how log-Mel reference levels and clamping influence the cepstral features.
- [ ] **Practice.** Calculate the DCT of a constant log-Mel frame and a two-band frame by hand. Compare the results with SciPy's orthonormal DCT-II and Spectral's output.

[MFCC decision](../adr/mfcc.md) | [MFCC implementation](../../packages/core/src/features/mfcc.ts) | [MFCC report generator](../../validation/reports/generate-mfcc-report.ts)

## Acoustic feature extraction

- [ ] **Spectral centroid.** Explain how magnitude weighting locates the center of the spectrum and how a change in frequency or amplitude moves that center.
- [ ] **Spectral bandwidth.** Calculate the magnitude-weighted spread around the centroid and understand the role of normalization.
- [ ] **Spectral rolloff.** Use cumulative power to find a threshold frequency and compare the results for different fractions.
- [ ] **Spectral flux.** Calculate the distance between consecutive spectra and investigate how frequency content and amplitude changes influence it.
- [ ] **RMS energy.** Understand mean squared amplitude, root-mean-square amplitude, and the effects of window size, hop size, and tail padding.
- [ ] **Practice.** Construct a spectrum with two active bins and predict its centroid, bandwidth, and rolloff. Change one bin in the next frame and calculate flux, then compare RMS on constant and partially padded PCM frames.

[Acoustic feature decision](../adr/acoustic-features.md) | [Spectral features](../../packages/core/src/features/spectral.ts) | [RMS implementation](../../packages/core/src/features/rms.ts) | [Numerical report generator](../../validation/reports/generate-acoustic-feature-report.ts)

## Visualization coordinates and scales

- [ ] **Axis coordinates and cell bounds.** Distinguish frame starts, FFT bin centers, Mel band centers, and the intervals used to display their values.
- [ ] **Affine coordinate mapping.** Map a domain to a position interval, invert the mapping, and reverse the position direction for vertical frequency axes.
- [ ] **Logarithmic and Mel display scales.** Understand transformed domains and inverse mappings, and distinguish display coordinates from the analysis bins and filter supports.
- [ ] **Coordinate lookup.** Trace binary search across exact cell boundaries and explain the choice of cell when a query lands on a boundary.
- [ ] **Practice.** Map a time and frequency coordinate to a screen position, invert the position, and inspect the corresponding stored value using the shared spectrogram model. Repeat with a Mel result and a descending frequency position range.

[Visualization model design](../adr/visualization-coordinate-model.md) | [Implementation](../../packages/visualization/src/index.ts)

## Viewport navigation

- [ ] **Normalized display space.** Explain how a seconds or hertz range maps onto a unit interval, and why navigation in transformed coordinates makes logarithmic and Mel views behave consistently.
- [ ] **Anchored zoom.** Derive the new interval around an anchor fraction and explain how changing the zoom factor preserves the coordinate below the cursor.
- [ ] **Pan and boundary clamping.** Translate a visible interval by a fraction of its width and work through cases that reach either allowed boundary.
- [ ] **Visible cell ranges.** Calculate the frame and bin indices whose cells overlap a viewport, including partially visible cells and exact boundary ties.
- [ ] **Practice.** Zoom a logarithmic frequency viewport around a known tone, pan toward either boundary, and use the viewport's coordinate scales and visible ranges to inspect the same stored values.

[Viewport design](../adr/viewport-navigation.md) | [Implementation](../../packages/visualization/src/viewport.ts)

## Intensity mapping and color

- [ ] **Dynamic range.** Understand how an upper dB level and range width determine the display floor, and how changing the range affects spectral contrast.
- [ ] **Value normalization.** Map stored magnitude, power, or decibel values into the unit intensity interval and calculate clipping at both endpoints.
- [ ] **Color interpolation.** Understand encoded sRGB channels, straight alpha, color stops, and rounding to byte values.
- [ ] **Color lookup tables.** Construct an equally spaced RGBA lookup table and calculate the nearest entry for a normalized intensity. Compare lookup-table quantization with direct interpolation.
- [ ] **Practice.** Map a tone and a silent frame into colors with two dynamic ranges. Compare the raw-to-decibel mapper with mapping an existing decibel spectrogram, and test the same range across channels.

[Color mapping design](../adr/intensity-and-color-mapping.md) | [Intensity mapping](../../packages/visualization/src/intensity.ts) | [Color maps](../../packages/visualization/src/color-map.ts)

## Numerical validation and engineering

- [ ] **Floating-point arithmetic.** Understand Float32 and Float64 precision, rounding, overflow, underflow, and accuracy near zero.
- [ ] **Reference conventions.** Recreate Spectral's STFT settings in NumPy or SciPy and compare numerical results under the same framing, normalization, and precision.
- [ ] **Error measurements.** Calculate absolute and relative error, understand scale-aware tolerances, and interpret the measured errors in validation reports.
- [ ] **Deterministic fixtures.** Understand why silence, impulses, sinusoids, stereo signals, short signals, and padded frames make good reference cases.
- [ ] **Memory and browser integration.** Estimate result buffer sizes, understand ownership and allocation limits, and follow an encoded file through the browser analysis pipeline.

[STFT report generator](../../validation/reports/generate-stft-report.ts) | [Spectrogram report generator](../../validation/reports/generate-spectrogram-report.ts) | [Decibel report generator](../../validation/reports/generate-decibel-report.ts)

## Upcoming topics

- [ ] Cepstral feature dynamics, including delta and second-order delta coefficients.
- [ ] Rendering geometry, including high-DPI coordinates, cell rasterization, and axis ticks.
- [ ] Headless controller design, reactive framework bindings, and public data and context access for custom visuals.
- [ ] Chunked analysis and workers, including frame continuity, incremental results, buffer transfer, and bounded caching.

[Product roadmap](../specs/spectral-product-and-technical-spec.md#9-delivery-sequence)
