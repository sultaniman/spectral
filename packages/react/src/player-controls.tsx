import { Slider } from '@ark-ui/react/slider';
import type { PlaybackRange, SpectralPlayer } from '@spectral/player';
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { usePlayer, usePlayerSelector } from './player.js';

type PlayerProp = { player?: SpectralPlayer };
type ButtonProps = PlayerProp & ComponentPropsWithoutRef<'button'>;
export type PlayerButtonProps = ButtonProps;
export type PlayPauseButtonProps = ButtonProps & { range?: PlaybackRange };
export type PlayerSliderProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'div'>, 'defaultValue' | 'children'> & { disabled?: boolean };
export type VolumeSliderProps = PlayerSliderProps & { showValue?: boolean };
export type PlayerTimeProps = PlayerProp &
  ComponentPropsWithoutRef<'output'> & {
    format?: (seconds: number | undefined) => string;
  };
export type PlaybackRateSelectProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'select'>, 'value' | 'defaultValue'> & {
    rates?: readonly number[];
  };
export type LoopToggleProps = PlayerProp &
  Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'checked' | 'defaultChecked'>;
export type PlayerStatusProps = PlayerProp & ComponentPropsWithoutRef<'span'>;

function formatTime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '--:--';
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function formatSeekTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(centiseconds / 6000);
  const remaining = centiseconds % 6000;
  return `${minutes}:${String(Math.floor(remaining / 100)).padStart(2, '0')}.${String(remaining % 100).padStart(2, '0')}`;
}

export const PlayPauseButton = forwardRef<HTMLButtonElement, PlayPauseButtonProps>(function PlayPauseButton(
  { player: supplied, children, disabled, onClick, type = 'button', range, ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const playing = usePlayerSelector((s) => s.playing, Object.is, player);
  const unavailable = usePlayerSelector((s) => s.disposed || s.source === undefined, Object.is, player);
  const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
  const rangeUnavailable = range !== undefined && (duration === undefined || range.min >= duration);
  const label = playing ? 'Pause' : range ? 'Play selected region' : 'Play';

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || unavailable || (!playing && rangeUnavailable)}
      aria-label={props['aria-label'] ?? (props['aria-labelledby'] ? undefined : label)}
      data-spectral-component="play-pause-button"
      data-spectral-part="root"
      data-spectral-state={playing ? 'playing' : 'paused'}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (playing) {
          player.pause();
          return;
        }

        const state = player.getSnapshot();
        const active = state.playbackRange;
        const resume =
          range &&
          active?.min === range.min &&
          active.max === Math.min(range.max, state.durationSeconds ?? range.max) &&
          state.timeSeconds >= active.min &&
          state.timeSeconds < active.max;
        const start = range && !resume ? player.playRange(range) : player.play();
        void start.catch(() => {});
      }}
    >
      {children ?? (playing ? 'Pause' : range ? 'Play selection' : 'Play')}
    </button>
  );
});

export const StopButton = forwardRef<HTMLButtonElement, ButtonProps>(function StopButton(
  { player: supplied, children, disabled, onClick, type = 'button', ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const unavailable = usePlayerSelector((s) => s.disposed || s.source === undefined, Object.is, player);

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || unavailable}
      aria-label={props['aria-label'] ?? (props['aria-labelledby'] ? undefined : 'Stop')}
      data-spectral-component="stop-button"
      data-spectral-part="root"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) player.stop();
      }}
    >
      {children ?? 'Stop'}
    </button>
  );
});

export const MuteButton = forwardRef<HTMLButtonElement, ButtonProps>(function MuteButton(
  { player: supplied, children, disabled, onClick, type = 'button', ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const muted = usePlayerSelector((s) => s.muted, Object.is, player);
  const volumeLevel = usePlayerSelector(
    (s) => (s.volume === 0 ? 'zero' : s.volume < 0.5 ? 'low' : 'high'),
    Object.is,
    player,
  );
  const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
  const label = muted ? 'Unmute' : 'Mute';

  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || disposed}
      aria-label={props['aria-label'] ?? (props['aria-labelledby'] ? undefined : label)}
      data-spectral-component="mute-button"
      data-spectral-part="root"
      data-spectral-state={muted ? 'muted' : 'unmuted'}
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
  const ariaLabel = suppliedLabel ?? (ariaLabelledBy ? undefined : label);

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
          <Slider.HiddenInput data-spectral-component={component} data-spectral-part="input" />
        </Slider.Thumb>
      </Slider.Control>
      {valueLabel !== undefined && (
        <span data-spectral-component={component} data-spectral-part="value" aria-hidden="true">
          {valueLabel}
        </span>
      )}
    </Slider.Root>
  );
}

export const SeekSlider = forwardRef<HTMLDivElement, PlayerSliderProps>(function SeekSlider(
  { player: supplied, disabled, ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const time = usePlayerSelector((s) => s.timeSeconds, Object.is, player);
  const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
  const unavailable = usePlayerSelector((s) => s.disposed || s.source === undefined, Object.is, player);
  const max = duration !== undefined && Number.isFinite(duration) && duration > 0 ? duration : 1;

  return (
    <SliderParts
      {...props}
      rootRef={ref}
      component="seek-slider"
      value={Math.min(max, Math.max(0, time))}
      max={max}
      step={0.01}
      largeStep={Math.max(0.01, max * 0.1)}
      disabled={disabled || unavailable || duration === undefined || !Number.isFinite(duration) || duration <= 0}
      label="Playback position"
      valueText={formatSeekTime(time)}
      onValue={player.seek}
    />
  );
});

export const VolumeSlider = forwardRef<HTMLDivElement, VolumeSliderProps>(function VolumeSlider(
  { player: supplied, disabled, showValue, ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const volume = usePlayerSelector((s) => s.volume, Object.is, player);
  const muted = usePlayerSelector((s) => s.muted, Object.is, player);
  const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
  const volumeText = `${Math.round(volume * 100)}%`;

  return (
    <SliderParts
      {...props}
      rootRef={ref}
      component="volume-slider"
      value={volume}
      max={1}
      step={0.01}
      largeStep={0.1}
      disabled={disabled || disposed}
      label="Volume"
      data-spectral-state={muted ? 'muted' : 'unmuted'}
      valueText={`${volumeText}${muted ? ', muted' : ''}`}
      valueLabel={showValue ? volumeText : undefined}
      onValue={(next) => {
        player.setVolume(next);
        if (next > 0 && player.getSnapshot().muted) player.setMuted(false);
      }}
    />
  );
});

export const CurrentTime = forwardRef<HTMLOutputElement, PlayerTimeProps>(function CurrentTime(
  { player, format = formatTime, children, ...props },
  ref,
) {
  const time = usePlayerSelector((s) => s.timeSeconds, Object.is, player);
  return (
    <output aria-live="off" {...props} ref={ref} data-spectral-component="current-time" data-spectral-part="root">
      {children ?? format(time)}
    </output>
  );
});

export const Duration = forwardRef<HTMLOutputElement, PlayerTimeProps>(function Duration(
  { player, format = formatTime, children, ...props },
  ref,
) {
  const duration = usePlayerSelector((s) => s.durationSeconds, Object.is, player);
  return (
    <output aria-live="off" {...props} ref={ref} data-spectral-component="duration" data-spectral-part="root">
      {children ?? format(duration)}
    </output>
  );
});

const defaultRates = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const PlaybackRateSelect = forwardRef<HTMLSelectElement, PlaybackRateSelectProps>(function PlaybackRateSelect(
  { player: supplied, rates = defaultRates, children, disabled, onChange, ...props },
  ref,
) {
  const player = usePlayer(supplied);
  const rate = usePlayerSelector((s) => s.playbackRate, Object.is, player);
  const disposed = usePlayerSelector((s) => s.disposed, Object.is, player);
  const options = rates.includes(rate) ? rates : [...rates, rate];

  return (
    <select
      {...props}
      ref={ref}
      disabled={disabled || disposed}
      value={rate}
      aria-label={props['aria-label'] ?? (props['aria-labelledby'] ? undefined : 'Speed')}
      data-spectral-component="playback-rate-select"
      data-spectral-part="root"
      onChange={(event) => {
        onChange?.(event);
        if (!event.defaultPrevented) player.setPlaybackRate(Number(event.currentTarget.value));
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
});

export const LoopToggle = forwardRef<HTMLInputElement, LoopToggleProps>(function LoopToggle(
  { player: supplied, disabled, onChange, ...props },
  ref,
) {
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
      aria-label={props['aria-label'] ?? (props['aria-labelledby'] ? undefined : 'Loop')}
      data-spectral-component="loop-toggle"
      data-spectral-part="root"
      onChange={(event) => {
        onChange?.(event);
        if (!event.defaultPrevented) player.setLoop(event.currentTarget.checked);
      }}
    />
  );
});

export const PlayerStatus = forwardRef<HTMLSpanElement, PlayerStatusProps>(function PlayerStatus(
  { player, children, role = 'status', ...props },
  ref,
) {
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
});
