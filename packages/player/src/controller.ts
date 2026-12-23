/** Synchronizes a borrowed player and controller without feedback loops. */

import type {
  ControllerSnapshot,
  PlaybackState,
  SpectralController,
} from '@spectral/controller';
import type { PlaybackRange, SpectralPlayer } from './types.js';

/** Choose whether a connected player follows playback position and selection. */
export interface PlayerConnectionOptions {
  /** Keep the playback position in view when it moves outside the current time range. */
  readonly followPlayback?: boolean;
  /** Keep active playback within the latest committed time selection. */
  readonly followSelection?: boolean;
}

/** Compare playback position and activity. */
function samePlayback(left: PlaybackState, right: PlaybackState): boolean {
  return left.timeSeconds === right.timeSeconds && left.playing === right.playing;
}

/** Compare optional playback interval endpoints independently of object identity. */
function sameRange(
  left: PlaybackRange | undefined,
  right: PlaybackRange | undefined,
): boolean {
  return left?.min === right?.min && left?.max === right?.max;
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
  // Guard both directions: subscriptions can fire synchronously during a transport update.
  let applyingController = false;
  let publishing: PlaybackState | undefined;
  let previous = controller.getSnapshot();
  let previousTime = player.getSnapshot().timeSeconds;
  let unsubscribePlayer: (() => void) | undefined;
  let unsubscribeController: (() => void) | undefined;

  /** Unsubscribe both stores without disposing either borrowed object. */
  function disconnect(): void {
    if (disconnected) return;
    disconnected = true;
    unsubscribePlayer?.();
    unsubscribeController?.();
  }

  /** Move the visible time window to include playback when following is enabled. */
  function reveal(timeSeconds: number): void {
    if (!options.followPlayback || disconnected) return;
    const {
      timeRange: range,
      viewportModel,
      sourceDurationSeconds,
      disposed,
    } = controller.getSnapshot();
    const bounds =
      viewportModel?.bounds.timeSeconds ??
      (sourceDurationSeconds !== undefined && sourceDurationSeconds > 0
        ? { min: 0, max: sourceDurationSeconds }
        : undefined);
    if (disposed || !range || !bounds) return;
    if (timeSeconds >= range.min && timeSeconds <= range.max) return;

    const width = range.max - range.min;
    const min = Math.max(
      bounds.min,
      Math.min(timeSeconds - width / 2, bounds.max - width),
    );
    const max = Math.min(bounds.max, min + width);

    if (min < max && (min !== range.min || max !== range.max)) {
      controller.setTimeRange({ min, max });
    }
  }

  /** Clamp the latest committed selection to the playable duration. */
  function selectedRange(
    snapshot: ControllerSnapshot,
    duration: number | undefined,
  ): PlaybackRange | undefined {
    const selection = options.followSelection
      ? snapshot.selections.at(-1)?.timeSeconds
      : undefined;
    if (!selection || duration === undefined || selection.min >= duration)
      return undefined;

    return { min: selection.min, max: Math.min(selection.max, duration) };
  }

  /** Publish transport state and optionally follow playback or the current selection. */
  function syncFromPlayer(): void {
    if (disconnected || applyingController) return;
    let transport = player.getSnapshot();
    let current = controller.getSnapshot();
    if (current.disposed) {
      disconnect();
      return;
    }

    const selection = selectedRange(current, transport.durationSeconds);
    if (
      transport.playing &&
      selection &&
      !sameRange(transport.playbackRange, selection)
    ) {
      applyingController = true;
      try {
        player.setPlaybackRange(selection);
        transport = player.getSnapshot();
        current = controller.getSnapshot();
      } finally {
        applyingController = false;
      }
    }

    if (current.disposed || disconnected) {
      disconnect();
      return;
    }

    const positionChanged = transport.timeSeconds !== previousTime;
    previousTime = transport.timeSeconds;

    // Decoding and native playback can differ slightly at EOF. Use the controller's clamped domain.
    const playback: PlaybackState = {
      timeSeconds: Math.min(
        transport.timeSeconds,
        current.sourceDurationSeconds ?? transport.timeSeconds,
      ),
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

  /** Apply shared playback, source, and selection changes to the player without feedback. */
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

    const sourceChanged =
      current.source !== prior.source || current.sourceId !== prior.sourceId;
    const playbackChanged =
      !samePlayback(current.playback, prior.playback) &&
      !(publishing && samePlayback(current.playback, publishing));
    const selectionChanged =
      options.followSelection &&
      !sameRange(
        current.selections.at(-1)?.timeSeconds,
        prior.selections.at(-1)?.timeSeconds,
      );
    if (!sourceChanged && !playbackChanged && !selectionChanged) return;

    applyingController = true;
    try {
      if (sourceChanged) {
        // The application owns the encoded resource. Stop the old recording before it is replaced.
        player.stop();
      } else if (transport.source !== undefined) {
        const selection = selectedRange(current, transport.durationSeconds);
        if (selectionChanged && (!selection || !transport.playing))
          player.clearPlaybackRange();
        if (
          playbackChanged &&
          current.playback.timeSeconds !== prior.playback.timeSeconds &&
          current.playback.timeSeconds !== transport.timeSeconds
        ) {
          player.seek(current.playback.timeSeconds);
        }
        if (playbackChanged && current.playback.playing !== prior.playback.playing) {
          if (current.playback.playing) {
            const active = player.getSnapshot().playbackRange;
            const start =
              selection && !sameRange(active, selection)
                ? player.playRange(selection)
                : player.play();
            void start.catch(() => syncFromPlayer());
          } else player.pause();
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
