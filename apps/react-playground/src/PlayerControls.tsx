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
} from '@spectral/react';
import { formatClock } from '@spectral/playground-shared/workspace';

export function PlayerControls() {
  const error = usePlayerSelector((snapshot) => snapshot.error);

  return (
    <section className="player-panel" aria-label="Audio player">
      <div className="player-transport">
        <div className="transport-buttons">
          <PlayPauseButton className="primary transport-play">
            <span className="icon icon-playback" aria-hidden="true" />
          </PlayPauseButton>
          <StopButton className="transport-stop" title="Stop">
            <span className="icon icon-stop" aria-hidden="true" />
          </StopButton>
        </div>
        <div className="player-position">
          <CurrentTime className="player-time current-time" data-testid="player-time" format={formatClock} />
          <SeekSlider />
          <Duration className="player-time duration-time" format={formatClock} />
        </div>
      </div>
      <div className="player-settings">
        <div className="volume-control">
          <MuteButton className="volume-button">
            <span className="icon icon-volume" aria-hidden="true" />
          </MuteButton>
          <VolumeSlider />
        </div>
        <label className="control-row">
          Speed <PlaybackRateSelect />
        </label>
        <label className="checkbox-row">
          <LoopToggle /> Loop
        </label>
        <PlayerStatus className="player-status" data-testid="player-status" />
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
