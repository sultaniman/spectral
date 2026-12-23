# Core package and batch STFT

**Status** Accepted.

## Decision

Keep PCM contracts, DSP primitives, and synchronous batch analysis in the private
browser-compatible `@spectral/core` workspace package. Internal modules retain their
distinct responsibilities and the [public entry](../../packages/core/src/index.ts)
controls the exposed API. File decoding and visualization depend on the core contracts
through separate packages. Python is reserved for development validation.

## Context and rationale

The first useful analysis path needs PCM input, windows, FFT and result assembly together.
Independent contracts, DSP and analysis packages would add build and publication
boundaries before consumers require them. Synchronous batch operations also give future
workers a predictable analysis entry point to invoke off the main thread.

### PCM and source contracts

- `PcmSignal` carries planar Float32 or Float64 PCM at one positive finite sample rate in
  hertz. Each channel has exactly `frameCount` samples, with optional labels in channel
  order and a caller-provided `sampleUnit` or `null`.
- Analysis borrows stable input arrays during the call, validates finite samples, and
  processes channels independently without implicit normalization.
- `AudioSource.read()` addresses a half-open range of absolute sample frames and returns
  all channels with their original precision. The start, positive requested count, and end
  must be safe integers. A successful read reports the actual count and returns
  caller-owned sample arrays. Short reads signal EOF. Seekable reads at or beyond EOF
  return empty channel arrays. Unknown total length is `null`.
- The sequential-source contract reserves the next unread frame for one read at a time.
  Out-of-order reads reject with `RangeError`, and concurrent reads reject with
  `InvalidStateError`, leaving the current operation intact. A pre-aborted read rejects
  with `AbortError` without consuming samples. If an accepted sequential read is aborted,
  the source becomes unusable and must be reopened. Seekable sources remain usable.
  Resolution commits the read and advances sequential position by the actual count. This
  contract applies when sequential providers are implemented.

The [PCM contract](../../packages/core/src/pcm.ts) and
[in-memory source](../../packages/audio-file/src/pcm-source.ts) implement the current
batch and seekable interfaces.

### STFT convention

All transform options are explicit. Use a power-of-two FFT size from 2 through 1,048,576,
a window length from 1 through FFT size, and a hop from 1 through window length. Periodic
Hann requires at least two samples.

- For input length `L` and hop `H`, emit `ceil(L / H)` left-aligned frames whose starts
  are inside the input. Empty input yields zero frames. Extend partial tail windows with
  zeros, apply window weights, then pad to the FFT size.
- Rectangular weights are one. Periodic Hann weights are
  `0.5 - 0.5 * cos(2 * pi * n / windowLength)`.
- Apply the forward, negative-exponent, unnormalized FFT and retain bins `0..fftSize/2`,
  including DC and Nyquist. Preserve raw coefficient scale and input sample units.
- Time coordinates start at zero and step by `hopSize / sampleRate`. Frequency coordinates
  start at zero and step by `sampleRate / fftSize`. Both steps and final frame time must
  be representable.
- Compute windows, frame products and FFT in Float64. Round real and imaginary components
  once to the explicitly requested output precision, which can differ from input
  precision. Reject nonfinite results.

`StftResult` owns separate real and imaginary arrays per channel, indexed in frame-major
order by `frameIndex * binCount + binIndex`. Shape, axes, units, precision, sample rate,
labels, and effective settings describe the coefficients.

The iterative radix-2 FFT reuses Float64 transform buffers and twiddle tables plus a
Uint32 bit-reversal table (28 bytes per FFT point). The analyzer adds a Float64 frame and
window, reuses the workspace across channels and frames, and skips workspace creation for
empty input. Before allocating results, check
`channelCount * frameCount * binCount * 2 * bytesPerElement` against the default 128 MiB
output budget or the caller's nonnegative safe-integer `maxOutputBytes`. Platform array
limits and scratch memory also apply.

## Consequences

- The caller can reproduce the numerical path with NumPy given the effective configuration
  and declared precision.
- Results are reusable across transforms and visualizations through their explicit
  coordinate and ownership contracts.
- Centered framing, two-sided spectra, additional normalization, pluggable FFT backends,
  and named compatibility profiles require separate decisions.

## Reference and verification

The [STFT implementation](../../packages/core/src/stft/stft.ts) and
[FFT implementation](../../packages/core/src/dsp/fft.ts) define the executable behavior.
[NumPy 2.2 `rfft`](https://numpy.org/doc/2.2/reference/generated/numpy.fft.rfft.html)
supplies the independent unnormalized, one-sided reference. Librosa's
[STFT API](https://librosa.org/doc/0.11.0/generated/librosa.stft.html) and SciPy's
[ShortTimeFFT](https://docs.scipy.org/doc/scipy-1.16.0/reference/generated/scipy.signal.ShortTimeFFT.html)
provide prior art for axes and framing conventions.
[Web Audio AudioBuffer](https://webaudio.github.io/web-audio-api/#AudioBuffer),
[TorchCodec AudioSamples](https://meta-pytorch.org/torchcodec/stable/generated/torchcodec.AudioSamples.html),
and [xarray DataArray](https://docs.xarray.dev/en/stable/generated/xarray.DataArray.html)
inform the buffer and coordinate contracts. [SonicPy](https://pypi.org/project/sonicpy/)
provides prior art for stateful PCM processing.

For each real and imaginary reference coefficient, test
`abs(actual - expected) <= atolFactor * S + rtol * abs(expected)`, where `S` is the sum of
absolute windowed samples before FFT padding. Silent frames must match zero exactly.

| Precision | `atolFactor` |  `rtol` |
| --------- | -----------: | ------: |
| Float32   |       `1e-7` |  `1e-5` |
| Float64   |      `1e-12` | `1e-10` |

The [fixtures](../../validation/fixtures/stft.json) cover silence, impulses, sinusoidal
signals, stereo, empty and partial frames, overlapping windows, shorter windows than FFT
size, and both input and output precisions. Run `pnpm validation:stft:report` to
regenerate the local report with measured errors and backend provenance. These fixture
gates do not establish a general precision guarantee.
