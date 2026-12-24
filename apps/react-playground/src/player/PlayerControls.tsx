/** Compose React transport controls against the shared player context. */
import {
  CurrentTime,
  Duration,
  LoopToggle,
  MuteButton,
  PlaybackRateSelect,
  PlayerStatus,
  PlayPauseButton,
  SeekSlider,
  StopButton,
  usePlayerSelector,
  VolumeSlider,
} from '@spectrals/react';
import type { PlaybackRange } from '@spectrals/player';
import styles from '@spectrals/playground-shared/player.module.css';
import { formatClock } from '@spectrals/playground-shared/workspace';

/** Render playback controls with an optional selection range. */
export function PlayerControls({
  embedded,
  selection,
}: {
  embedded?: boolean;
  selection?: PlaybackRange;
}) {
  const error = usePlayerSelector((snapshot) => snapshot.error);

  return (
    <section
      className={`player-panel ${styles.panel}${embedded ? ` embedded-player ${styles.embedded}` : ''}`}
      aria-label="Audio player"
    >
      <div className={`player-transport ${styles.transport}`}>
        <div className={`transport-buttons ${styles.buttons}`}>
          <PlayPauseButton
            className="primary transport-play"
            data-spectral-icon-only=""
            range={selection}
            title={selection ? 'Play or pause selected region' : 'Play or pause'}
          >
            <span
              className="icon icon-playback"
              data-spectral-part="icon"
              aria-hidden="true"
            />
          </PlayPauseButton>
          <StopButton className="transport-stop" data-spectral-icon-only="" title="Stop">
            <span
              className="icon icon-stop"
              data-spectral-part="icon"
              aria-hidden="true"
            />
          </StopButton>
        </div>
        <div className={`player-position ${styles.position}`}>
          <CurrentTime
            className={`player-time current-time ${styles.time} ${styles.currentTime}`}
            data-testid="player-time"
            format={formatClock}
          />
          <SeekSlider />
          <Duration
            className={`player-time duration-time ${styles.time} ${styles.duration}`}
            format={formatClock}
          />
        </div>
      </div>
      <div className={`player-settings ${styles.settings}`}>
        <div className={`volume-control ${styles.volume}`}>
          <MuteButton className="volume-button" data-spectral-icon-only="">
            <span
              className="icon icon-volume"
              data-spectral-part="icon"
              aria-hidden="true"
            />
          </MuteButton>
          <VolumeSlider showValue />
        </div>
        <label className="control-row">
          Speed <PlaybackRateSelect />
        </label>
        <label className="checkbox-row">
          <LoopToggle /> Loop
        </label>
        <PlayerStatus
          className={`player-status ${styles.status}`}
          data-testid="player-status"
        />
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
