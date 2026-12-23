import type { AnalysisState, ControllerSnapshot, SpectralController } from '@spectral/controller';

export const SAMPLE_NAME = 'Harmonic study.wav';

export function analysisStatus(analysis: AnalysisState, opening: boolean) {
  if (opening) return { status: 'opening', label: 'Opening audio…', progress: undefined };

  const labels = {
    idle: 'Waiting',
    running: 'Analyzing audio…',
    ready: 'Analysis ready',
    error: 'Analysis failed',
    cancelled: 'Analysis cancelled',
  };
  const progress =
    analysis.status === 'running' && analysis.progress !== undefined && Number.isFinite(analysis.progress)
      ? Math.round(Math.max(0, Math.min(1, analysis.progress)) * 100)
      : undefined;
  return { status: analysis.status, label: labels[analysis.status], progress };
}

export const workspaceThemeOptions = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'darkroom', label: 'Darkroom' },
] as const;

export type WorkspaceTheme = (typeof workspaceThemeOptions)[number]['value'];

export function applyWorkspaceTheme(theme: WorkspaceTheme): void {
  document.documentElement.dataset.spectralTheme = theme;
}

export const scaleVisibilityOptions = [
  { key: 'time', label: 'Time axis' },
  { key: 'amplitude', label: 'Amplitude axis' },
  { key: 'frequency', label: 'Frequency axis' },
  { key: 'legend', label: 'Color legend' },
] as const;

export type ScaleVisibility = Record<(typeof scaleVisibilityOptions)[number]['key'], boolean>;

export const defaultScaleVisibility: ScaleVisibility = {
  time: true,
  amplitude: true,
  frequency: true,
  legend: true,
};

type WorkspaceSnapshot = Omit<ControllerSnapshot, 'playback' | 'disposed'>;

/** Keep playback-only publications within transport subscriptions. */
export function selectWorkspace(snapshot: ControllerSnapshot): WorkspaceSnapshot {
  const { playback: _playback, disposed: _disposed, ...workspace } = snapshot;
  return workspace;
}

export function sameWorkspace(left: WorkspaceSnapshot, right: WorkspaceSnapshot): boolean {
  return (Object.keys(left) as (keyof WorkspaceSnapshot)[]).every((key) => Object.is(left[key], right[key]));
}

export function sourceChannelCount(snapshot: WorkspaceSnapshot): number {
  const source = snapshot.source;
  if (!source) return 0;
  return 'channels' in source ? source.channels.length : source.channelCount;
}

export function displayChannelCount(snapshot: WorkspaceSnapshot): number {
  return snapshot.tiled?.model.channelCount ?? snapshot.spectrogram?.channelCount ?? sourceChannelCount(snapshot);
}

export function channelLabel(channel: number, count: number): string {
  if (count === 1) return 'Mono';
  if (count === 2) return channel === 0 ? 'Left' : 'Right';
  return `Channel ${channel + 1}`;
}

export function formatClock(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const minutes = Math.floor(milliseconds / 60000);
  const wholeSeconds = Math.floor((milliseconds % 60000) / 1000);
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${String(milliseconds % 1000).padStart(3, '0')}`;
}

export function formatFrequency(hertz: number): string {
  return hertz >= 1000 ? `${Number((hertz / 1000).toFixed(2))} kHz` : `${Number(hertz.toFixed(0))} Hz`;
}

export function paletteGradient(snapshot: WorkspaceSnapshot): string {
  const stops = Array.from({ length: 9 }, (_, index) => {
    const [red, green, blue, alpha] = snapshot.display.colorMap.sample(index / 8);
    return `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

export function setFrequencyScale(controller: SpectralController, frequencyScale: 'linear' | 'log'): void {
  const snapshot = controller.getSnapshot();
  const axis = (snapshot.tiled?.model ?? snapshot.spectrogram)?.frequency;
  const extent = axis?.extent;
  if (!axis || !extent) return;

  const { timeBounds } = snapshot.display.viewportOptions;
  const firstPositiveBin = axis.coordinateAt(Math.min(axis.count - 1, 1));
  const minimum = Math.max(extent.min, firstPositiveBin > 0 ? firstPositiveBin : extent.max / 1000);
  if (frequencyScale === 'log' && (minimum <= 0 || minimum >= extent.max)) return;

  controller.setViewportOptions({
    timeBounds,
    frequencyScale,
    ...(frequencyScale === 'log' ? { frequencyBounds: { min: minimum, max: extent.max } } : {}),
  });
  const { viewport, viewportModel } = controller.getSnapshot();
  if (viewport && viewportModel) {
    controller.setViewport({ ...viewport, frequencyHz: viewportModel.bounds.frequencyHz });
  }
}

export function setDisplayRange(controller: SpectralController, width: number): void {
  const options = controller.getSnapshot().display.intensity?.options;
  if (!options) return;
  controller.setIntensity({ ...options, range: { min: options.range.max - width, max: options.range.max } });
}

export function spectrumProfile(snapshot: WorkspaceSnapshot) {
  const model = snapshot.tiled?.model ?? snapshot.spectrogram;
  const intensity = snapshot.display.intensity;
  const range = snapshot.timeRange;
  const time = snapshot.cursor?.timeSeconds ?? (range ? (range.min + range.max) / 2 : 0);
  const frequencyMax = model?.frequency.extent?.max ?? 0;
  if (!model || !model.time.count || !intensity) return { values: [], time, frequencyMax };

  const frame = model.time.indexAt(time);
  if (frame === undefined) return { values: [], time, frequencyMax };

  const count = Math.min(48, model.frequency.count);
  const values = Array.from({ length: count }, (_, index) => {
    const start = Math.floor((index * model.frequency.count) / count);
    const end = Math.floor(((index + 1) * model.frequency.count) / count);
    let peak = 0;
    for (let bin = start; bin < end; bin++) {
      const value = model.displayValueAt
        ? model.displayValueAt(snapshot.channelIndex ?? 0, frame, bin)
        : model.valueAt(snapshot.channelIndex ?? 0, frame, bin);
      if (value !== undefined) peak = Math.max(peak, intensity.toIntensity(value));
    }
    return peak;
  });

  return { values, time, frequencyMax };
}
