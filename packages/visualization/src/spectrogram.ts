import {
  matchesPrecision,
  type DecibelSpectrogramResult,
  type MelDecibelSpectrogramResult,
  type MelSpectrogramResult,
  type SpectrogramResult,
} from "@spectral/core";
import { createLinearFrequencyAxis, createMelFrequencyAxis, createTimeAxis, type AxisModel } from "./axes.js";

export type SpectrogramData =
  SpectrogramResult | DecibelSpectrogramResult | MelSpectrogramResult | MelDecibelSpectrogramResult;

export interface SpectralValue {
  readonly channelIndex: number;
  readonly frameIndex: number;
  readonly binIndex: number;
  readonly timeSeconds: number;
  readonly frequencyHz: number;
  readonly value: number;
}

export interface SpectrogramModel<Result extends SpectrogramData = SpectrogramData> extends SpectrogramReadModel {
  readonly result: Result;
  valueAt(channelIndex: number, frameIndex: number, binIndex: number): number;
}

function checkIndex(index: number, count: number): void {
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) {
    throw new RangeError("Index out of bounds");
  }
}

/** Borrow the result and its buffers; their metadata and values must remain stable for the model lifetime. */
export function createSpectrogramModel<Result extends SpectrogramData>(result: Result): SpectrogramModel<Result> {
  if (
    !result ||
    (result.transform !== "stft" && result.transform !== "mel-spectrogram") ||
    result.layout !== "frame-major" ||
    (result.quantity !== "magnitude" && result.quantity !== "power" && result.quantity !== "decibels") ||
    (result.transform === "mel-spectrogram" && (result.quantity as string) === "magnitude")
  ) {
    throw new TypeError("Expected a frame-major scalar spectrogram");
  }

  if (result.precision !== "float32" && result.precision !== "float64") {
    throw new TypeError("Invalid spectrogram precision");
  }

  if (
    (result.valueUnit !== null && typeof result.valueUnit !== "string") ||
    (result.quantity === "decibels" && result.valueUnit !== "dB")
  ) {
    throw new TypeError("Invalid spectrogram value unit");
  }

  const { frameCount, binCount } = result.shape ?? {};
  if (
    !Number.isSafeInteger(frameCount) ||
    frameCount < 0 ||
    !Number.isSafeInteger(binCount) ||
    binCount < 1 ||
    !Number.isSafeInteger(frameCount * binCount)
  ) {
    throw new RangeError("Invalid spectrogram shape");
  }

  if (!Array.isArray(result.channels) || result.channels.length === 0) {
    throw new TypeError("Spectrogram channels must be a nonempty array");
  }

  for (const channel of result.channels) {
    if (!matchesPrecision(channel, result.precision)) {
      throw new TypeError("Invalid spectrogram channel precision");
    }

    if (channel.length !== frameCount * binCount) {
      throw new RangeError("Invalid spectrogram channel length");
    }
  }

  if (result.channelLabels !== undefined) {
    if (!Array.isArray(result.channelLabels) || result.channelLabels.length !== result.channels.length) {
      throw new RangeError("Channel labels must match the channel count");
    }

    for (const label of result.channelLabels) {
      if (typeof label !== "string") {
        throw new TypeError("Channel labels must be strings");
      }
    }
  }

  if (!Number.isFinite(result.sampleRate) || result.sampleRate <= 0 || !result.axes?.time) {
    throw new RangeError("Invalid sample rate or time axis");
  }

  const time = createTimeAxis(result.axes.time, frameCount);
  let frequency: AxisModel<"hertz">;

  if (result.transform === "stft") {
    const fftSize = result.configuration?.fftSize;
    const axis = result.axes.frequency;
    if (
      !Number.isSafeInteger(fftSize) ||
      fftSize < 2 ||
      fftSize % 2 !== 0 ||
      binCount !== fftSize / 2 + 1 ||
      !axis ||
      axis.unit !== "hertz" ||
      axis.start !== 0 ||
      axis.step !== result.sampleRate / fftSize ||
      !Number.isFinite(axis.step) ||
      axis.step <= 0
    ) {
      throw new RangeError("Invalid FFT frequency axis");
    }

    frequency = createLinearFrequencyAxis(axis, binCount);
  } else {
    const axis = result.axes.frequency;
    if (
      !axis ||
      axis.unit !== "hertz" ||
      !matchesPrecision(axis.values, "float64") ||
      !matchesPrecision(result.filterPointsHz, "float64") ||
      axis.values.length !== binCount ||
      result.filterPointsHz.length !== binCount + 2 ||
      result.configuration?.mel?.bandCount !== binCount ||
      result.filterPointsHz[0] < 0 ||
      result.filterPointsHz[binCount + 1] > result.sampleRate / 2
    ) {
      throw new RangeError("Invalid Mel frequency axis");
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
      if (frameIndex === undefined || binIndex === undefined) {
        return undefined;
      }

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

/** A sparse or dense view of a spectrogram. Buffers are borrowed. */
export interface SpectrogramReadModel {
  readonly result: Pick<SpectrogramData, "quantity" | "valueUnit">;
  readonly time: AxisModel<"seconds">;
  readonly frequency: AxisModel<"hertz">;
  readonly channelCount: number;
  valueAt(channelIndex: number, frameIndex: number, binIndex: number): number | undefined;
  query(channelIndex: number, timeSeconds: number, frequencyHz: number): SpectralValue | undefined;
}

export interface SpectrogramTile {
  readonly startFrame: number;
  readonly result: SpectrogramData;
}

export interface TiledSpectrogramModel extends SpectrogramReadModel {
  readonly metadata: SpectrogramData;
  readonly tiles: readonly SpectrogramTile[];
}

function structurallyEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (ArrayBuffer.isView(left) || ArrayBuffer.isView(right)) {
    if (!ArrayBuffer.isView(left) || !ArrayBuffer.isView(right)) {
      return false;
    }
    const a = left as unknown as ArrayLike<number>;
    const b = right as unknown as ArrayLike<number>;
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }
  if (!left || !right || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && structurallyEqual(a[key], b[key]))
  );
}

export function validateSpectrogramTile(metadata: SpectrogramData, totalFrames: number, tile: SpectrogramTile): void {
  const base = createSpectrogramModel(metadata);
  const model = createSpectrogramModel(tile.result);
  createTimeAxis(metadata.axes.time, totalFrames);
  const count = tile.result.shape.frameCount;
  if (
    metadata.shape.frameCount !== 0 ||
    metadata.axes.time.start !== 0 ||
    !Number.isSafeInteger(tile.startFrame) ||
    tile.startFrame < 0 ||
    count <= 0 ||
    !Number.isSafeInteger(tile.startFrame + count) ||
    tile.startFrame + count > totalFrames ||
    tile.result.axes.time.start !== metadata.axes.time.start + tile.startFrame * metadata.axes.time.step ||
    tile.result.axes.time.step !== metadata.axes.time.step ||
    model.channelCount !== base.channelCount
  ) {
    throw new RangeError("Invalid spectrogram tile geometry");
  }
  const descriptor = (result: SpectrogramData) => ({
    transform: result.transform,
    precision: result.precision,
    sampleRate: result.sampleRate,
    quantity: result.quantity,
    valueUnit: result.valueUnit,
    channelLabels: result.channelLabels,
    configuration: result.configuration,
    frequency: result.axes.frequency,
    filterPointsHz: result.transform === "mel-spectrogram" ? result.filterPointsHz : undefined,
    binCount: result.shape.binCount,
  });
  if (!structurallyEqual(descriptor(metadata), descriptor(tile.result))) {
    throw new RangeError("Spectrogram tile metadata does not match");
  }
}

/** Snapshot tile records and borrow their results and buffers. */
export function createTiledSpectrogramModel(
  metadata: SpectrogramData,
  totalFrames: number,
  tiles: readonly SpectrogramTile[],
): TiledSpectrogramModel {
  const base = createSpectrogramModel(metadata);
  if (metadata.shape.frameCount !== 0 || metadata.axes.time.start !== 0) {
    throw new RangeError("Invalid metadata geometry");
  }
  const freezeAxis = <Unit extends "seconds" | "hertz">(axis: AxisModel<Unit>): AxisModel<Unit> =>
    Object.freeze({ ...axis, extent: axis.extent === null ? null : Object.freeze({ ...axis.extent }) });
  const time = freezeAxis(createTimeAxis(metadata.axes.time, totalFrames));
  const frequency = freezeAxis(base.frequency);
  const snapshot = tiles.map((tile) => {
    validateSpectrogramTile(metadata, totalFrames, tile);
    return Object.freeze({ startFrame: tile.startFrame, result: tile.result });
  });
  for (let i = 1; i < snapshot.length; i++) {
    if (snapshot[i].startFrame < snapshot[i - 1].startFrame + snapshot[i - 1].result.shape.frameCount) {
      throw new RangeError("Spectrogram tiles must be sorted and nonoverlapping");
    }
  }
  Object.freeze(snapshot);
  const valueAt = (channelIndex: number, frameIndex: number, binIndex: number): number | undefined => {
    checkIndex(channelIndex, base.channelCount);
    checkIndex(frameIndex, totalFrames);
    checkIndex(binIndex, base.frequency.count);
    let low = 0;
    let high = snapshot.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (snapshot[middle].startFrame <= frameIndex) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    const tile = snapshot[low - 1];
    if (!tile || frameIndex >= tile.startFrame + tile.result.shape.frameCount) {
      return undefined;
    }
    return tile.result.channels[channelIndex][(frameIndex - tile.startFrame) * tile.result.shape.binCount + binIndex];
  };
  return Object.freeze<TiledSpectrogramModel>({
    metadata,
    result: metadata,
    tiles: snapshot,
    time,
    frequency,
    channelCount: base.channelCount,
    valueAt,
    query(channelIndex, timeSeconds, frequencyHz) {
      checkIndex(channelIndex, base.channelCount);
      const frameIndex = time.indexAt(timeSeconds);
      const binIndex = base.frequency.indexAt(frequencyHz);
      if (frameIndex === undefined || binIndex === undefined) {
        return undefined;
      }

      const value = valueAt(channelIndex, frameIndex, binIndex);
      if (value === undefined) {
        return undefined;
      }

      return {
        channelIndex,
        frameIndex,
        binIndex,
        timeSeconds: time.coordinateAt(frameIndex),
        frequencyHz: base.frequency.coordinateAt(binIndex),
        value,
      };
    },
  });
}
