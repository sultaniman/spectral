/** Provide framework-neutral selectors, formatting, and display actions for the playgrounds. */
import type {
  AnalysisState,
  ControllerSnapshot,
  SpectralController,
} from '@spectrals/controller';
import type { WaveformPreset } from './waveform-presets.js';

const millisecondsPerSecond = 1000;
const millisecondsPerMinute = 60 * millisecondsPerSecond;
const hertzPerKilohertz = 1000;
const paletteStopCount = 9;
const maxColorChannelValue = 255;
const maxSpectrumBands = 48;

/** Display name of the generated demonstration recording. */
export const SAMPLE_NAME = 'Harmonic study.wav';

/** Limits and increment of the playground dynamic range slider, in dB. */
export const dynamicRangeSlider = { min: 20, max: 80, step: 5 } as const;

const spectrumChartWidth = 480;
const spectrumChartHeight = 120;
const spectrumChartTopPadding = 4;
const spectrumChartGridRows = 5;

/** Shared SVG geometry for the React and Solid spectrum profiles. */
export const spectrumChart = {
  width: spectrumChartWidth,
  height: spectrumChartHeight,
  viewBox: `0 0 ${spectrumChartWidth} ${spectrumChartHeight}`,
  maxBarHeight: spectrumChartHeight - spectrumChartTopPadding,
  barGap: 3,
  gridLines: Array.from(
    { length: spectrumChartGridRows - 1 },
    (_, index) => ((index + 1) * spectrumChartHeight) / spectrumChartGridRows,
  ),
  inspectTimeStepSeconds: 0.01,
} as const;

/** Close the URL modal before an underlying annotation popover handles Escape. */
export function closeAudioUrlDialogOnEscape(event: KeyboardEvent): void {
  if (!(event.target instanceof Element)) return;

  const dialog = event.target.closest<HTMLDialogElement>(
    'dialog[data-audio-url-dialog][open]',
  );
  if (!dialog) return;

  event.preventDefault();
  dialog.close();
}

/** Map controller analysis state and file opening to display labels and bounded progress. */
export function analysisStatus(analysis: AnalysisState, opening: boolean) {
  if (opening) return { status: 'opening', label: 'Opening audio', progress: undefined };

  const labels = {
    idle: 'Waiting',
    running: 'Analyzing audio',
    ready: 'Analysis ready',
    limited: 'Analysis limited',
    error: 'Analysis failed',
    cancelled: 'Analysis cancelled',
  };
  const progress =
    analysis.status === 'running' &&
    analysis.progress !== undefined &&
    Number.isFinite(analysis.progress)
      ? Math.round(Math.max(0, Math.min(1, analysis.progress)) * 100)
      : undefined;
  return { status: analysis.status, label: labels[analysis.status], progress };
}

/** Present a controller analysis failure using the original error message when available. */
export function analysisErrorMessage(analysis: AnalysisState): string | undefined {
  if (analysis.status !== 'error') return undefined;

  return analysis.error instanceof Error
    ? analysis.error.message
    : String(analysis.error);
}

/** Themes available in the playground header. */
export const workspaceThemeOptions = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
] as const;

/** Theme identifier stored on the document root. */
export type WorkspaceTheme = (typeof workspaceThemeOptions)[number]['value'];

/** Apply playground theme tokens through the document root. */
export function applyWorkspaceTheme(theme: WorkspaceTheme): void {
  document.documentElement.dataset.spectralTheme = theme;
}

/** Axis and legend toggles exposed by the workspace. */
export const scaleVisibilityOptions = [
  { key: 'time', label: 'Time axis' },
  { key: 'amplitude', label: 'Amplitude axis' },
  { key: 'frequency', label: 'Frequency axis' },
  { key: 'legend', label: 'Color legend' },
] as const;

/** Visibility flags for each workspace scale. */
export type ScaleVisibility = Record<
  (typeof scaleVisibilityOptions)[number]['key'],
  boolean
>;

/** Initial visibility of all workspace scales. */
export const defaultScaleVisibility: ScaleVisibility = {
  time: true,
  amplitude: true,
  frequency: true,
  legend: true,
};

/** Local display settings shared by the timeline and inspector controls. */
export interface WorkspacePlotSettings {
  builtins: boolean;
  waveform: boolean;
  spectrogram: boolean;
  waveformPreset: WaveformPreset;
  scales: ScaleVisibility;
}

export const defaultWorkspacePlotSettings: WorkspacePlotSettings = {
  builtins: true,
  waveform: true,
  spectrogram: true,
  waveformPreset: 'square',
  scales: defaultScaleVisibility,
};

/** Reopen the timeline, restoring both plots if both were hidden. */
export function showWorkspacePlots(
  current: WorkspacePlotSettings,
): WorkspacePlotSettings {
  const restoreBoth = !current.waveform && !current.spectrogram;

  return {
    ...current,
    builtins: true,
    waveform: current.waveform || restoreBoth,
    spectrogram: current.spectrogram || restoreBoth,
  };
}

/** Select only fields used by the workspace layout and controls. */
export function selectWorkspaceLayout(snapshot: ControllerSnapshot) {
  const {
    analysis,
    channelIndex,
    display,
    source,
    sourceDurationSeconds,
    spectrogram,
    tiled,
    timeRange,
    viewportModel,
  } = snapshot;
  return {
    analysis,
    channelIndex,
    display,
    source,
    sourceDurationSeconds,
    spectrogram,
    tiled,
    timeRange,
    viewportModel,
  };
}

/** Select the model and cursor state needed by the spectrum inspector. */
export function selectSpectrumInspector(snapshot: ControllerSnapshot) {
  const { source, tiled, spectrogram, display, timeRange, cursor, channelIndex } =
    snapshot;
  return { source, tiled, spectrogram, display, timeRange, cursor, channelIndex };
}

/** Select the status and values shown in the readout. */
export function selectReadout(snapshot: ControllerSnapshot) {
  const {
    analysis,
    tiled,
    sourceDurationSeconds,
    timeRange,
    cursor,
    selectionPreview,
    selections,
  } = snapshot;
  return {
    analysis,
    tiled,
    sourceDurationSeconds,
    timeRange,
    cursor,
    selectionPreview,
    selections,
  };
}

/** Compare explicitly selected fields by identity. */
export function sameSelection<T extends object>(left: T, right: T): boolean {
  return (Object.keys(left) as (keyof T)[]).every((key) =>
    Object.is(left[key], right[key]),
  );
}

/** Derive display-control values while preserving each workspace's defaults. */
export function displayControls(
  display: ControllerSnapshot['display'],
  fallbackPalette: string,
  strictScale = false,
) {
  const range = display.intensity?.options.range;
  const frequencyScale = display.viewportOptions.frequencyScale;
  const dynamicRange = range ? range.max - range.min : dynamicRangeSlider.max;
  return {
    range,
    dynamicRange,
    dynamicRangeSliderValue: Math.min(
      dynamicRangeSlider.max,
      Math.max(dynamicRangeSlider.min, dynamicRange),
    ),
    palette:
      typeof display.colorMapDefinition === 'string'
        ? display.colorMapDefinition
        : fallbackPalette,
    scale: strictScale
      ? frequencyScale === 'log'
        ? 'log'
        : 'linear'
      : typeof frequencyScale === 'string'
        ? frequencyScale
        : 'linear',
  };
}

/** Count channels in either a decoded PCM source or a range source. */
export function sourceChannelCount(snapshot: Pick<ControllerSnapshot, 'source'>): number {
  const source = snapshot.source;
  if (!source) return 0;

  return 'channels' in source ? source.channels.length : source.channelCount;
}

/** Prefer analyzed channel metadata when available, falling back to the source. */
export function displayChannelCount(
  snapshot: Pick<ControllerSnapshot, 'source' | 'tiled' | 'spectrogram'>,
): number {
  return (
    snapshot.tiled?.model.channelCount ??
    snapshot.spectrogram?.channelCount ??
    sourceChannelCount(snapshot)
  );
}

/** Format common mono and stereo channel names for controls. */
export function channelLabel(channel: number, count: number): string {
  if (count === 1) return 'Mono';
  if (count === 2) return channel === 0 ? 'Left' : 'Right';
  return `Channel ${channel + 1}`;
}

/** Format a time in milliseconds, or a placeholder when unavailable. */
export function formatClock(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';

  const milliseconds = Math.max(0, Math.round(seconds * millisecondsPerSecond));
  const minutes = Math.floor(milliseconds / millisecondsPerMinute);
  const wholeSeconds = Math.floor(
    (milliseconds % millisecondsPerMinute) / millisecondsPerSecond,
  );
  const fraction = milliseconds % millisecondsPerSecond;
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${String(fraction).padStart(3, '0')}`;
}

/** Format a frequency in hertz or kilohertz for display. */
export function formatFrequency(hertz: number): string {
  return hertz >= hertzPerKilohertz
    ? `${Number((hertz / hertzPerKilohertz).toFixed(2))} kHz`
    : `${Number(hertz.toFixed(0))} Hz`;
}

/** Sample the active color map into a CSS gradient preview. */
export function paletteGradient(snapshot: Pick<ControllerSnapshot, 'display'>): string {
  const stops = Array.from({ length: paletteStopCount }, (_, index) => {
    const [red, green, blue, alpha] = snapshot.display.colorMap.sample(
      index / (paletteStopCount - 1),
    );
    return `rgba(${red}, ${green}, ${blue}, ${alpha / maxColorChannelValue})`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

/** Change scale and reset frequency bounds, excluding zero for logarithmic axes. */
export function setFrequencyScale(
  controller: SpectralController,
  frequencyScale: 'linear' | 'log',
): void {
  const snapshot = controller.getSnapshot();
  const axis = (snapshot.tiled?.model ?? snapshot.spectrogram)?.frequency;
  const extent = axis?.extent;
  if (!axis || !extent) return;

  const { timeBounds } = snapshot.display.viewportOptions;
  const firstPositiveBin = axis.coordinateAt(Math.min(axis.count - 1, 1));
  const minimum = Math.max(
    extent.min,
    firstPositiveBin > 0 ? firstPositiveBin : extent.max / 1000,
  );
  if (frequencyScale === 'log' && (minimum <= 0 || minimum >= extent.max)) return;

  controller.setViewportOptions({
    timeBounds,
    frequencyScale,
    ...(frequencyScale === 'log'
      ? { frequencyBounds: { min: minimum, max: extent.max } }
      : {}),
  });
  const { viewport, viewportModel } = controller.getSnapshot();
  if (viewport && viewportModel) {
    controller.setViewport({
      ...viewport,
      frequencyHz: viewportModel.bounds.frequencyHz,
    });
  }
}

/** Set dynamic range width while preserving the upper intensity limit. */
export function setDisplayRange(controller: SpectralController, width: number): void {
  const options = controller.getSnapshot().display.intensity?.options;
  if (!options) return;

  controller.setIntensity({
    ...options,
    range: { min: options.range.max - width, max: options.range.max },
  });
}

/** Reduce the cursor frame into peak intensity bands for the inspector. */
export function spectrumProfile(snapshot: ReturnType<typeof selectSpectrumInspector>) {
  const model = snapshot.tiled?.model ?? snapshot.spectrogram;
  const intensity = snapshot.display.intensity;
  const range = snapshot.timeRange;
  const time = snapshot.cursor?.timeSeconds ?? (range ? (range.min + range.max) / 2 : 0);
  const frequencyMax = model?.frequency.extent?.max ?? 0;
  if (!model || !model.time.count || !intensity)
    return { values: [], time, frequencyMax };

  const frame = model.time.indexAt(time);
  if (frame === undefined) return { values: [], time, frequencyMax };

  // A sparse model can have no display row for this time. Zero is a valid sample.
  const channel = snapshot.channelIndex ?? 0;
  const row = model.displayFrameAt?.(channel, frame);
  if (model.displayFrameAt && !row) return { values: [], time, frequencyMax };

  const count = Math.min(maxSpectrumBands, model.frequency.count);
  const values: number[] = [];
  for (let index = 0; index < count; index++) {
    const start = Math.floor((index * model.frequency.count) / count);
    const end = Math.floor(((index + 1) * model.frequency.count) / count);
    let peak = 0;
    for (let bin = start; bin < end; bin++) {
      const value = row
        ? row.values[row.offset + bin]
        : model.displayValueAt
          ? model.displayValueAt(channel, frame, bin)
          : model.valueAt(channel, frame, bin);
      if (value === undefined) return { values: [], time, frequencyMax };

      peak = Math.max(peak, intensity.toIntensity(value));
    }

    values.push(peak);
  }

  return { values, time, frequencyMax };
}
