/** Validates and prepares display models and viewport snapshots. */

import {
  createColorMap,
  createFrequencyScale,
  createIntensityMapper,
  createLinearScale,
  createSpectrogramModel,
  createViewportModel,
} from '@spectral/visualization';
import type {
  IntensityMapper,
  IntensityMappingOptions,
  NumericRange,
  SpectrogramData,
  SpectrogramModel,
  Viewport,
  ViewportAxes,
  ViewportModel,
  ViewportOptions,
} from '@spectral/visualization';
import type { ControllerDisplay, ControllerSnapshot } from './types.js';
import { sourceChannelCount } from './source.js';
import { reconcileTimeRange } from './timeline.js';

const range = (value: NumericRange): NumericRange =>
  Object.freeze({ min: value.min, max: value.max });
const DEFAULT_LINEAR_INTENSITY_RANGE = Object.freeze({ min: 0, max: 1 });
const DEFAULT_DECIBEL_INTENSITY_RANGE = Object.freeze({ min: -80, max: 0 });

/** Validate and copy viewport configuration for immutable state. */
export function snapshotViewportOptions(options: ViewportOptions): ViewportOptions {
  if (!options || typeof options !== 'object') {
    throw new TypeError('Expected viewport options');
  }

  // A positive domain is valid for each supported frequency scale before analysis supplies axis bounds.
  createFrequencyScale(
    options.frequencyBounds ?? { min: 1, max: 2 },
    { start: 0, end: 1 },
    options.frequencyScale,
  );

  const frequencyScale =
    typeof options.frequencyScale === 'object'
      ? Object.freeze({ ...options.frequencyScale })
      : options.frequencyScale;
  if (options.timeBounds !== undefined)
    createLinearScale(options.timeBounds, { start: 0, end: 1 });

  return Object.freeze({
    frequencyScale,
    ...(options.timeBounds === undefined
      ? {}
      : { timeBounds: range(options.timeBounds) }),
    ...(options.frequencyBounds === undefined
      ? {}
      : { frequencyBounds: range(options.frequencyBounds) }),
  });
}

/** Create the controller's initial shared display configuration. */
export function createDefaultDisplay(): ControllerDisplay {
  return Object.freeze({
    viewportOptions: snapshotViewportOptions({ frequencyScale: 'linear' }),
    colorMap: Object.freeze(createColorMap('viridis')),
    colorMapDefinition: 'viridis',
    intensity: undefined,
    waveformAmplitudeLimit: 1,
  });
}

/** Validate and copy a viewport against its model. */
export function snapshotViewport(model: ViewportModel, viewport: Viewport): Viewport {
  model.visibleRanges(viewport);
  return Object.freeze({
    timeSeconds: range(viewport.timeSeconds),
    frequencyHz: range(viewport.frequencyHz),
  });
}

/** Prepare a viewport model and reconciled viewport from current state. */
export function prepareViewport(
  spectrogram: ViewportAxes | undefined,
  options: ViewportOptions,
  previous: Viewport | undefined,
  previousTime?: NumericRange,
): { viewportModel: ViewportModel | undefined; viewport: Viewport | undefined } {
  if (!spectrogram) {
    return { viewportModel: undefined, viewport: undefined };
  }

  const model = createViewportModel(spectrogram, options);
  if (!model) {
    return { viewportModel: undefined, viewport: undefined };
  }

  const bounds = Object.freeze({
    timeSeconds: range(model.bounds.timeSeconds),
    frequencyHz: range(model.bounds.frequencyHz),
  });
  const viewportModel = Object.freeze({
    ...model,
    bounds,
    frequencyScale:
      typeof model.frequencyScale === 'object'
        ? Object.freeze({ ...model.frequencyScale })
        : model.frequencyScale,
  });
  const inside = (value: NumericRange, limit: NumericRange): boolean =>
    value.min >= limit.min && value.max <= limit.max;
  const candidate =
    previous || previousTime
      ? {
          timeSeconds: reconcileTimeRange(
            previous?.timeSeconds ?? previousTime,
            bounds.timeSeconds,
          ),
          frequencyHz:
            previous && inside(previous.frequencyHz, bounds.frequencyHz)
              ? previous.frequencyHz
              : bounds.frequencyHz,
        }
      : bounds;

  let viewport: Viewport;
  try {
    viewport = snapshotViewport(viewportModel, candidate);
  } catch {
    viewport = snapshotViewport(viewportModel, bounds);
  }

  return { viewportModel, viewport };
}

/** Resolve the waveform timeline range from source and viewport state. */
export function waveTimeRange(
  viewport: Viewport | undefined,
  durationSeconds: number | undefined,
): NumericRange | undefined {
  return (
    viewport?.timeSeconds ??
    (durationSeconds !== undefined && durationSeconds > 0
      ? range({ min: 0, max: durationSeconds })
      : undefined)
  );
}

/** Prepare the intensity mapper for the current result and display options. */
export function prepareIntensity(
  options: IntensityMappingOptions | undefined,
  result: Pick<SpectrogramData, 'quantity'> | undefined,
): IntensityMapper | undefined {
  if (
    options?.mode === 'decibels' &&
    result &&
    (result.quantity === 'decibels' || result.quantity !== options.sourceQuantity)
  ) {
    throw new RangeError('Intensity quantity does not match result');
  }

  if (options !== undefined) {
    return Object.freeze(createIntensityMapper(options));
  }

  if (!result) {
    return undefined;
  }

  return Object.freeze(
    createIntensityMapper({
      mode: 'stored',
      range:
        result.quantity === 'decibels'
          ? DEFAULT_DECIBEL_INTENSITY_RANGE
          : DEFAULT_LINEAR_INTENSITY_RANGE,
    }),
  );
}

/** Validate analysis output and prepare its model and display state for publication. */
export function prepareResultState(
  result: SpectrogramData | undefined,
  previous: ControllerSnapshot,
): Pick<
  ControllerSnapshot,
  | 'result'
  | 'spectrogram'
  | 'viewportModel'
  | 'viewport'
  | 'timeRange'
  | 'channelIndex'
  | 'display'
> {
  if (!result) {
    const count = sourceChannelCount(previous.source);
    const bounds = waveTimeRange(undefined, previous.sourceDurationSeconds);
    return {
      result,
      spectrogram: undefined,
      viewportModel: undefined,
      viewport: undefined,
      timeRange: bounds ? reconcileTimeRange(previous.timeRange, bounds) : undefined,
      channelIndex:
        count === undefined
          ? undefined
          : previous.channelIndex !== undefined && previous.channelIndex < count
            ? previous.channelIndex
            : 0,
      display: previous.display,
    };
  }

  const rawModel = createSpectrogramModel(result);
  if (
    previous.source &&
    (previous.source.sampleRate !== result.sampleRate ||
      sourceChannelCount(previous.source) !== rawModel.channelCount)
  ) {
    throw new RangeError('Result does not match source');
  }

  const freezeAxis = <T extends typeof rawModel.time | typeof rawModel.frequency>(
    axis: T,
  ): T =>
    Object.freeze({
      ...axis,
      extent: axis.extent === null ? null : range(axis.extent),
    }) as unknown as T;
  const spectrogram = Object.freeze({
    ...rawModel,
    time: freezeAxis(rawModel.time),
    frequency: freezeAxis(rawModel.frequency),
  });
  let viewportOptions = previous.display.viewportOptions;
  let prepared: ReturnType<typeof prepareViewport>;
  const sourceBounds = waveTimeRange(undefined, previous.sourceDurationSeconds);
  const unchangedSourceRange =
    !previous.viewport &&
    sourceBounds &&
    previous.timeRange &&
    previous.timeRange.min === sourceBounds.min &&
    previous.timeRange.max === sourceBounds.max;
  const previousTime = unchangedSourceRange ? undefined : previous.timeRange;
  try {
    prepared = prepareViewport(
      spectrogram,
      viewportOptions,
      previous.viewport,
      previousTime,
    );
  } catch {
    viewportOptions = snapshotViewportOptions({ frequencyScale: 'linear' });
    prepared = prepareViewport(spectrogram, viewportOptions, undefined, previousTime);
  }

  let intensity = previous.display.intensity;
  const previousQuantity =
    previous.tiled?.model.metadata.quantity ?? previous.result?.quantity;
  if (
    !intensity ||
    (previousQuantity !== undefined && previousQuantity !== result.quantity) ||
    (intensity.options.mode === 'decibels' &&
      intensity.options.sourceQuantity !== result.quantity)
  )
    intensity = prepareIntensity(undefined, result);

  const display = Object.freeze({ ...previous.display, viewportOptions, intensity });
  return {
    result,
    spectrogram,
    ...prepared,
    timeRange: waveTimeRange(prepared.viewport, previous.sourceDurationSeconds),
    channelIndex:
      previous.channelIndex !== undefined && previous.channelIndex < rawModel.channelCount
        ? previous.channelIndex
        : 0,
    display,
  };
}
