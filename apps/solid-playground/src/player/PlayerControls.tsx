/** Compose Solid transport controls against the shared player context. */
import { Show } from 'solid-js';
import type { PlaybackRange } from '@spectrals/player';
import {
  createPlayerSelector,
  CurrentTime,
  Duration,
  LoopToggle,
  MuteButton,
  PlaybackRateSelect,
  PlayerStatus,
  PlayPauseButton,
  SeekSlider,
  StopButton,
  VolumeSlider,
} from '@spectrals/solid';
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
          <PlayPauseButton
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
          </PlayPauseButton>
          <StopButton class="transport-stop" data-spectral-icon-only="" title="Stop">
            <span class="icon icon-stop" data-spectral-part="icon" aria-hidden="true" />
          </StopButton>
        </div>
        <div class={`player-position ${styles.position}`}>
          <CurrentTime
            class={`player-time current-time ${styles.time} ${styles.currentTime}`}
            data-testid="player-time"
            format={formatClock}
          />
          <SeekSlider />
          <Duration
            class={`player-time duration-time ${styles.time} ${styles.duration}`}
            format={formatClock}
          />
        </div>
      </div>
      <div class={`player-settings ${styles.settings}`}>
        <div class={`volume-control ${styles.volume}`}>
          <MuteButton class="volume-button" data-spectral-icon-only="">
            <span class="icon icon-volume" data-spectral-part="icon" aria-hidden="true" />
          </MuteButton>
          <VolumeSlider showValue />
        </div>
        <label class="control-row">
          Speed <PlaybackRateSelect />
        </label>
        <label class="checkbox-row">
          <LoopToggle /> Loop
        </label>
        <PlayerStatus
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
