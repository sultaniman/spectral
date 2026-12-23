import type { PlaybackState, SpectralController } from '@spectral/controller';
import type { SpectralPlayer } from './types.js';

export interface PlayerConnectionOptions {
  /** Keep the playback position in view when it moves outside the current time range. */
  readonly followPlayback?: boolean;
}

function samePlayback(left: PlaybackState, right: PlaybackState): boolean {
  return left.timeSeconds === right.timeSeconds && left.playing === right.playing;
}

/** Borrow both stores and synchronize transport actions with the shared playback position. */
export function connectPlayer(
  player: SpectralPlayer,
  controller: SpectralController,
  options: PlayerConnectionOptions = {},
): () => void {
  if (player.getSnapshot().disposed || controller.getSnapshot().disposed) {
    throw new Error('Cannot connect a disposed player or controller');
  }

  let disconnected = false;
  let applyingController = false;
  let publishing: PlaybackState | undefined;
  let previous = controller.getSnapshot();
  let previousTime = player.getSnapshot().timeSeconds;
  let unsubscribePlayer: (() => void) | undefined;
  let unsubscribeController: (() => void) | undefined;

  function disconnect(): void {
    if (disconnected) return;
    disconnected = true;
    unsubscribePlayer?.();
    unsubscribeController?.();
  }

  function reveal(timeSeconds: number): void {
    if (!options.followPlayback || disconnected) return;
    const { timeRange: range, viewportModel, sourceDurationSeconds, disposed } = controller.getSnapshot();
    const bounds =
      viewportModel?.bounds.timeSeconds ??
      (sourceDurationSeconds !== undefined && sourceDurationSeconds > 0
        ? { min: 0, max: sourceDurationSeconds }
        : undefined);
    if (disposed || !range || !bounds) return;
    if (timeSeconds >= range.min && timeSeconds < range.max) return;

    const width = range.max - range.min;
    const min = Math.max(bounds.min, Math.min(timeSeconds - width / 2, bounds.max - width));
    const max = Math.min(bounds.max, min + width);

    if (min < max && (min !== range.min || max !== range.max)) {
      controller.setTimeRange({ min, max });
    }
  }

  function syncFromPlayer(): void {
    if (disconnected || applyingController) return;
    const transport = player.getSnapshot();
    const positionChanged = transport.timeSeconds !== previousTime;
    previousTime = transport.timeSeconds;
    const current = controller.getSnapshot();
    if (current.disposed) {
      disconnect();
      return;
    }

    // Decoding and native playback can differ slightly at EOF. Use the controller's clamped domain.
    const playback: PlaybackState = {
      timeSeconds: Math.min(transport.timeSeconds, current.sourceDurationSeconds ?? transport.timeSeconds),
      playing: transport.playing,
    };
    const last = publishing;
    publishing = playback;
    try {
      if (!samePlayback(playback, current.playback)) controller.setPlayback(playback);
    } finally {
      publishing = last;
    }

    if (transport.disposed) {
      disconnect();
    } else if (transport.source !== undefined && positionChanged) {
      reveal(player.getSnapshot().timeSeconds);
    }
  }

  function syncFromController(): void {
    if (disconnected) return;
    const current = controller.getSnapshot();
    const prior = previous;
    previous = current;
    if (current.disposed) {
      disconnect();
      return;
    }

    const transport = player.getSnapshot();
    if (transport.disposed) {
      disconnect();
      return;
    }

    const sourceChanged = current.source !== prior.source || current.sourceId !== prior.sourceId;
    const playbackChanged = !samePlayback(current.playback, prior.playback);
    if (!sourceChanged && (!playbackChanged || (publishing && samePlayback(current.playback, publishing)))) return;

    applyingController = true;
    try {
      if (sourceChanged) {
        // The application owns the encoded resource. Stop the old recording before it is replaced.
        player.stop();
      } else if (transport.source !== undefined) {
        if (
          current.playback.timeSeconds !== prior.playback.timeSeconds &&
          current.playback.timeSeconds !== transport.timeSeconds
        ) {
          player.seek(current.playback.timeSeconds);
        }
        if (current.playback.playing !== prior.playback.playing) {
          if (current.playback.playing) void player.play().catch(() => syncFromPlayer());
          else player.pause();
        }
      }
    } finally {
      applyingController = false;
      syncFromPlayer();
    }
  }

  unsubscribeController = controller.subscribe(syncFromController);
  unsubscribePlayer = player.subscribe(syncFromPlayer);
  syncFromPlayer();
  return disconnect;
}
