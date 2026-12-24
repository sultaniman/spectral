/** Owns browser media playback and publishes transport state. */

import type {
  PlaybackRange,
  PlaybackSource,
  PlayerOptions,
  PlayerSnapshot,
  PlayerStatus,
  SpectralPlayer,
} from './types.js';
import {
  boundPlaybackRange,
  containsPlaybackTime,
  isValidPlaybackRange,
  samePlaybackRange,
} from './playback-range.js';

const mediaEvents = [
  'loadedmetadata',
  'durationchange',
  'canplay',
  'waiting',
  'timeupdate',
  'play',
  'playing',
  'pause',
  'ended',
  'seeking',
  'seeked',
  'volumechange',
  'ratechange',
  'error',
  'emptied',
  'loadstart',
] as const;

/** Expose a media duration only after the browser reports a finite value. */
function finiteDuration(media: HTMLAudioElement): number | undefined {
  return Number.isFinite(media.duration) && media.duration >= 0
    ? media.duration
    : undefined;
}

/** Isolate subscriber failures from playback state publication. */
function reportSubscriberError(
  error: unknown,
  handler: PlayerOptions['onSubscriberError'],
): void {
  try {
    if (handler) handler(error);
    else if (typeof globalThis.reportError === 'function') globalThis.reportError(error);
    else console.error(error);
  } catch {
    // A listener must not prevent other subscribers from receiving playback changes.
  }
}

/** A browser playback transport with a cached external-store snapshot. */
export function createPlayer(options: PlayerOptions = {}): SpectralPlayer {
  const media = options.createAudio?.() ?? new Audio();
  media.preload = 'metadata';

  let source: PlaybackSource | undefined;
  let objectUrl: string | undefined;
  let pendingSeek: number | undefined;
  let playbackError: unknown;
  let playbackRange: PlaybackRange | undefined;
  let loop = media.loop;
  let disposed = false;
  let replacingSource = false;
  let operation = 0;
  let animationFrame: number | undefined;
  let notifying = false;
  let changed = false;
  const listeners = new Set<{ listener: () => void }>();

  /** Derive transport state from the media element and pending player operations. */
  function readSnapshot(): PlayerSnapshot {
    const durationSeconds = source === undefined ? undefined : finiteDuration(media);
    const playing =
      !disposed &&
      source !== undefined &&
      !media.paused &&
      !media.ended &&
      !media.error &&
      playbackError === undefined;
    const sourceError = source !== undefined ? (media.error ?? undefined) : undefined;
    const error = playbackError ?? sourceError;
    let status: PlayerStatus = 'paused';

    if (disposed) status = 'disposed';
    else if (source === undefined) status = 'idle';
    else if (error !== undefined) status = 'error';
    else if (media.ended) status = 'ended';
    else if (media.readyState === 0 || (playing && media.readyState < 2))
      status = 'loading';
    else if (playing) status = 'playing';

    const nativeTime =
      Number.isFinite(media.currentTime) && media.currentTime >= 0
        ? media.currentTime
        : 0;
    const time = source === undefined ? 0 : (pendingSeek ?? nativeTime);

    return {
      source,
      status,
      timeSeconds: durationSeconds === undefined ? time : Math.min(time, durationSeconds),
      durationSeconds,
      playing,
      seeking: source !== undefined && (pendingSeek !== undefined || media.seeking),
      volume: media.volume,
      muted: media.muted,
      playbackRate: media.playbackRate,
      loop,
      playbackRange,
      error,
      sourceError,
      disposed,
    };
  }

  let snapshot = Object.freeze(readSnapshot());

  /** Notify subscribers of changed snapshots, including updates made during notification. */
  function publish(): void {
    if (replacingSource) return;
    const next = readSnapshot();
    const keys = Object.keys(next) as (keyof PlayerSnapshot)[];
    if (keys.every((key) => Object.is(snapshot[key], next[key]))) return;

    snapshot = Object.freeze(next);
    changed = true;
    if (notifying) return;

    notifying = true;
    try {
      while (changed) {
        changed = false;

        // Subscribers added during this pass must wait for the next notification.
        const currentListeners = [...listeners];
        for (const entry of currentListeners) {
          if (!listeners.has(entry)) continue;
          try {
            entry.listener();
          } catch (error) {
            reportSubscriberError(error, options.onSubscriberError);
          }
        }
      }
    } finally {
      notifying = false;
      if (disposed) listeners.clear();
    }
  }

  /** Reject transport operations after disposal. */
  function active(): void {
    if (disposed) throw new Error('Player is disposed');
  }

  /** Cancel the scheduled animation-frame playback update. */
  function stopClock(): void {
    if (animationFrame !== undefined) {
      globalThis.cancelAnimationFrame?.(animationFrame);
      animationFrame = undefined;
    }
  }

  /** Schedule playback snapshots while the media is playing. */
  function syncClock(): void {
    if (!snapshot.playing || disposed) {
      stopClock();
      return;
    }

    if (
      animationFrame === undefined &&
      typeof globalThis.requestAnimationFrame === 'function'
    ) {
      animationFrame = globalThis.requestAnimationFrame(() => {
        animationFrame = undefined;
        checkRangeEnd();
        publish();
        syncClock();
      });
    }
  }

  /** Publish media state and reconcile the playback update clock. */
  function refresh(): void {
    publish();
    syncClock();
  }

  /** Release range playback and restore the requested native loop setting. */
  function clearRange(): void {
    playbackRange = undefined;
    media.loop = loop;
  }

  /** Loop or stop at the active range boundary. */
  function checkRangeEnd(force = false): void {
    const range = playbackRange;
    if (
      !range ||
      (media.paused && !media.ended) ||
      (!force && media.seeking) ||
      media.currentTime < range.max
    )
      return;

    if (loop) {
      media.currentTime = range.min;
      if (media.paused || media.ended) void play().catch(() => {});
    } else {
      clearRange();
      media.currentTime = range.max;
      pause();
    }
  }

  /** Apply deferred seeks and update transport state after media events. */
  function onMediaEvent(): void {
    if (disposed || replacingSource) return;

    if (media.error) {
      pendingSeek = undefined;
      clearRange();
    } else if (
      source !== undefined &&
      pendingSeek !== undefined &&
      media.readyState > 0
    ) {
      const target = pendingSeek;
      pendingSeek = undefined;
      try {
        media.currentTime = Math.min(target, finiteDuration(media) ?? target);
      } catch (error) {
        playbackError = error;
      }
    }

    checkRangeEnd();
    refresh();
  }

  for (const event of mediaEvents) media.addEventListener(event, onMediaEvent);

  /** Replace the encoded resource and release any previously owned object URL. */
  function setSource(next: PlaybackSource | undefined): void {
    active();
    if (source === next) return;
    if (typeof next === 'string' && next.trim() === '')
      throw new TypeError('Expected a nonempty media URL');

    const nextUrl =
      next !== undefined && typeof next !== 'string'
        ? URL.createObjectURL(next)
        : undefined;
    const previousUrl = objectUrl;
    operation++;
    stopClock();
    replacingSource = true;
    try {
      media.pause();
      source = next;
      objectUrl = nextUrl;
      pendingSeek = undefined;
      playbackError = undefined;
      clearRange();
      if (next === undefined) media.removeAttribute('src');
      else media.src = typeof next === 'string' ? next : nextUrl!;

      media.load();
    } catch (error) {
      source = undefined;
      objectUrl = undefined;
      pendingSeek = undefined;
      playbackError = undefined;
      try {
        media.removeAttribute('src');
        media.load();
      } catch {
        // Release both URLs even when the element cannot be reset.
      }

      if (nextUrl) URL.revokeObjectURL(nextUrl);
      throw error;
    } finally {
      replacingSource = false;
      if (previousUrl) URL.revokeObjectURL(previousUrl);
      refresh();
    }
  }

  /** The media element owns the playback clock and the browser's play permission decision. */
  async function play(): Promise<void> {
    active();
    if (source === undefined) throw new Error('A playback source is required');
    if (media.error) throw media.error;

    const request = ++operation;
    playbackError = undefined;
    try {
      if (media.ended) media.currentTime = playbackRange?.min ?? 0;
      else if (playbackRange && !containsPlaybackTime(playbackRange, media.currentTime)) {
        media.currentTime = playbackRange.min;
      }
      // Invoke play synchronously in the input handler so user activation is preserved.
      const started = media.play();
      refresh();
      await started;
      if (operation === request && !disposed) refresh();
    } catch (error) {
      if (operation !== request || disposed) return;
      playbackError = error ?? new Error('Audio playback failed');
      refresh();
      throw error;
    }
  }

  /** Validate and clamp playback bounds, then disable native whole-source looping. */
  function installRange(range: PlaybackRange): PlaybackRange {
    active();
    if (source === undefined) throw new Error('A playback source is required');
    const duration = finiteDuration(media);
    if (duration === undefined)
      throw new Error('Playback range requires a known duration');
    if (!isValidPlaybackRange(range)) throw new RangeError('Invalid playback range');

    const bounded = boundPlaybackRange(range, duration);
    if (!bounded) throw new RangeError('Playback range is outside the source');

    if (!playbackRange || !samePlaybackRange(playbackRange, bounded)) {
      playbackRange = Object.freeze(bounded);
    }

    media.loop = false;
    return playbackRange;
  }

  /** Update playback bounds and reconcile an active position with them. */
  function setPlaybackRange(range: PlaybackRange): void {
    const activeRange = installRange(range);
    if (!media.paused && media.currentTime < activeRange.min) {
      seek(activeRange.min);
      return;
    }

    if (!media.paused) checkRangeEnd(true);
    refresh();
  }

  /** Seek to the range start and play unless a newer operation supersedes it. */
  async function playRange(range: PlaybackRange): Promise<void> {
    installRange(range);
    const request = operation;
    seek(range.min);
    if (!disposed && operation === request) await play();
  }

  /** Pause the media and invalidate pending play operations. */
  function pause(): void {
    active();
    operation++;
    media.pause();
    refresh();
  }

  /** Clamp a seek and defer it until media metadata is available if necessary. */
  function seek(timeSeconds: number): void {
    active();
    if (!Number.isFinite(timeSeconds) || timeSeconds < 0)
      throw new RangeError('Invalid playback time');
    if (source === undefined) throw new Error('A playback source is required');

    const target = Math.min(timeSeconds, finiteDuration(media) ?? timeSeconds);
    if (playbackRange && !containsPlaybackTime(playbackRange, target)) clearRange();
    if (media.readyState === 0) {
      pendingSeek = target;
    } else {
      pendingSeek = undefined;
      media.currentTime = target;
    }

    refresh();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Expected a subscriber');
      if (disposed) return () => {};
      const entry = { listener };
      listeners.add(entry);
      return () => {
        listeners.delete(entry);
      };
    },
    setSource,
    play,
    playRange,
    setPlaybackRange,
    clearPlaybackRange() {
      active();
      if (!playbackRange) return;
      clearRange();
      refresh();
    },
    pause,
    stop() {
      active();
      const request = operation + 1;
      clearRange();
      pause();
      if (!disposed && operation === request && source !== undefined) seek(0);
    },
    seek,
    setVolume(volume) {
      active();
      if (!Number.isFinite(volume) || volume < 0 || volume > 1)
        throw new RangeError('Volume must be between zero and one');
      media.volume = volume;
      refresh();
    },
    setMuted(muted) {
      active();
      if (typeof muted !== 'boolean') throw new TypeError('muted must be boolean');
      media.muted = muted;
      refresh();
    },
    setPlaybackRate(playbackRate) {
      active();
      if (!Number.isFinite(playbackRate) || playbackRate <= 0)
        throw new RangeError('Playback rate must be positive');
      media.playbackRate = playbackRate;
      media.defaultPlaybackRate = playbackRate;
      refresh();
    },
    setLoop(next) {
      active();
      if (typeof next !== 'boolean') throw new TypeError('loop must be boolean');
      loop = next;
      media.loop = !playbackRange && loop;
      refresh();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      operation++;
      stopClock();
      for (const event of mediaEvents) media.removeEventListener(event, onMediaEvent);

      try {
        media.pause();
        media.removeAttribute('src');
        media.load();
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = undefined;
        source = undefined;
        pendingSeek = undefined;
        playbackError = undefined;
        playbackRange = undefined;
        publish();
      }
    },
  };
}
