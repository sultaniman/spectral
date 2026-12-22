import {
  matchesPrecision,
  type DecibelSpectrogramResult,
  type MelDecibelSpectrogramResult,
  type MelSpectrogramResult,
  type SpectrogramResult,
} from '@spectral/core';
import { createLinearFrequencyAxis, createMelFrequencyAxis, createTimeAxis, type AxisModel } from './axes.js';

export type SpectrogramData =
  | SpectrogramResult
  | DecibelSpectrogramResult
  | MelSpectrogramResult
  | MelDecibelSpectrogramResult;

export interface SpectralValue {
  readonly channelIndex: number;
  readonly frameIndex: number;
  readonly binIndex: number;
  readonly timeSeconds: number;
  readonly frequencyHz: number;
  readonly value: number;
}

export interface SpectrogramModel<Result extends SpectrogramData = SpectrogramData> {
  readonly result: Result;
  readonly time: AxisModel<'seconds'>;
  readonly frequency: AxisModel<'hertz'>;
  readonly channelCount: number;
  valueAt(channelIndex: number, frameIndex: number, binIndex: number): number;
  query(channelIndex: number, timeSeconds: number, frequencyHz: number): SpectralValue | undefined;
}

function checkIndex(index: number, count: number): void {
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new RangeError('Index out of bounds');
  }
}

/** Borrow the result and its buffers; their metadata and values must remain stable for the model lifetime. */
export function createSpectrogramModel<Result extends SpectrogramData>(result: Result): SpectrogramModel<Result> {
  if (
    !result ||
    (result.transform !== 'stft' && result.transform !== 'mel-spectrogram') ||
    result.layout !== 'frame-major' ||
    (result.quantity !== 'magnitude' && result.quantity !== 'power' && result.quantity !== 'decibels') ||
    (result.transform === 'mel-spectrogram' && (result.quantity as string) === 'magnitude')
  ) {
    throw new TypeError('Expected a frame-major scalar spectrogram');
  }

  if (result.precision !== 'float32' && result.precision !== 'float64') {
    throw new TypeError('Invalid spectrogram precision');
  }

  if (
    (result.valueUnit !== null && typeof result.valueUnit !== 'string') ||
    (result.quantity === 'decibels' && result.valueUnit !== 'dB')
  ) {
    throw new TypeError('Invalid spectrogram value unit');
  }

  const { frameCount, binCount } = result.shape ?? {};
  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isSafeInteger(binCount) ||
    binCount < 1 ||
    !Number.isSafeInteger(frameCount * binCount)
  ) {
    throw new RangeError('Invalid spectrogram shape');
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError('Spectrogram channels must be a nonempty array');
  }

  for (const channel of result.channels) {
    if (!matchesPrecision(channel, result.precision)) {
      throw new TypeError('Invalid spectrogram channel precision');
    }

    if (channel.length !== frameCount * binCount) {
      throw new RangeError('Invalid spectrogram channel length');
    }
  }

  if (result.channelLabels !== undefined) {
    if (!Array.isArray(result.channelLabels) || result.channelLabels.length !== result.channels.length) {
      throw new RangeError('Channel labels must match the channel count');
    }

    for (const label of result.channelLabels) {
      if (typeof label !== 'string') throw new TypeError('Channel labels must be strings');
    }
  }

  if (!Number.isFinite(result.sampleRate) || result.sampleRate <= 0 || !result.axes?.time) {
    throw new RangeError('Invalid sample rate or time axis');
  }

  const time = createTimeAxis(result.axes.time, frameCount);
  let frequency: AxisModel<'hertz'>;

  if (result.transform === 'stft') {
    const fftSize = result.configuration?.fftSize;
    const axis = result.axes.frequency;
    if (
      !Number.isSafeInteger(fftSize) ||
      fftSize < 2 ||
      fftSize % 2 !== 0 ||
      binCount !== fftSize / 2 + 1 ||
      !axis ||
      axis.unit !== 'hertz' ||
      axis.start !== 0 ||
      axis.step !== result.sampleRate / fftSize ||
      !Number.isFinite(axis.step) ||
      axis.step <= 0
    ) {
      throw new RangeError('Invalid FFT frequency axis');
    }

    frequency = createLinearFrequencyAxis(axis, binCount);
  } else {
    const axis = result.axes.frequency;
    if (
      !axis ||
      axis.unit !== 'hertz' ||
      !matchesPrecision(axis.values, 'float64') ||
      !matchesPrecision(result.filterPointsHz, 'float64') ||
      axis.values.length !== binCount ||
      result.filterPointsHz.length !== binCount + 2 ||
      result.configuration?.mel?.bandCount !== binCount ||
      result.filterPointsHz[0] < 0 ||
      result.filterPointsHz[binCount + 1] > result.sampleRate / 2
    ) {
      throw new RangeError('Invalid Mel frequency axis');
    }

    frequency = createMelFrequencyAxis(axis.values, result.filterPointsHz);
  }

  const channelCount = result.channels.length;
  const valueAt = (channelIndex: number, frameIndex: number, binIndex: number): number => {
    checkIndex(channelIndex, channelCount);
    checkIndex(frameIndex, frameCount);
    checkIndex(binIndex, binCount);
    return result.channels[channelIndex][frameIndex * binCount + binIndex];
  };

  return {
    result,
    time,
    frequency,
    channelCount,
    valueAt,
    query(channelIndex, timeSeconds, frequencyHz) {
      checkIndex(channelIndex, channelCount);
      const frameIndex = time.indexAt(timeSeconds);
      const binIndex = frequency.indexAt(frequencyHz);
      if (frameIndex === undefined || binIndex === undefined) return undefined;

      return {
        channelIndex,
        frameIndex,
        binIndex,
        timeSeconds: time.coordinateAt(frameIndex),
        frequencyHz: frequency.coordinateAt(binIndex),
        value: valueAt(channelIndex, frameIndex, binIndex),
      };
    },
  };
}
