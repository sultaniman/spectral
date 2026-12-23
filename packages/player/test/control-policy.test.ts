/** Tests for player control policy behavior. */

import { describe, expect, it } from 'vitest';
import {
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
  shouldUnmuteForVolume,
  volumeSliderBounds,
} from '../src/index.js';

describe('player control policies', () => {
  it('resumes only a matching range while the position is inside its bounded interval', () => {
    const range = { min: 7, max: 12 };
    const state = {
      playing: false,
      durationSeconds: 10,
      timeSeconds: 8,
      playbackRange: { min: 7, max: 10 },
    };

    expect(getPlayPauseAction(state, range)).toBe('play');
    expect(getPlayPauseAction({ ...state, timeSeconds: 7 }, range)).toBe('play');
    expect(getPlayPauseAction({ ...state, timeSeconds: 10 }, range)).toBe('play-range');
    expect(getPlayPauseAction({ ...state, timeSeconds: 6 }, range)).toBe('play-range');
    expect(getPlayPauseAction(state, { min: 8, max: 10 })).toBe('play-range');
    expect(getPlayPauseAction({ ...state, playbackRange: undefined }, range)).toBe(
      'play-range',
    );
    expect(getPlayPauseAction({ ...state, playing: true }, range)).toBe('pause');
    expect(getPlayPauseAction(state)).toBe('play');
  });

  it('disables unavailable ranges and supplies safe seek bounds', () => {
    expect(isPlaybackRangeUnavailable(undefined, undefined)).toBe(false);
    expect(isPlaybackRangeUnavailable({ min: 1, max: 2 }, undefined)).toBe(true);
    expect(isPlaybackRangeUnavailable({ min: 10, max: 12 }, 10)).toBe(true);
    expect(isPlaybackRangeUnavailable({ min: 9, max: 12 }, 10)).toBe(false);
    expect(isPlaybackRangeUnavailable({ min: 3, max: 2 }, 10)).toBe(true);
    expect(isPlaybackRangeUnavailable({ min: -1, max: 2 }, 10)).toBe(true);

    for (const duration of [undefined, 0, -1, NaN, Infinity]) {
      expect(getSeekSliderBounds(duration)).toEqual({
        max: 1,
        step: 0.01,
        largeStep: 0.1,
        available: false,
      });
    }

    expect(getSeekSliderBounds(0.05)).toEqual({
      max: 0.05,
      step: 0.01,
      largeStep: 0.01,
      available: true,
    });
    expect(getSeekSliderBounds(100)).toEqual({
      max: 100,
      step: 0.01,
      largeStep: 10,
      available: true,
    });
    expect(clampPlayerSliderValue(-1, 10)).toBe(0);
    expect(clampPlayerSliderValue(11, 10)).toBe(10);
  });

  it('formats time and volume consistently for visible and accessible values', () => {
    expect(formatPlayerTime(undefined)).toBe('--:--');
    expect(formatPlayerTime(Infinity)).toBe('--:--');
    expect(formatPlayerTime(-1)).toBe('0:00');
    expect(formatPlayerTime(65.99)).toBe('1:05');
    expect(formatPlayerSeekTime(59.999)).toBe('1:00.00');
    expect(formatPlayerSeekTime(65.126)).toBe('1:05.13');
    expect(formatPlayerSeekTime(NaN)).toBe('--:--');

    expect(getVolumeControlText(0.254, true)).toEqual({
      value: '25%',
      accessible: '25%, muted',
    });
    expect(getVolumeControlText(1, false)).toEqual({ value: '100%', accessible: '100%' });
    expect([0, 0.49, 0.5].map(getPlayerVolumeLevel)).toEqual(['zero', 'low', 'high']);
    expect(getPlayerMuteState(true)).toBe('muted');
    expect(shouldUnmuteForVolume(0, true)).toBe(false);
    expect(shouldUnmuteForVolume(0.01, true)).toBe(true);
    expect(shouldUnmuteForVolume(0.01, false)).toBe(false);
    expect(volumeSliderBounds).toEqual({ max: 1, step: 0.01, largeStep: 0.1 });
  });

  it('preserves explicit accessible labels and current custom playback rates', () => {
    expect(getPlayerControlLabel('Listen', 'heading', 'Play')).toBe('Listen');
    expect(getPlayerControlLabel(undefined, 'heading', 'Play')).toBeUndefined();
    expect(getPlayerControlLabel(undefined, undefined, 'Play')).toBe('Play');
    expect(getPlayPauseLabel(false)).toBe('Play');
    expect(getPlayPauseLabel(false, { min: 1, max: 2 })).toBe('Play selected region');
    expect(getPlayPauseLabel(true, { min: 1, max: 2 })).toBe('Pause');
    expect(getMuteLabel(true)).toBe('Unmute');
    expect(getPlaybackRateOptions(defaultPlaybackRates, 1)).toBe(defaultPlaybackRates);
    expect(getPlaybackRateOptions([1, 2], 1.3)).toEqual([1, 2, 1.3]);
  });
});
