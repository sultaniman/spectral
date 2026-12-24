# Terminology

In stereo audio at 48 kHz, one second contains 48,000 sample frames and 96,000 samples. An
STFT with a 1,024-sample window and a 256-frame hop analyzes overlapping stretches of that
recording every 5.33 ms. The windows are analysis frames. The individual stereo pairs are
sample frames.

## Audio and sampling

- **PCM (pulse-code modulation)** - Digital representation of an audio waveform as a
  sequence of amplitude samples. Spectral represents decoded PCM using floating-point
  channel arrays (`PcmSignal`).
- **Sample** - A single amplitude measurement from one audio channel at a particular
  instant.
- **Sample frame** - The samples taken at the same instant, one per channel.
- **Sample rate** - Sample frames per second, measured in hertz (Hz).
- **Bit depth** - The number of bits used to represent each sample in a digital audio
  encoding. For integer PCM, it determines the number of possible quantization levels.
- **Channel** - An independent audio signal, such as the left or right signal in stereo
  audio.
- **Planar audio** - A separate sample array for each channel. Spectral uses this layout
  after decoding.
- **Interleaved audio** - Samples from different channels stored alternately in a single
  array, such as left, right, left, right.
- **Nyquist frequency** - Half the sample rate. It marks the upper frequency limit for
  representing a band-limited signal without aliasing.
- **Aliasing** - Distortion caused by frequencies above the Nyquist frequency appearing as
  lower frequencies in sampled audio.
- **Resampling** - Converting a digital signal from one sample rate to another.
- **Codec** - A method or implementation for encoding and decoding audio. MP3 (MPEG Audio
  Layer III) is a lossy audio encoding.
- **Container** - A file structure that stores encoded audio and metadata. WAV (Waveform
  Audio File Format) commonly uses RIFF (Resource Interchange File Format).

[PCM and source contracts](adr/core-and-stft.md) |
[Audio file package](../packages/audio-file/README.md)

## Signal processing and Fourier analysis

- **DSP (digital signal processing)** - Numerical operations on digital signals, including
  filtering, windowing, and Fourier analysis.
- **Time domain** - A representation of a signal in terms of its amplitude over time.
- **Frequency domain** - A representation of a signal in terms of its frequency
  components.
- **DFT (discrete Fourier transform)** - A mathematical transform that decomposes a finite
  sequence of samples into complex frequency coefficients.
- **FFT (fast Fourier transform)** - An algorithm for computing the DFT. Spectral uses a
  radix-2 FFT with power-of-two transform sizes.
- **IFFT (inverse fast Fourier transform)** - Reconstructs samples from DFT coefficients.
- **FFT size (`fftSize`)** - The number of samples in the DFT input after padding. The
  spacing between frequency bins is `sampleRate / fftSize` Hz.
- **Frequency bin** - A discrete frequency represented by a DFT coefficient. Bin `k` has
  frequency `k * sampleRate / fftSize` in the one-sided spectrum.
- **DC (direct current) component** - The zero-frequency bin of a spectrum, associated
  with the signal's mean amplitude.
- **Complex coefficient** - A value with real and imaginary components that encodes the
  magnitude and phase of a frequency component.
- **Phase** - The angular offset of a frequency component, measured in radians or degrees.
- **One-sided spectrum** - The nonnegative-frequency portion of the spectrum of a
  real-valued signal. Spectral retains `fftSize / 2 + 1` bins, including DC and Nyquist.
- **STFT (short-time Fourier transform)** - Fourier transforms over successive windows of
  a signal.
- **Analysis frame** - A segment of audio processed as one unit by a transform or feature
  extractor. An STFT analysis frame produces one spectrum.
- **Window length (`windowLength`)** - The number of input samples included in each
  analysis window.
- **Window function** - A set of weights applied to samples before the FFT. A rectangular
  window uses constant weights of one. A Hann window tapers the samples to reduce spectral
  leakage.
- **Hop size (`hopSize`)** - The number of sample frames between consecutive analysis
  frame starts. The time step is `hopSize / sampleRate` seconds.
- **Overlap** - The number of sample frames shared by successive windows. It is
  `windowLength - hopSize` when the hop is shorter than the window and zero otherwise.
- **Zero padding** - Appending zero-valued samples to fill a partial window or reach the
  FFT size. Increasing the FFT size this way produces a finer frequency grid without
  adding information to the signal.
- **Spectral leakage** - The spreading of a signal's frequency content into neighboring
  FFT bins due to finite-duration observation.

[STFT design](adr/core-and-stft.md)

## Spectra and signal levels

- **Spectrum** - The frequency representation of a signal or analysis frame.
- **Spectrogram** - A two-dimensional representation of frequency content over time,
  commonly displayed with time on the horizontal axis, frequency on the vertical axis, and
  magnitude, power, or decibel level encoded as color.
- **Magnitude** - The absolute value of a complex coefficient,
  `sqrt(real^2 + imaginary^2)`.
- **Power spectrum** - The squared magnitude of each frequency coefficient. Spectral's raw
  power values use the unnormalized STFT coefficients.
- **PSD (power spectral density)** - Power distributed per unit frequency, commonly
  expressed in squared amplitude units per hertz. It requires appropriate normalization of
  spectral power.
- **dB (decibel)** - A logarithmic unit expressing a ratio relative to a reference.
  Spectral uses `20 * log10(magnitude / reference)` for magnitude and
  `10 * log10(power / reference)` for power.
- **Reference level** - The magnitude or power value corresponding to 0 dB.
- **dBFS (decibels relative to full scale)** - A level relative to a defined digital
  full-scale amplitude or power.
- **dB SPL (decibels sound pressure level)** - A sound pressure level relative to a
  reference pressure, typically 20 micropascals in air. Computing it from digital audio
  requires calibration.
- **Decibel floor** - A configured minimum decibel value used for zero and sufficiently
  small inputs.
- **Dynamic range** - The ratio between the largest and smallest levels of interest,
  commonly expressed in decibels.

[Magnitude and power design](adr/magnitude-and-power.md) |
[Decibel conversion design](adr/decibel-conversion.md)

## Mel and cepstral analysis

- **Mel scale** - A perceptual frequency scale intended to approximate how humans perceive
  differences in pitch. Equal intervals in Mel correspond to varying intervals in hertz.
- **HTK (Hidden Markov Model Toolkit)** - A speech recognition toolkit whose Mel
  convention uses `2595 * log10(1 + frequencyHz / 700)`. Spectral exposes this convention
  as `'htk'`.
- **Slaney Mel scale** - An alternative Mel convention that is linear below 1 kHz and
  logarithmic above it. Spectral exposes it as `'slaney'`.
- **Mel band** - A frequency region represented by one weighted combination of FFT bins.
- **Mel filter bank** - A set of overlapping triangular frequency filters whose centers
  are evenly spaced in Mel. Each filter combines FFT-bin power into one Mel-band value.
- **Slaney normalization** - Area normalization of each triangular Mel filter using its
  bandwidth in hertz. This is a separate option from the Mel scale convention.
- **Mel spectrogram** - A time-frequency representation obtained by projecting each power
  spectrum onto a Mel filter bank. Spectral stores the band centers in hertz.
- **Log-Mel spectrogram** - A Mel spectrogram with logarithmically scaled band values.
  Spectral produces it through decibel conversion of Mel power.
- **DCT (discrete cosine transform)** - A transform that expresses a sequence in terms of
  cosine basis functions. Spectral uses the orthonormal type-II DCT (DCT-II) for MFCCs.
- **Cepstrum** - A representation derived by applying a transform to a logarithmic
  spectrum, useful for describing its spectral shape.
- **MFCC (Mel-frequency cepstral coefficient)** - A coefficient obtained by applying a DCT
  to log-Mel band values. Lower-order coefficients describe broad spectral shape.

[Mel spectrogram design](adr/mel-spectrogram.md) | [MFCC design](adr/mfcc.md)

## Acoustic features

- **Spectral centroid** - The magnitude-weighted mean frequency of an analysis frame,
  commonly associated with perceived brightness.
- **Spectral bandwidth** - The spread of a spectrum around its centroid. Spectral uses the
  magnitude-weighted root mean square deviation in hertz.
- **Spectral rolloff** - The frequency at which cumulative spectral power reaches a chosen
  fraction of total frame power, such as 85%.
- **Spectral flux** - A measure of spectral change between consecutive analysis frames.
  Spectral uses the Euclidean distance between their magnitude spectra.
- **RMS (root mean square)** - A measure of signal amplitude calculated as the square root
  of the mean of squared samples. Spectral's `rmsEnergy()` computes this per PCM analysis
  frame.

[Acoustic feature design](adr/acoustic-features.md)

## Visualization

- **Axis coordinates** - The data values associated with indices, such as analysis frame
  starts in seconds and frequency centers in hertz.
- **Cell bounds** - The coordinate intervals associated with individual spectrogram values
  for display and lookup.
- **Display scale** - A mapping from data coordinates to screen positions, such as linear,
  logarithmic, or Mel. Changing the display scale preserves the underlying analysis
  values.
- **Viewport** - The currently visible time and frequency intervals of a spectrogram.
- **Zoom** - Changing the size of the visible coordinate interval, usually around an
  anchor such as the cursor.
- **Pan** - Moving the visible coordinate interval while preserving its width in the
  chosen display scale.

[Visualization coordinate model](adr/visualization-coordinate-model.md) |
[Viewport navigation](adr/viewport-navigation.md) |
[Intensity and color mapping](adr/intensity-and-color-mapping.md)
