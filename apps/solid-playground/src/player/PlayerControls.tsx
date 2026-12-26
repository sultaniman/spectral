/** Compose Solid transport controls against the shared player context. */
import { Show } from 'solid-js';
import type { PlaybackRange } from '@spectrals/player';
import { Player, createPlayerSelector } from '@spectrals/solid';
import { formatClock } from '@spectrals/playground-shared/workspace';
import styles from '@spectrals/playground-shared/player.module.css';

/** Render playback controls with optional embedded styling and selection range. */
export function PlayerControls(props: { embedded?: boolean; selection?: PlaybackRange }) {
  const error = createPlayerSelector((snapshot) => snapshot.error);
  const errorMessage = () => {
    const value = error();
    if (value === undefined) return undefined;

    return value instanceof Error
      ? value.message
      : value && typeof value === 'object' && 'message' in value
        ? String(value.message)
        : String(value);
  };

  return (
    <section
      class={`player-panel ${styles.panel}${props.embedded ? ` embedded-player ${styles.embedded}` : ''}`}
      aria-label="Audio player"
    >
      <div class={`player-transport ${styles.transport}`}>
        <div class={`transport-buttons ${styles.buttons}`}>
          <Player.PlayPauseButton
            class="primary transport-play"
            data-spectral-icon-only=""
            range={props.selection}
            title={props.selection ? 'Play or pause selected region' : 'Play or pause'}
          >
            <span
              class="icon icon-playback"
              data-spectral-part="icon"
              aria-hidden="true"
            />
          </Player.PlayPauseButton>
          <Player.StopButton
            class="transport-stop"
            data-spectral-icon-only=""
            title="Stop"
          >
            <span class="icon icon-stop" data-spectral-part="icon" aria-hidden="true" />
          </Player.StopButton>
        </div>
        <div class={`player-position ${styles.position}`}>
          <Player.CurrentTime
            class={`player-time current-time ${styles.time} ${styles.currentTime}`}
            data-testid="player-time"
            format={formatClock}
          />
          <Player.SeekSlider />
          <Player.Duration
            class={`player-time duration-time ${styles.time} ${styles.duration}`}
            format={formatClock}
          />
        </div>
      </div>
      <div class={`player-settings ${styles.settings}`}>
        <div class={`volume-control ${styles.volume}`}>
          <Player.MuteButton class="volume-button" data-spectral-icon-only="">
            <span class="icon icon-volume" data-spectral-part="icon" aria-hidden="true" />
          </Player.MuteButton>
          <Player.VolumeSlider showValue />
        </div>
        <label class="control-row">
          Speed <Player.PlaybackRateSelect />
        </label>
        <label class="checkbox-row">
          <Player.LoopToggle /> Loop
        </label>
        <Player.Status
          class={`player-status ${styles.status}`}
          data-testid="player-status"
        />
      </div>
      <Show when={errorMessage()}>
        {(message) => (
          <p class="error" role="alert">
            {message()}
          </p>
        )}
      </Show>
    </section>
  );
}
