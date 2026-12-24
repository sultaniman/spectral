/** @file Shared frame-wise feature metadata and output allocation. */

import { copyChannelLabels } from '../results/metadata.js';
import type { RealChannelValues } from '../results/types.js';
import type { PcmSamples, Precision } from '../pcm.js';
import { checkOutputSize, createRealChannelValues } from '../buffers.js';
import type { StftExecutionOptions, UniformAxis } from '../stft/types.js';

/** Time coordinates and metadata common to scalar frame features. */
export interface FrameFeatureMetadata {
  readonly layout: 'frame-major';
  readonly sampleRate: number;
  readonly channelLabels?: readonly string[];
  readonly valueUnit: string | null;
  readonly shape: { readonly frameCount: number };
  readonly axes: { readonly time: UniformAxis<'seconds'> };
}

/** Frame feature metadata paired with precision-specific channel buffers. */
export type FrameFeatureResult<M extends FrameFeatureMetadata> = M & RealChannelValues;

/** Construct frame-wise feature metadata from source coordinates. */
export function frameFeatureMetadata<Unit extends string | null>(
  sampleRate: number,
  frameCount: number,
  time: UniformAxis<'seconds'>,
  valueUnit: Unit,
  channelLabels?: readonly string[],
): FrameFeatureMetadata & { readonly valueUnit: Unit } {
  // Scalar features retain source time coordinates while owning their metadata.
  return {
    layout: 'frame-major',
    sampleRate,
    ...copyChannelLabels(channelLabels),
    valueUnit,
    shape: { frameCount },
    axes: { time: { ...time } },
  };
}

/** Allocate and calculate feature values independently for each channel. */
function calculateChannels<T extends PcmSamples>(
  frameCount: number,
  channelCount: number,
  calculateValue: (channelIndex: number, frameIndex: number) => number,
  allocate: (length: number) => T,
): T[] {
  return Array.from({ length: channelCount }, (_, channelIndex) => {
    const values = allocate(frameCount);

    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      values[frameIndex] = calculateValue(channelIndex, frameIndex);
      // A finite Float64 result may overflow when written to a Float32 buffer.
      if (!Number.isFinite(values[frameIndex])) {
        throw new RangeError('Feature value is not finite in the requested precision');
      }
    }

    return values;
  });
}

/** Allocate a scalar time series for each channel and calculate values in frame order. */
export function calculateFrameSeries(
  precision: Precision,
  frameCount: number,
  channelCount: number,
  calculateValue: (channelIndex: number, frameIndex: number) => number,
  execution?: StftExecutionOptions,
): RealChannelValues {
  checkOutputSize(frameCount, 1, channelCount, precision, execution, 1, 'Feature');

  return createRealChannelValues(precision, (allocate) =>
    calculateChannels(frameCount, channelCount, calculateValue, allocate),
  );
}
