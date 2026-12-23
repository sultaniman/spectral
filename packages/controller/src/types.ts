/** Defines the controller contract and shared state snapshots. */

import type { TiledAnalysisOptions, TiledAnalysisSnapshot } from './tiled-analysis.js';
import type { Annotation } from '@spectral/annotations';
import type { AudioSource, PcmSignal } from '@spectral/core';
import type {
  BuiltinColorMapName,
  AxisZoom,
  ColorMap,
  ColorStop,
  Cursor,
  IntensityMapper,
  IntensityMappingOptions,
  NumericRange,
  Selection,
  SpectrogramData,
  SpectrogramModel,
  Viewport,
  ViewportModel,
  ViewportOptions,
  ViewportPanOptions,
  ViewportZoomOptions,
} from '@spectral/visualization';

/** Accept in-memory PCM or a readable audio source, borrowed by the controller. */
export type ControllerSource = PcmSignal | AudioSource;

/** Pass a source, cancellation signal, and progress reporter to an executor. */
export interface AnalysisRequest {
  readonly source: ControllerSource;
  readonly signal: AbortSignal;
  readonly reportProgress: (fraction: number) => void;
}

/** Produce spectrogram data for the controller, synchronously or asynchronously. */
export type AnalysisExecutor = (
  request: AnalysisRequest,
) => SpectrogramData | PromiseLike<SpectrogramData>;

/** Describe the current analysis lifecycle and optional progress or error. */
export type AnalysisState =
  | { readonly status: 'idle' }
  | { readonly status: 'running'; readonly progress: number | undefined }
  | { readonly status: 'ready' }
  /** Available data cannot cover the full viewport within the configured analysis budgets. */
  | { readonly status: 'limited' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'error'; readonly error: unknown };

/** Group shared viewport, color, intensity, and waveform display settings. */
export interface ControllerDisplay {
  readonly viewportOptions: ViewportOptions;
  readonly colorMapDefinition: BuiltinColorMapName | readonly ColorStop[];
  readonly colorMap: ColorMap;
  readonly intensity: IntensityMapper | undefined;
  readonly waveformAmplitudeLimit: number;
}

/** Represent shared playback position and transport activity. */
export interface PlaybackState {
  readonly timeSeconds: number;
  readonly playing: boolean;
}

/** Describe a preview, commit, clear, or cancellation of selection state. */
export type SelectionUpdate =
  | { readonly type: 'preview'; readonly selection: Selection | undefined }
  | { readonly type: 'commit'; readonly selection: Selection }
  | { readonly type: 'clear' | 'cancel' };

/** All views share this snapshot. Source and result buffers are borrowed. */
export interface ControllerSnapshot {
  readonly source: ControllerSource | undefined;
  readonly sourceId: string | undefined;
  readonly sourceDurationSeconds: number | undefined;
  readonly analysis: AnalysisState;
  readonly result: SpectrogramData | undefined;
  readonly spectrogram: SpectrogramModel | undefined;
  readonly tiled: TiledAnalysisSnapshot | undefined;
  readonly viewportModel: ViewportModel | undefined;
  readonly viewport: Viewport | undefined;
  readonly timeRange: NumericRange | undefined;
  readonly channelIndex: number | undefined;
  readonly display: ControllerDisplay;
  readonly cursor: Cursor | undefined;
  readonly selections: readonly Selection[];
  readonly selectionPreview: Selection | undefined;
  readonly annotations: readonly Annotation[];
  readonly playback: PlaybackState;
  readonly disposed: boolean;
}

/** Configure controller subscriber error handling. */
export interface ControllerOptions {
  readonly onSubscriberError?: (error: unknown) => void;
}

/** Expose shared snapshots and actions for linked views and analysis. */
export interface SpectralController {
  getSnapshot(): ControllerSnapshot;
  subscribe(listener: () => void): () => void;
  setSource(source: ControllerSource | undefined, sourceId?: string): void;
  setResult(result: SpectrogramData | undefined, sourceId?: string): void;
  analyze(executor: AnalysisExecutor): Promise<SpectrogramData | undefined>;
  startTiledAnalysis(options: TiledAnalysisOptions): void;
  refreshTiledAnalysis(): void;
  cancel(): void;
  /** Set a time window in seconds, within the current timeline bounds. */
  setTimeRange(range: NumericRange): void;
  /** Zoom by a positive factor around an optional normalized anchor (default 0.5). */
  zoomTime(options: AxisZoom): void;
  /** Pan by a fraction of the current time window. */
  panTime(fraction: number): void;
  /** Show the entire current timeline domain. */
  fitTime(): void;
  /** Fit the latest committed or supplied selection within the timeline and frequency bounds. */
  fitSelection(selection?: Selection): void;
  setViewportOptions(options: ViewportOptions): void;
  setViewport(viewport: Viewport): void;
  zoom(options: ViewportZoomOptions): void;
  pan(options: ViewportPanOptions): void;
  resetViewport(): void;
  setChannelIndex(channelIndex: number): void;
  setIntensity(options: IntensityMappingOptions | undefined): void;
  setColorMap(stops: BuiltinColorMapName | readonly ColorStop[]): void;
  setWaveformAmplitudeLimit(amplitudeLimit: number): void;
  setCursor(cursor: Cursor | undefined): void;
  setSelections(selections: readonly Selection[]): void;
  updateSelection(update: SelectionUpdate): void;
  setAnnotations(annotations: readonly Annotation[]): void;
  setPlayback(playback: PlaybackState): void;
  seek(timeSeconds: number): void;
  setPlaying(playing: boolean): void;
  dispose(): void;
}
