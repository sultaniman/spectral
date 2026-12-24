/** Provides shared labels, formatting, and decisions for player controls. */

import type { PlaybackRange, PlayerSnapshot } from './types.js';
import {
  boundPlaybackRange,
  containsPlaybackTime,
  samePlaybackRange,
} from './playback-range.js';

const secondsPerMinute = 60;
const centisecondsPerSecond = 100;
const centisecondsPerMinute = secondsPerMinute * centisecondsPerSecond;
const seekStepSeconds = 1 / centisecondsPerSecond;
const largeSeekStepFraction = 0.1;
const highVolumeThreshold = 0.5;

/** Defaults shared by the framework playback controls. */
export const defaultPlaybackRates = Object.freeze([0.5, 0.75, 1, 1.25, 1.5, 2]);

/** Provide the standard volume slider range and increments. */
export const volumeSliderBounds = Object.freeze({ max: 1, step: 0.01, largeStep: 0.1 });

/** Provide shared accessible labels for player controls. */
export const playerControlLabels = Object.freeze({
  stop: 'Stop',
  seek: 'Playback position',
  volume: 'Volume',
  rate: 'Speed',
  loop: 'Loop',
});

/** Preserve an explicit accessible name or a reference to an external label. */
export function getPlayerControlLabel(
  label: string | undefined,
  labelledBy: string | undefined,
  fallback: string,
): string | undefined {
  return label ?? (labelledBy ? undefined : fallback);
}

/** Choose a play or pause label for the current transport and range. */
export function getPlayPauseLabel(playing: boolean, range?: PlaybackRange): string {
  return playing ? 'Pause' : range ? 'Play selected region' : 'Play';
}

/** Choose the mute toggle label for the current state. */
export function getMuteLabel(muted: boolean): string {
  return muted ? 'Unmute' : 'Mute';
}

/** Return the mute state used by control presentation. */
export function getPlayerMuteState(muted: boolean): 'muted' | 'unmuted' {
  return muted ? 'muted' : 'unmuted';
}

/** Decide from the latest snapshot when the user activates the control. */
export function getPlayPauseAction(
  state: Pick<
    PlayerSnapshot,
    'playing' | 'playbackRange' | 'durationSeconds' | 'timeSeconds'
  >,
  range?: PlaybackRange,
): 'pause' | 'play' | 'play-range' {
  if (state.playing) return 'pause';
  if (!range) return 'play';

  const active = state.playbackRange;
  const bounded = boundPlaybackRange(range, state.durationSeconds ?? range.max);
  const resume =
    active !== undefined &&
    samePlaybackRange(active, bounded) &&
    containsPlaybackTime(active, state.timeSeconds);

  return resume ? 'play' : 'play-range';
}

/** Determine whether a playback range can be used with the current duration. */
export function isPlaybackRangeUnavailable(
  range: PlaybackRange | undefined,
  duration: number | undefined,
): boolean {
  return range !== undefined && boundPlaybackRange(range, duration) === undefined;
}

/** Format an optional playback time for display. */
export function formatPlayerTime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '--:--';

  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / secondsPerMinute);
  const remainder = whole % secondsPerMinute;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}

/** Format a seek position for accessible control text. */
export function formatPlayerSeekTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return '--:--';

  const centiseconds = Math.max(0, Math.round(seconds * centisecondsPerSecond));
  const minutes = Math.floor(centiseconds / centisecondsPerMinute);
  const remainder = centiseconds % centisecondsPerMinute;
  const wholeSeconds = Math.floor(remainder / centisecondsPerSecond);
  const fraction = remainder % centisecondsPerSecond;

  return `${minutes}:${String(wholeSeconds).padStart(2, '0')}.${String(fraction).padStart(2, '0')}`;
}

/** Return seek slider bounds for an optional duration. */
export function getSeekSliderBounds(duration: number | undefined): {
  max: number;
  step: number;
  largeStep: number;
  available: boolean;
} {
  const available = duration !== undefined && Number.isFinite(duration) && duration > 0;
  const max = available ? duration : 1;

  return {
    max,
    step: seekStepSeconds,
    largeStep: Math.max(seekStepSeconds, max * largeSeekStepFraction),
    available,
  };
}

/** Clamp a player slider value to its valid range. */
export function clampPlayerSliderValue(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

/** Classify a volume for control presentation. */
export function getPlayerVolumeLevel(volume: number): 'zero' | 'low' | 'high' {
  return volume === 0 ? 'zero' : volume < highVolumeThreshold ? 'low' : 'high';
}

/** Format accessible text for the current volume and mute state. */
export function getVolumeControlText(
  volume: number,
  muted: boolean,
): { value: string; accessible: string } {
  const value = `${Math.round(volume * 100)}%`;

  return { value, accessible: `${value}${muted ? ', muted' : ''}` };
}

/** Raising the volume also restores audible playback. */
export function shouldUnmuteForVolume(volume: number, muted: boolean): boolean {
  return volume > 0 && muted;
}

/** Include the current rate in the available control choices. */
export function getPlaybackRateOptions(
  rates: readonly number[],
  current: number,
): readonly number[] {
  return rates.includes(current) ? rates : [...rates, current];
}
