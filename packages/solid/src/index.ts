/** Public framework bindings, resource queries, controls, and composable plot parts. */
export { createBrowserSession } from '@spectrals/browser';
export type { BrowserSession, BrowserSessionSnapshot } from '@spectrals/browser';
export {
  SpectralProvider,
  useSpectralController,
  createSpectralSnapshot,
  createSpectralSelector,
  SpectrogramViewer,
  WaveformViewer,
} from './bindings.js';
export type { ViewerProps } from './bindings.js';
export { Button, Checkbox, Select } from './controls.js';
export type { ButtonProps, CheckboxProps, ControlSize, SelectProps } from './controls.js';
export { RangeSlider } from './range-slider.js';
export type { RangeSliderProps } from './range-slider.js';
export { Player } from './player-parts.js';
export type { PlayerRootProps, PlayerWaveformProps } from './player-parts.js';
export {
  PlayerProvider,
  usePlayer,
  createPlayerSnapshot,
  createPlayerSelector,
} from './player.js';
export type {
  PlotAxisVisibility,
  PlotDisplayOverrides,
  PlotDragMode,
  PlotWheelZoom,
  AnnotationInteractionOptions,
  AnnotationResizeUpdate,
  ViewRenderSample,
  WaveformStyle,
} from '@spectrals/viewer';
export {
  PlayPauseButton,
  StopButton,
  SeekSlider,
  CurrentTime,
  Duration,
  VolumeSlider,
  MuteButton,
  PlaybackRateSelect,
  LoopToggle,
  PlayerStatus,
} from './player-controls.js';
export type {
  PlayerButtonProps,
  PlayPauseButtonProps,
  PlayerTimeProps,
  PlayerSliderProps,
  VolumeSliderProps,
  PlaybackRateSelectProps,
  LoopToggleProps,
  PlayerStatusProps,
} from './player-controls.js';
export {
  createSpectralAnalysis,
  createWaveform,
  createPlayerState,
} from './resources.js';
export {
  WaveformRoot,
  SpectrogramRoot,
  usePlotContext,
  createPlotSnapshot,
  createPlotSelector,
  WaveformSurface,
  SpectrogramSurface,
  TimeAxis,
  FrequencyAxis,
  AmplitudeAxis,
  Playhead,
  CursorLayer,
  SelectionLayer,
  AnnotationLayer,
  LoadingIndicator,
} from './plot-roots.js';
export type {
  WaveformRootProps,
  SpectrogramRootProps,
  PlotPartProps,
} from './plot-roots.js';
export type {
  AnalysisResourceOptions,
  AnalysisResourceSnapshot,
} from '@spectrals/controller';
export { AnnotationPanel, AnnotationEditor } from './annotations.js';
export type { AnnotationPanelProps, AnnotationEditorProps } from './annotations.js';
export type { AnnotationDraft, AnnotationDraftBounds } from '@spectrals/viewer';
export { PlotNavigation } from './plot-navigation.js';
export type { PlotNavigationProps } from './plot-navigation.js';
