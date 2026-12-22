import { Show } from 'solid-js';
import { usePlayer, createPlayerSnapshot } from '@spectral/solid';
import { formatPlaybackTime } from '@spectral/playground-shared/playback';

export function PlayerControls() {
  const player = usePlayer();
  const snapshot = createPlayerSnapshot();
  const duration = () => snapshot().durationSeconds ?? 0;
  const errorMessage = () => {
    const error = snapshot().error;
    if (error === undefined) return undefined;
    return error instanceof Error
      ? error.message
      : error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : String(error);
  };

  return (
    <section class="panel player-panel" aria-label="Audio player">
      <div class="panel-header">
        <h2>Player</h2>
        <span class="status" data-testid="player-status" role="status">
          {snapshot().status}
        </span>
      </div>
      <div class="player-transport">
        <button
          class="primary"
          disabled={snapshot().source === undefined}
          onClick={() => {
            if (snapshot().playing) player().pause();
            else
              void player()
                .play()
                .catch(() => {});
          }}
        >
          {snapshot().playing ? 'Pause' : 'Play'}
        </button>
        <button disabled={snapshot().source === undefined} onClick={() => player().stop()}>
          Stop
        </button>
        <label class="player-position">
          <span class="player-time" data-testid="player-time">
            {formatPlaybackTime(snapshot().timeSeconds)}
          </span>
          <input
            aria-label="Playback position"
            type="range"
            min={0}
            max={duration() || 1}
            step="any"
            value={Math.min(duration(), snapshot().timeSeconds)}
            disabled={!duration()}
            onInput={(event) => player().seek(Number(event.currentTarget.value))}
          />
          <span class="player-time">{formatPlaybackTime(snapshot().durationSeconds)}</span>
        </label>
      </div>
      <div class="player-settings">
        <button onClick={() => player().setMuted(!snapshot().muted)} aria-pressed={snapshot().muted}>
          {snapshot().muted ? 'Unmute' : 'Mute'}
        </button>
        <label class="control-row">
          Volume{' '}
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={snapshot().volume}
            onInput={(event) => player().setVolume(Number(event.currentTarget.value))}
          />
        </label>
        <label class="control-row">
          Speed{' '}
          <select
            value={snapshot().playbackRate}
            onChange={(event) => player().setPlaybackRate(Number(event.currentTarget.value))}
          >
            <option value="0.5">0.5×</option>
            <option value="0.75">0.75×</option>
            <option value="1">1×</option>
            <option value="1.25">1.25×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
          </select>
        </label>
        <label class="checkbox-row">
          <input
            type="checkbox"
            checked={snapshot().loop}
            onChange={(event) => player().setLoop(event.currentTarget.checked)}
          />{' '}
          Loop
        </label>
      </div>
      <Show when={errorMessage()}>
        {(error) => (
          <p class="error" role="alert">
            {error()}
          </p>
        )}
      </Show>
    </section>
  );
}
