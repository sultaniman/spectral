/** Shared half-open playback interval policy for transport, controls, and connections. */

import type { PlaybackRange } from './types.js';

/** Recognize a finite, nonempty source-relative interval. */
export function isValidPlaybackRange(range: PlaybackRange): boolean {
  return (
    Number.isFinite(range.min) &&
    Number.isFinite(range.max) &&
    range.min >= 0 &&
    range.min < range.max
  );
}

/** Limit an interval to a known duration, returning no range when it has no playable span. */
export function boundPlaybackRange(
  range: PlaybackRange | undefined,
  duration: number | undefined,
): PlaybackRange | undefined {
  if (
    !range ||
    !isValidPlaybackRange(range) ||
    duration === undefined ||
    !Number.isFinite(duration)
  )
    return undefined;

  const max = Math.min(range.max, duration);
  return range.min < max ? { min: range.min, max } : undefined;
}

/** Compare interval endpoints rather than object identity. */
export function samePlaybackRange(
  left: PlaybackRange | undefined,
  right: PlaybackRange | undefined,
): boolean {
  return left?.min === right?.min && left?.max === right?.max;
}

/** Test whether a time lies in a half-open playback interval. */
export function containsPlaybackTime(range: PlaybackRange, time: number): boolean {
  return time >= range.min && time < range.max;
}
