import { Show } from 'solid-js';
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
} from '@spectral/solid';
import { formatClock } from '@spectral/playground-shared/workspace';

export function PlayerControls(props: { embedded?: boolean }) {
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
    <section class={`player-panel${props.embedded ? ' embedded-player' : ''}`} aria-label="Audio player">
      <div class="player-transport">
        <div class="transport-buttons">
          <PlayPauseButton class="primary transport-play" data-spectral-size="md">
            <span class="icon icon-playback" aria-hidden="true" />
          </PlayPauseButton>
          <StopButton class="transport-stop" title="Stop">
            <span class="icon icon-stop" aria-hidden="true" />
          </StopButton>
        </div>
        <div class="player-position">
          <CurrentTime class="player-time current-time" data-testid="player-time" format={formatClock} />
          <SeekSlider />
          <Duration class="player-time duration-time" format={formatClock} />
        </div>
      </div>
      <div class="player-settings">
        <div class="volume-control">
          <MuteButton class="volume-button">
            <span class="icon icon-volume" aria-hidden="true" />
          </MuteButton>
          <VolumeSlider />
        </div>
        <label class="control-row">
          Speed <PlaybackRateSelect />
        </label>
        <label class="checkbox-row">
          <LoopToggle /> Loop
        </label>
        <PlayerStatus class="player-status" data-testid="player-status" />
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
