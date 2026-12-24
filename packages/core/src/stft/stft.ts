/** @file Batch and block short-time Fourier transforms. */

import { availableFrameSamples, frameGeometry } from '../framing.js';
import { copyChannelLabels } from '../results/metadata.js';
import { checkOutputSize } from '../buffers.js';
import { createRealFft, isSupportedFftSize, MAX_FFT_SIZE } from '../dsp/fft.js';
import { createWindow } from '../dsp/window.js';
import { validatePcm, type PcmSamples, type PcmSignal } from '../pcm.js';
import type {
  Float32StftResult,
  Float64StftResult,
  StftBlock,
  StftChannelData,
  StftExecutionOptions,
  StftOptions,
  StftResult,
  StftResultMetadata,
} from './types.js';

/** Validate transform size, window geometry, and output precision. */
export function validateStftOptions(options: StftOptions): void {
  const { fftSize, windowLength, hopSize, window, precision } = options;

  if (!isSupportedFftSize(fftSize)) {
    throw new RangeError(`fftSize must be a power of two from 2 through ${MAX_FFT_SIZE}`);
  }

  if (!Number.isSafeInteger(windowLength) || windowLength < 1 || windowLength > fftSize) {
    throw new RangeError('windowLength must be an integer between 1 and fftSize');
  }

  if (!Number.isSafeInteger(hopSize) || hopSize < 1 || hopSize > windowLength) {
    throw new RangeError('hopSize must be an integer between 1 and windowLength');
  }

  if (window !== 'rectangular' && window !== 'hann-periodic') {
    throw new TypeError('window must be rectangular or hann-periodic');
  }

  if (window === 'hann-periodic' && windowLength < 2) {
    throw new RangeError('hann-periodic requires at least two samples');
  }

  if (precision !== 'float32' && precision !== 'float64') {
    throw new TypeError('STFT precision must be float32 or float64');
  }
}

/** Reuse Float64 scratch across frames and channels. Each channel gets its own output buffers. */
function analyzeChannels<T extends PcmSamples>(
  input: PcmSignal,
  options: StftOptions,
  frameCount: number,
  binCount: number,
  allocate: (length: number) => T,
): StftChannelData<T>[] {
  if (frameCount === 0) {
    return input.channels.map(() => ({ real: allocate(0), imaginary: allocate(0) }));
  }

  const { fftSize, windowLength, hopSize, window } = options;
  const weights = createWindow(windowLength, window);
  const frame = new Float64Array(fftSize);
  const fft = createRealFft(fftSize);
  const coefficientsPerChannel = frameCount * binCount;

  return input.channels.map((samples) => {
    const real = allocate(coefficientsPerChannel);
    const imaginary = allocate(coefficientsPerChannel);

    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      // Successive windows overlap whenever hopSize is smaller than windowLength.
      const frameStart = frameIndex * hopSize;
      const availableSamples = availableFrameSamples(
        input.frameCount,
        frameStart,
        windowLength,
      );

      for (let sample = 0; sample < availableSamples; sample++) {
        frame[sample] = samples[frameStart + sample] * weights[sample];
      }

      // Clear reused samples beyond this window, including any tail past the end of the input.
      frame.fill(0, availableSamples);

      fft.transform(frame);

      // Store consecutive bins for each frame, retaining DC through Nyquist from the real FFT.
      const firstCoefficient = frameIndex * binCount;

      for (let bin = 0; bin < binCount; bin++) {
        const index = firstCoefficient + bin;
        real[index] = fft.real[bin];
        imaginary[index] = fft.imaginary[bin];
        // Check after storage because a finite Float64 value can overflow Float32.
        if (!Number.isFinite(real[index]) || !Number.isFinite(imaginary[index])) {
          throw new RangeError(
            'STFT coefficient is not finite in the requested precision',
          );
        }
      }
    }

    return { real, imaginary };
  });
}

/**
 * Compute a synchronous batch STFT with left-aligned frames and zero padding at the tail.
 * Borrows input buffers for the call and returns caller-owned coefficient arrays.
 * @throws {RangeError} If the requested output exceeds its budget or coefficients overflow.
 */
export function stft(
  input: PcmSignal,
  options: StftOptions & { readonly precision: 'float32' },
  execution?: StftExecutionOptions,
): Float32StftResult;
/** Compute a left-aligned, zero-padded STFT in Float64 precision. */
export function stft(
  input: PcmSignal,
  options: StftOptions & { readonly precision: 'float64' },
  execution?: StftExecutionOptions,
): Float64StftResult;
/** Compute a left-aligned, zero-padded STFT with the requested precision. */
export function stft(
  input: PcmSignal,
  options: StftOptions,
  execution?: StftExecutionOptions,
): StftResult;
/** Compute a left-aligned, zero-padded STFT with the requested precision. */
export function stft(
  input: PcmSignal,
  options: StftOptions,
  execution?: StftExecutionOptions,
): StftResult {
  return stftBlock(
    {
      startFrame: 0,
      frameCount: Math.ceil(input.frameCount / options.hopSize),
      pcm: input,
    },
    options,
    execution,
  );
}

/** Analyze explicitly selected frames from a PCM block, including its available right halo. */
export function stftBlock(
  block: StftBlock,
  options: StftOptions,
  execution?: StftExecutionOptions,
): StftResult {
  validateStftOptions(options);
  validatePcm(block.pcm);

  const { startFrame, frameCount, pcm: input } = block;
  const { fftSize, windowLength, hopSize, window, precision } = options;
  const { sampleRate, sampleUnit, channelLabels } = input;

  if (
    !Number.isSafeInteger(startFrame) ||
    startFrame < 0 ||
    !Number.isSafeInteger(startFrame * hopSize) ||
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    frameCount > Math.ceil(input.frameCount / hopSize)
  ) {
    throw new RangeError(
      'STFT block frame coordinates must be nonnegative safe integers within the PCM block',
    );
  }

  const lastFrame = startFrame + Math.max(0, frameCount - 1);
  if (!Number.isSafeInteger(lastFrame) || !Number.isSafeInteger(lastFrame * hopSize)) {
    throw new RangeError('STFT block last sample offset must be a safe integer');
  }

  const { timeStep } = frameGeometry(input.frameCount, hopSize, sampleRate);
  const startTime = startFrame * timeStep;
  const lastFrameTime = lastFrame * timeStep;

  // Real-input FFTs have conjugate symmetry, leaving N/2 + 1 distinct one-sided bins.
  const binCount = fftSize / 2 + 1;

  checkOutputSize(frameCount, binCount, input.channels.length, precision, execution, 2);

  // Frame starts are spaced by the hop duration. FFT bins are spaced by sampleRate / fftSize.
  const frequencyStep = sampleRate / fftSize;
  if (
    !Number.isFinite(timeStep) ||
    !Number.isFinite(startTime) ||
    !Number.isFinite(lastFrameTime) ||
    frequencyStep === 0
  ) {
    throw new RangeError(
      'sampleRate and STFT settings must produce representable axis coordinates',
    );
  }

  const metadata: StftResultMetadata = {
    transform: 'stft',
    quantity: 'complex-coefficient',
    layout: 'frame-major',
    sampleRate,
    valueUnit: sampleUnit,
    ...copyChannelLabels(channelLabels),
    shape: { frameCount, binCount },
    axes: {
      time: { start: startTime, step: timeStep, unit: 'seconds' },
      frequency: { start: 0, step: frequencyStep, unit: 'hertz' },
    },
    configuration: {
      fftSize,
      windowLength,
      hopSize,
      window,
      frameAnchor: 'left',
      tail: 'zero-pad',
      sidedness: 'one-sided',
      fftNormalization: 'none',
      windowNormalization: 'none',
      oneSidedScaling: 'none',
    },
  };

  if (precision === 'float32') {
    const channels = analyzeChannels(
      input,
      options,
      frameCount,
      binCount,
      (length) => new Float32Array(length),
    );
    return { ...metadata, precision, channels };
  }

  const channels = analyzeChannels(
    input,
    options,
    frameCount,
    binCount,
    (length) => new Float64Array(length),
  );
  return { ...metadata, precision, channels };
}
