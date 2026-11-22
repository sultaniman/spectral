# Phase 1 contracts and batch STFT

**Status:** Proposed

Phase 1 takes in-memory PCM and returns complex STFT coefficients with time and frequency coordinates. It defines the source read contract for later adapters. The executable path covers in-memory analysis, window functions, a replaceable FFT backend, and Python reference fixtures. File decoding, chunked analysis, rendering, and workers belong to later phases.

Production code runs in browsers and keeps DSP and analysis independent of DOM and framework APIs. Python is used for development validation.

## PCM input and source reads

```ts
type PcmSamples = Float32Array | Float64Array;
type Precision = 'float32' | 'float64';

interface PcmFormat {
  readonly sampleRate: number;
  readonly channelLabels?: readonly string[];
  readonly sampleUnit: string | null;
}

interface PcmSignalData<T extends PcmSamples> extends PcmFormat {
  readonly channels: readonly T[];
  readonly frameCount: number;
}

type PcmSignal =
  | (PcmSignalData<Float32Array> & { readonly precision: 'float32' })
  | (PcmSignalData<Float64Array> & { readonly precision: 'float64' });

interface AudioChunk<T extends PcmSamples> {
  readonly startFrame: number;
  readonly frameCount: number;
  readonly channels: readonly T[];
}

interface AudioSourceData<T extends PcmSamples> extends PcmFormat {
  readonly channelCount: number;
  readonly frameCount: number | null;
  readonly seekable: boolean;
  read(startFrame: number, frameCount: number, signal?: AbortSignal): Promise<AudioChunk<T>>;
}

type AudioSource =
  | (AudioSourceData<Float32Array> & { readonly precision: 'float32' })
  | (AudioSourceData<Float64Array> & { readonly precision: 'float64' });
```

A `PcmSignal` contains decoded, in-memory PCM at one positive, finite sample rate in hertz. It has one or more channels. Each channel array has the declared precision and exactly `frameCount` samples. At channel index `c` and sample frame `i`, `channels[c][i]` is the sample at time `i / sampleRate` seconds. Labels, when supplied, match channel count and order. `sampleUnit` identifies the caller's unit, such as volts, or is `null` when unspecified.

The analyzer borrows the input buffers for the call and reads supplied values without normalizing, clipping, or downmixing. Callers keep the buffers stable during analysis. TypeScript's `readonly` protects the properties and channel list. Typed array elements remain mutable. Validate array lengths, types, and finite sample values at the analysis boundary.

A source read requests all channels over the absolute, half-open range `[startFrame, startFrame + frameCount)`. The offset, positive request count, and range end must be safe integers, and negative offsets are invalid. A successful chunk reports the requested start and actual count and preserves source channel order and precision. A short read means EOF. A seekable read at or beyond EOF returns a zero-length array for each channel. Unknown source length is `null`.

A sequential source starts at frame zero and accepts one read at a time at the next unread frame. An out-of-order read rejects with `RangeError` and a concurrent read rejects with `InvalidStateError`. These rejections leave the current read and position intact. A signal already aborted at entry rejects with `AbortError` before reading and leaves the source usable. If cancellation wins after an accepted read starts, the read rejects with `AbortError`. A seekable source remains usable. A sequential source becomes unusable because its underlying decoder may have advanced. Subsequent reads reject with `InvalidStateError`, and the caller must obtain a new source to resume. A read commits its result and advances the sequential position by the actual count when it resolves. An abort after resolution leaves that result and position change in effect. Each successful read transfers ownership of its sample arrays to the caller.

## Raw STFT result

```ts
interface StftOptions {
  readonly fftSize: number;
  readonly windowLength: number;
  readonly hopSize: number;
  readonly window: 'rectangular' | 'hann-periodic';
  readonly precision: Precision;
}

interface StftExecutionOptions {
  readonly maxOutputBytes?: number;
}

declare function stft(input: PcmSignal, options: StftOptions, execution?: StftExecutionOptions): StftResult;

interface StftChannelData<T extends PcmSamples> {
  readonly real: T;
  readonly imaginary: T;
}

interface UniformAxis<Unit extends 'seconds' | 'hertz'> {
  readonly start: number;
  readonly step: number;
  readonly unit: Unit;
}

interface StftResultData<T extends PcmSamples> {
  readonly transform: 'stft';
  readonly quantity: 'complex-coefficient';
  readonly layout: 'frame-major';
  readonly sampleRate: number;
  readonly valueUnit: string | null;
  readonly channelLabels?: readonly string[];
  readonly shape: { readonly frameCount: number; readonly binCount: number };
  readonly axes: {
    readonly time: UniformAxis<'seconds'>;
    readonly frequency: UniformAxis<'hertz'>;
  };
  readonly configuration: Omit<StftOptions, 'precision'> & {
    readonly frameAnchor: 'left';
    readonly tail: 'zero-pad';
    readonly sidedness: 'one-sided';
    readonly fftNormalization: 'none';
    readonly windowNormalization: 'none';
    readonly oneSidedScaling: 'none';
  };
  readonly channels: readonly StftChannelData<T>[];
}

type StftResult =
  | (StftResultData<Float32Array> & { readonly precision: 'float32' })
  | (StftResultData<Float64Array> & { readonly precision: 'float64' });
```

Channel order matches the input. Each real and imaginary array has `shape.frameCount * shape.binCount` entries. The same offset in both arrays, `frameIndex * shape.binCount + binIndex`, gives one complex coefficient. The caller owns the output buffers. The result's top-level `precision` describes coefficient storage and is selected independently of input precision.

The shape gives the lengths of the time and frequency axes. The coordinate at index `i` is `start + i * step`. Magnitude is `hypot(real, imaginary)`. Squared magnitude is `real² + imaginary²`. Power spectral density and decibels require their own conventions for normalization and reference.

### Dense output limit

Before allocating coefficient arrays, check the dimensions and compute `channelCount * frameCount * binCount * 2 * bytesPerElement` with checked integer arithmetic. Use 4 bytes for Float32 or 8 for Float64. The default limit is 128 MiB (134,217,728 bytes). A caller may supply a nonnegative safe integer `maxOutputBytes` to override it. Throw `RangeError` for an unsafe size or a result above the limit, with the requested size and budget when representable. The limit covers coefficient storage. Per-array platform limits and available memory also apply. The FFT backend must document its maximum supported size and workspace needs, and reuse its per-frame workspace across frames and channels.

### Proposed first numerical convention

- Supply all five transform options explicitly. Use a power-of-two FFT size from 2 through 1,048,576, an integer window length between one and the FFT size, and an integer hop between one and the window length. Periodic Hann requires at least two samples. The FFT size cap also bounds the per-frame working set.
- For input length `L` and hop `H`, use `ceil(L / H)` frames at sample offsets `0, H, 2H, …`. Empty input yields zero STFT frames. Every frame whose start is inside the signal is emitted, including partial frames at the end.
- Form each frame from `windowLength` samples, filling unavailable samples with zeros. Multiply by the window and append zeros up to `fftSize`. The rectangular window uses weights of one. The periodic Hann uses `0.5 - 0.5 * cos(2πn / windowLength)`.
- Apply the forward DFT with the negative exponent and no normalization. Keep bins zero through `fftSize / 2`, inclusive. Keep the raw coefficient scale for every bin, including interior bins. Preserve the input unit as `valueUnit`.
- Generate windows, multiply samples, and compute the FFT in Float64 for both output modes. Float32 output rounds each component on storage. Reject coefficients that become nonfinite in computation or storage with `RangeError`. Empty input skips window and FFT setup.
- The time axis starts at zero seconds and steps by `hopSize / sampleRate`. The frequency axis starts at zero hertz and steps by `sampleRate / fftSize`.

The internal backend is an iterative radix-2 FFT implemented in TypeScript. It reuses Float64 transform buffers and twiddle tables and a Uint32 permutation table across frames and channels. These arrays use 28 bytes per FFT point. The analyzer also allocates one Float64 FFT input frame and one Float64 window. Axis steps and the final frame time must be representable as finite numbers, and both steps must be positive. Otherwise, `stft()` throws `RangeError`.

For mono input `[1, 0, 0, 0, 0, 1, 0, 0]` at 8 Hz with a rectangular window and `fftSize = windowLength = hopSize = 4`, the result has shape `{ frameCount: 2, binCount: 3 }`. Time coordinates are `[0, 0.5]` seconds and frequency coordinates are `[0, 2, 4]` hertz.

| STFT frame | Real by bin  | Imaginary by bin |
| ---------- | ------------ | ---------------- |
| 0          | `[1, 1, 1]`  | `[0, 0, 0]`      |
| 1          | `[1, 0, -1]` | `[0, -1, 0]`     |

The flat buffers are `real = [1, 1, 1, 1, 0, -1]` and `imaginary = [0, 0, 0, 0, -1, 0]`, up to floating-point error. Frame 1, bin 1 is at offset 4 and gives `0 − 1i`.

## Prior-art research

- **SonicPy 0.1.2** is a stateful PCM speed and pitch processor. Its Python binding accepts mono short/float PCM byte buffers, returns newly allocated output bytes that can be short, and exposes `flush()`. Its API provides a reference for stateful PCM processing. [PyPI package](https://pypi.org/project/sonicpy/) · [binding source](https://github.com/tugstugi/sonicpy/blob/master/src/pysonic.c)
- **librosa 0.11** returns complex values shaped `(..., frequency, frame)`; sample/time coordinates are derived with helpers. A caller may supply output storage. [STFT API](https://librosa.org/doc/0.11.0/generated/librosa.stft.html)
- **SciPy 1.16 `ShortTimeFFT`** returns complex `frequency × frame` slices and exposes frequency/time axes, FFT mode, window scaling, and centered frame times, which may be negative at the signal boundary. [API](https://docs.scipy.org/doc/scipy-1.16.0/reference/generated/scipy.signal.ShortTimeFFT.html)
- **TorchCodec 0.17** separates its decoder from `AudioSamples`, which carries channel-major PCM, sample rate, duration, and the first-sample presentation timestamp; range reads are half-open. [AudioDecoder](https://meta-pytorch.org/torchcodec/0.17/generated/torchcodec.decoders.AudioDecoder.html) · [AudioSamples](https://meta-pytorch.org/torchcodec/stable/generated/torchcodec.AudioSamples.html)

- **Web Audio `AudioBuffer`** stores Float32 PCM in separate channel arrays. This is the browser reference for the in-memory layout. [Web Audio specification](https://webaudio.github.io/web-audio-api/#AudioBuffer)
- **xarray `DataArray`** associates dimensions and coordinates with numerical arrays. Spectral applies that idea with named time and frequency axes and a fixed layout. [DataArray](https://docs.xarray.dev/en/stable/generated/xarray.DataArray.html)

## Acceptance and implementation order

1. Define the browser-safe PCM, source, and result contracts.
2. Add windows and an FFT backend, then implement batch framing and result assembly.
3. Generate deterministic fixtures using NumPy 2.2.6. Construct each frame independently from the offsets and window formula above, then call `numpy.fft.rfft(windowed, n=fftSize, norm='backward')` with Float64 input. Quantize PCM to its declared input precision before framing and round each output component to the requested storage precision. Pin the Python environment and record generator and NumPy versions in fixture metadata. [NumPy rfft documentation](https://numpy.org/doc/2.2/reference/generated/numpy.fft.rfft.html)
4. Cover silence, impulse, sinusoid, stereo isolation, empty and short inputs, and non-power-of-two input lengths. Include a full window followed by multiple padded overlapping frames with the input length divisible by the hop. Include a window shorter than the FFT and exercise both output precisions with both input precisions. Check dimensions and layout exactly and verify coordinates and coefficients independently.
5. Apply the coefficient pass criteria below to each real and imaginary component. Record maximum absolute error, relative error for nonzero reference components, and the FFT backend name, version or repository revision, and computation precision in the validation report.

For each frame, let `S` be the sum of the absolute values of the Float64 windowed samples before FFT padding. Pass when `abs(actual - expected) <= atolFactor * S + rtol * abs(expected)`. With silent frames, both components must equal zero. These are initial fixture gates. Revisit them using measured evidence before publishing precision guarantees.

| Output precision | `atolFactor` | `rtol`  |
| ---------------- | ------------ | ------- |
| Float32          | `1e-7`       | `1e-5`  |
| Float64          | `1e-12`      | `1e-10` |

Centered framing, full two-sided spectra, additional scaling conventions, and named reference compatibility profiles are later API decisions.
