/** Composable transport controls backed by player snapshots and actions. */
import { Slider } from '@ark-ui/react/slider';
import {
  clampPlayerSliderValue,
  defaultPlaybackRates,
  formatPlayerSeekTime,
  formatPlayerTime,
  getMuteLabel,
  getPlayPauseAction,
  getPlayPauseLabel,
  getPlaybackRateOptions,
  getPlayerControlLabel,
  getPlayerMuteState,
  getPlayerVolumeLevel,
  getSeekSliderBounds,
  getVolumeControlText,
  isPlaybackRangeUnavailable,
  playerControlLabels,
  shouldUnmuteForVolume,
  volumeSliderBounds,
} from '@spectral/player';
import type { PlaybackRange, SpectralPlayer } from '@spectral/player';
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { usePlayer, usePlayerSelector } from './player.js';

type PlayerProp = { player?: SpectralPlayer };
type ButtonProps = PlayerProp & ComponentPropsWithoutRef<'button'>;
/** Native button attributes and an optional borrowed player. */
export type PlayerButtonProps = ButtonProps;
/** Play button attributes with an optional playback range. */
export type PlayPauseButtonProps = ButtonProps & { range?: PlaybackRange };
/** Player slider attributes and an optional borrowed player. */
export type PlayerSliderProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'div'>, 'defaultValue' | 'children'> & {
    disabled?: boolean;
  };
/** Volume slider attributes with an optional visible value. */
export type VolumeSliderProps = PlayerSliderProps & { showValue?: boolean };
/** Time output attributes and an optional seconds formatter. */
export type PlayerTimeProps = PlayerProp &
  ComponentPropsWithoutRef<'output'> & {
    format?: (seconds: number | undefined) => string;
  };
/** Playback-rate select attributes and optional rate choices. */
export type PlaybackRateSelectProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'select'>, 'value' | 'defaultValue'> & {
    rates?: readonly number[];
  };
/** Loop checkbox attributes and an optional borrowed player. */
export type LoopToggleProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'checked' | 'defaultChecked'>;
/** Player status output attributes and an optional borrowed player. */
export type PlayerStatusProps = PlayerProp & ComponentPropsWithoutRef<'span'>;

/** Toggle playback, optionally restricted to a range. */
export const PlayPauseButton = forwardRef<HTMLButtonElement, PlayPauseButtonProps>(
  function PlayPauseButton(
    { player: supplied, children, disabled, onClick, type = 'button', range, ...props },
    ref,
  ) {
    const player = usePlayer(supplied);
    const playing = usePlayerSelector((s) => s.playing, Object.is, player);
    const unavailable = usePlayerSelector(
      (s) => s.disposed || s.source === undefined,
      Object.is,
      player,
    );
    const sourceFailed = usePlayerSelector(
      (s) => s.sourceError !== undefined,
      Object.is,
      player,
    );
    const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
    const rangeUnavailable = isPlaybackRangeUnavailable(range, duration);
    const label = getPlayPauseLabel(playing, range);

    return (
      <button
        {...props}
        ref={ref}
        type={type}
        disabled={
          disabled || unavailable || sourceFailed || (!playing && rangeUnavailable)
        }
        aria-label={getPlayerControlLabel(
          props['aria-label'],
          props['aria-labelledby'],
          label,
        )}
        data-spectral-component="play-pause-button"
        data-spectral-part="root"
        data-spectral-state={playing ? 'playing' : 'paused'}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          const action = getPlayPauseAction(player.getSnapshot(), range);
          if (action === 'pause') {
            player.pause();
            return;
          }

          const start =
            action === 'play-range' && range ? player.playRange(range) : player.play();
          void start.catch(() => {});
        }}
      >
        {children ?? (playing ? 'Pause' : range ? 'Play selection' : 'Play')}
      </button>
    );
  },
);

/** Stop playback and reset its position. */
export const StopButton = forwardRef<HTMLButtonElement, ButtonProps>(function StopButton(
  { player: supplied, children, disabled, onClick, type = 'button', ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const unavailable = usePlayerSelector(
    (s) => s.disposed || s.source === undefined,
    Object.is,
    player,
  );

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || unavailable}
      aria-label={getPlayerControlLabel(
        props['aria-label'],
        props['aria-labelledby'],
        playerControlLabels.stop,
      )}
      data-spectral-component="stop-button"
      data-spectral-part="root"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) player.stop();
      }}
    >
      {children ?? playerControlLabels.stop}
    </button>
  );
});

/** Toggle the player mute state. */
export const MuteButton = forwardRef<HTMLButtonElement, ButtonProps>(function MuteButton(
  { player: supplied, children, disabled, onClick, type = 'button', ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const muted = usePlayerSelector((s) => s.muted, Object.is, player);
  const volumeLevel = usePlayerSelector(
    (s) => getPlayerVolumeLevel(s.volume),
    Object.is,
    player,
  );
  const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
  const label = getMuteLabel(muted);

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || disposed}
      aria-label={getPlayerControlLabel(
        props['aria-label'],
        props['aria-labelledby'],
        label,
      )}
      data-spectral-component="mute-button"
      data-spectral-part="root"
      data-spectral-state={getPlayerMuteState(muted)}
      data-spectral-volume-level={volumeLevel}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) player.setMuted(!muted);
      }}
    >
      {children ?? label}
    </button>
  );
});

interface SliderPartsProps extends PlayerSliderProps {
  component: 'seek-slider' | 'volume-slider';
  value: number;
  max: number;
  step: number;
  largeStep: number;
  label: string;
  valueText: string;
  valueLabel?: string;
  onValue: (value: number) => void;
  rootRef: React.Ref<HTMLDivElement>;
}

/** Render the shared accessible slider anatomy for range and player controls. */
function SliderParts({
  component,
  value,
  max,
  step,
  largeStep,
  label,
  valueText,
  valueLabel,
  onValue,
  rootRef,
  disabled,
  'aria-label': suppliedLabel,
  'aria-labelledby': ariaLabelledBy,
  ...props
}: SliderPartsProps) {
  const ariaLabel = getPlayerControlLabel(suppliedLabel, ariaLabelledBy, label);

  return (
    <Slider.Root
      {...props}
      ref={rootRef}
      disabled={disabled}
      min={0}
      max={max}
      step={step}
      largeStep={largeStep}
      value={[value]}
      onValueChange={({ value: next }) => {
        if (next[0] !== undefined) onValue(next[0]);
      }}
      data-spectral-component={component}
      data-spectral-part="root"
    >
      <Slider.Control data-spectral-component={component} data-spectral-part="control">
        <Slider.Track data-spectral-component={component} data-spectral-part="track">
          <Slider.Range data-spectral-component={component} data-spectral-part="range" />
        </Slider.Track>
        <Slider.Thumb
          index={0}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-valuetext={valueText}
          data-spectral-component={component}
          data-spectral-part="thumb"
        >
          <Slider.HiddenInput
            data-spectral-component={component}
            data-spectral-part="input"
          />
        </Slider.Thumb>
      </Slider.Control>
      {valueLabel !== undefined && (
        <span
          data-spectral-component={component}
          data-spectral-part="value"
          aria-hidden="true"
        >
          {valueLabel}
        </span>
      )}
    </Slider.Root>
  );
}

/** Seek within the available duration. */
export const SeekSlider = forwardRef<HTMLDivElement, PlayerSliderProps>(
  function SeekSlider({ player: supplied, disabled, ...props }, ref) {
    const player = usePlayer(supplied);
    const time = usePlayerSelector((s) => s.timeSeconds, Object.is, player);
    const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
    const unavailable = usePlayerSelector(
      (s) => s.disposed || s.source === undefined,
      Object.is,
      player,
    );
    const bounds = getSeekSliderBounds(duration);

    return (
      <SliderParts
        {...props}
        rootRef={ref}
        component="seek-slider"
        value={clampPlayerSliderValue(time, bounds.max)}
        max={bounds.max}
        step={bounds.step}
        largeStep={bounds.largeStep}
        disabled={disabled || unavailable || !bounds.available}
        label={playerControlLabels.seek}
        valueText={formatPlayerSeekTime(time)}
        onValue={player.seek}
      />
    );
  },
);

/** Adjust the player volume and unmute when appropriate. */
export const VolumeSlider = forwardRef<HTMLDivElement, VolumeSliderProps>(
  function VolumeSlider({ player: supplied, disabled, showValue, ...props }, ref) {
    const player = usePlayer(supplied);
    const volume = usePlayerSelector((s) => s.volume, Object.is, player);
    const muted = usePlayerSelector((s) => s.muted, Object.is, player);
    const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
    const volumeText = getVolumeControlText(volume, muted);

    return (
      <SliderParts
        {...props}
        rootRef={ref}
        component="volume-slider"
        value={volume}
        max={volumeSliderBounds.max}
        step={volumeSliderBounds.step}
        largeStep={volumeSliderBounds.largeStep}
        disabled={disabled || disposed}
        label={playerControlLabels.volume}
        data-spectral-state={getPlayerMuteState(muted)}
        valueText={volumeText.accessible}
        valueLabel={showValue ? volumeText.value : undefined}
        onValue={(next) => {
          player.setVolume(next);
          if (shouldUnmuteForVolume(next, player.getSnapshot().muted))
            player.setMuted(false);
        }}
      />
    );
  },
);

/** Display the current playback time. */
export const CurrentTime = forwardRef<HTMLOutputElement, PlayerTimeProps>(
  function CurrentTime({ player, format = formatPlayerTime, children, ...props }, ref) {
    const time = usePlayerSelector((s) => s.timeSeconds, Object.is, player);
    return (
      <output
        aria-live="off"
        {...props}
        ref={ref}
        data-spectral-component="current-time"
        data-spectral-part="root"
      >
        {children ?? format(time)}
      </output>
    );
  },
);

/** Display the source duration. */
export const Duration = forwardRef<HTMLOutputElement, PlayerTimeProps>(function Duration(
  { player, format = formatPlayerTime, children, ...props },
  ref,
) {
  const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
  return (
    <output
      aria-live="off"
      {...props}
      ref={ref}
      data-spectral-component="duration"
      data-spectral-part="root"
    >
      {children ?? format(duration)}
    </output>
  );
});

/** Select the playback rate. */
export const PlaybackRateSelect = forwardRef<HTMLSelectElement, PlaybackRateSelectProps>(
  function PlaybackRateSelect(
    {
      player: supplied,
      rates = defaultPlaybackRates,
      children,
      disabled,
      onChange,
      ...props
    },
    ref,
  ) {
    const player = usePlayer(supplied);
    const rate = usePlayerSelector((s) => s.playbackRate, Object.is, player);
    const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
    const options = getPlaybackRateOptions(rates, rate);

    return (
      <select
        {...props}
        ref={ref}
        disabled={disabled || disposed}
        value={rate}
        aria-label={getPlayerControlLabel(
          props['aria-label'],
          props['aria-labelledby'],
          playerControlLabels.rate,
        )}
        data-spectral-component="playback-rate-select"
        data-spectral-part="root"
        onChange={(event) => {
          onChange?.(event);
          if (!event.defaultPrevented)
            player.setPlaybackRate(Number(event.currentTarget.value));
        }}
      >
        {children ??
          options.map((option) => (
            <option key={option} value={option}>
              {option}×
            </option>
          ))}
      </select>
    );
  },
);

/** Toggle looping for playback. */
export const LoopToggle = forwardRef<HTMLInputElement, LoopToggleProps>(
  function LoopToggle({ player: supplied, disabled, onChange, ...props }, ref) {
    const player = usePlayer(supplied);
    const loop = usePlayerSelector((s) => s.loop, Object.is, player);
    const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);

    return (
      <input
        {...props}
        ref={ref}
        type="checkbox"
        checked={loop}
        disabled={disabled || disposed}
        aria-label={getPlayerControlLabel(
          props['aria-label'],
          props['aria-labelledby'],
          playerControlLabels.loop,
        )}
        data-spectral-component="loop-toggle"
        data-spectral-part="root"
        onChange={(event) => {
          onChange?.(event);
          if (!event.defaultPrevented) player.setLoop(event.currentTarget.checked);
        }}
      />
    );
  },
);

/** Display the current player status. */
export const PlayerStatus = forwardRef<HTMLSpanElement, PlayerStatusProps>(
  function PlayerStatus({ player, children, role = 'status', ...props }, ref) {
    const status = usePlayerSelector((s) => s.status, Object.is, player);
    return (
      <span
        {...props}
        ref={ref}
        role={role}
        data-spectral-component="player-status"
        data-spectral-part="root"
        data-spectral-state={status}
      >
        {children ?? (status as ReactNode)}
      </span>
    );
  },
);
