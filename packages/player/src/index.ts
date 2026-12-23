/** Public entry for browser playback, controller connections, and control policy. */

export { createPlayer } from './player.js';
export type {
  PlaybackRange,
  PlaybackSource,
  PlayerOptions,
  PlayerSnapshot,
  PlayerStatus,
  SpectralPlayer,
} from './types.js';
export { connectPlayer } from './controller.js';
export type { PlayerConnectionOptions } from './controller.js';
export { createAnnotationPlayback } from './annotation-playback.js';
export type {
  AnnotationPlayback,
  AnnotationPlaybackSnapshot,
} from './annotation-playback.js';
export {
  clampPlayerSliderValue,
  defaultPlaybackRates,
  formatPlayerSeekTime,
  formatPlayerTime,
  getMuteLabel,
  getPlayPauseAction,
  getPlayPauseLabel,
  getPlaybackRateOptions,
  getPlayerControlLabel,
  getPlayerMuteState,
  getPlayerVolumeLevel,
  getSeekSliderBounds,
  getVolumeControlText,
  isPlaybackRangeUnavailable,
  playerControlLabels,
  shouldUnmuteForVolume,
  volumeSliderBounds,
} from './control-policy.js';
