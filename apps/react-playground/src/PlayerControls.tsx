import { usePlayer, usePlayerSnapshot } from '@spectral/react';
import { formatPlaybackTime } from '@spectral/playground-shared/playback';

export function PlayerControls() {
  const player = usePlayer();
  const snapshot = usePlayerSnapshot();
  const hasSource = snapshot.source !== undefined;
  const duration = snapshot.durationSeconds ?? 0;
  const error = snapshot.error;

  return (
    <section className="panel player-panel" aria-label="Audio player">
      <div className="panel-header">
        <h2>Player</h2>
        <span className="status" data-testid="player-status" role="status">
          {snapshot.status}
        </span>
      </div>
      <div className="player-transport">
        <button
          className="primary"
          disabled={!hasSource}
          onClick={() => {
            if (snapshot.playing) player.pause();
            else void player.play().catch(() => {});
          }}
        >
          {snapshot.playing ? 'Pause' : 'Play'}
        </button>
        <button disabled={!hasSource} onClick={player.stop}>
          Stop
        </button>
        <label className="player-position">
          <span className="player-time" data-testid="player-time">
            {formatPlaybackTime(snapshot.timeSeconds)}
          </span>
          <input
            aria-label="Playback position"
            type="range"
            min={0}
            max={duration || 1}
            step="any"
            value={Math.min(duration, snapshot.timeSeconds)}
            disabled={!duration}
            onChange={(event) => player.seek(Number(event.currentTarget.value))}
          />
          <span className="player-time">{formatPlaybackTime(snapshot.durationSeconds)}</span>
        </label>
      </div>
      <div className="player-settings">
        <button onClick={() => player.setMuted(!snapshot.muted)} aria-pressed={snapshot.muted}>
          {snapshot.muted ? 'Unmute' : 'Mute'}
        </button>
        <label className="control-row">
          Volume{' '}
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={snapshot.volume}
            onChange={(event) => player.setVolume(Number(event.currentTarget.value))}
          />
        </label>
        <label className="control-row">
          Speed{' '}
          <select
            value={snapshot.playbackRate}
            onChange={(event) => player.setPlaybackRate(Number(event.currentTarget.value))}
          >
            <option value="0.5">0.5×</option>
            <option value="0.75">0.75×</option>
            <option value="1">1×</option>
            <option value="1.25">1.25×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
          </select>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={snapshot.loop}
            onChange={(event) => player.setLoop(event.currentTarget.checked)}
          />{' '}
          Loop
        </label>
      </div>
      {error !== undefined && (
        <p className="error" role="alert">
          {error instanceof Error
            ? error.message
            : error && typeof error === 'object' && 'message' in error
              ? String(error.message)
              : String(error)}
        </p>
      )}
    </section>
  );
}
