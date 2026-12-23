import type { PlaybackRange, SpectralPlayer } from '@spectral/player';
import { For, splitProps, type Accessor, type JSX } from 'solid-js';
import { createPlayerSelector, usePlayer } from './player.js';
import { SliderParts } from './range-slider.js';

type PlayerProp = { player?: SpectralPlayer };
type ButtonProps = PlayerProp & JSX.ButtonHTMLAttributes<HTMLButtonElement>;
type OutputProps = PlayerProp & JSX.OutputHTMLAttributes<HTMLOutputElement>;
export type PlayerButtonProps = ButtonProps;
export type PlayPauseButtonProps = ButtonProps & { range?: PlaybackRange };
export type PlayerTimeProps = OutputProps & { format?: (seconds: number | undefined) => string };
export type PlayerSliderProps = PlayerProp &
  Omit<JSX.HTMLAttributes<HTMLDivElement>, 'children'> & { disabled?: boolean };
export type VolumeSliderProps = PlayerSliderProps & { showValue?: boolean };
export type PlaybackRateSelectProps = PlayerProp &
  Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'defaultValue'> & {
    rates?: readonly number[];
  };
export type LoopToggleProps = PlayerProp &
  Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'defaultChecked'>;
export type PlayerStatusProps = PlayerProp & JSX.HTMLAttributes<HTMLSpanElement>;

function playerAccessor(props: PlayerProp): Accessor<SpectralPlayer> {
  return usePlayer(() => props.player);
}

function callHandler<T extends HTMLElement, E extends Event>(
  handler: JSX.EventHandlerUnion<T, E> | undefined,
  event: E & { currentTarget: T; target: Element },
): void {
  if (typeof handler === 'function') handler(event);
  else if (handler) handler[0](handler[1], event);
}

function formatTime(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return '--:--';
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function formatSeekTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const minutes = Math.floor(centiseconds / 6000);
  const remainder = centiseconds % 6000;
  return `${minutes}:${String(Math.floor(remainder / 100)).padStart(2, '0')}.${String(remainder % 100).padStart(2, '0')}`;
}

export function PlayPauseButton(props: PlayPauseButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
    'range',
  ]);
  const player = playerAccessor(props);
  const playing = createPlayerSelector((s) => s.playing, Object.is, player);
  const unavailable = createPlayerSelector((s) => s.source === undefined || s.disposed, Object.is, player);
  const duration = createPlayerSelector((s) => s.durationSeconds, Object.is, player);
  const rangeUnavailable = () => {
    const range = local.range;
    const end = duration();
    return range !== undefined && (end === undefined || range.min >= end);
  };
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      disabled={local.disabled || unavailable() || (!playing() && rangeUnavailable())}
      aria-labelledby={local['aria-labelledby']}
      aria-label={
        local['aria-label'] ??
        (local['aria-labelledby'] ? undefined : playing() ? 'Pause' : local.range ? 'Play selected region' : 'Play')
      }
      data-spectral-component="play-pause-button"
      data-spectral-part="root"
      data-spectral-state={playing() ? 'playing' : 'paused'}
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (event.defaultPrevented) return;
        if (playing()) {
          player().pause();
          return;
        }

        const instance = player();
        const selected = local.range;
        const state = instance.getSnapshot();
        const active = state.playbackRange;
        const resume =
          selected &&
          active?.min === selected.min &&
          active.max === Math.min(selected.max, state.durationSeconds ?? selected.max) &&
          state.timeSeconds >= active.min &&
          state.timeSeconds < active.max;
        const start = selected && !resume ? instance.playRange(selected) : instance.play();
        void start.catch(() => {});
      }}
    >
      {local.children ?? (playing() ? 'Pause' : local.range ? 'Play selection' : 'Play')}
    </button>
  );
}

export function StopButton(props: ButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
  ]);
  const player = playerAccessor(props);
  const unavailable = createPlayerSelector((s) => s.source === undefined || s.disposed, Object.is, player);
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      disabled={local.disabled || unavailable()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={local['aria-label'] ?? (local['aria-labelledby'] ? undefined : 'Stop')}
      data-spectral-component="stop-button"
      data-spectral-part="root"
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (!event.defaultPrevented) player().stop();
      }}
    >
      {local.children ?? 'Stop'}
    </button>
  );
}

export function MuteButton(props: ButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
  ]);
  const player = playerAccessor(props);
  const muted = createPlayerSelector((s) => s.muted, Object.is, player);
  const volumeLevel = createPlayerSelector(
    (s) => (s.volume === 0 ? 'zero' : s.volume < 0.5 ? 'low' : 'high'),
    Object.is,
    player,
  );
  const disposed = createPlayerSelector((s) => s.disposed, Object.is, player);
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      disabled={local.disabled || disposed()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={local['aria-label'] ?? (local['aria-labelledby'] ? undefined : muted() ? 'Unmute' : 'Mute')}
      data-spectral-state={muted() ? 'muted' : 'unmuted'}
      data-spectral-volume-level={volumeLevel()}
      data-spectral-component="mute-button"
      data-spectral-part="root"
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (!event.defaultPrevented) player().setMuted(!muted());
      }}
    >
      {local.children ?? (muted() ? 'Unmute' : 'Mute')}
    </button>
  );
}

function TimeOutput(props: PlayerTimeProps & { kind: 'current-time' | 'duration' }): JSX.Element {
  const [local, rest] = splitProps(props, ['player', 'format', 'kind', 'children', 'aria-live']);
  const player = playerAccessor(props);
  const seconds = createPlayerSelector(
    (s) => (local.kind === 'current-time' ? s.timeSeconds : s.durationSeconds),
    Object.is,
    player,
  );
  return (
    <output
      {...rest}
      aria-live={local['aria-live'] ?? 'off'}
      data-spectral-component={local.kind}
      data-spectral-part="root"
    >
      {local.children ?? (local.format ?? formatTime)(seconds())}
    </output>
  );
}

export function CurrentTime(props: PlayerTimeProps): JSX.Element {
  return <TimeOutput {...props} kind="current-time" />;
}

export function Duration(props: PlayerTimeProps): JSX.Element {
  return <TimeOutput {...props} kind="duration" />;
}

function PlayerSlider(props: VolumeSliderProps & { kind: 'seek-slider' | 'volume-slider' }): JSX.Element {
  const [local, rest] = splitProps(props, ['player', 'kind', 'disabled', 'showValue', 'aria-label', 'aria-labelledby']);
  const player = playerAccessor(props);
  const value = createPlayerSelector(
    (s) => (local.kind === 'seek-slider' ? s.timeSeconds : s.volume),
    Object.is,
    player,
  );
  const duration = createPlayerSelector((s) => s.durationSeconds, Object.is, player);
  const muted = createPlayerSelector((s) => local.kind === 'volume-slider' && s.muted, Object.is, player);
  const unavailable = createPlayerSelector(
    (s) => s.disposed || (local.kind === 'seek-slider' && s.source === undefined),
    Object.is,
    player,
  );
  const hasDuration = () => duration() !== undefined && Number.isFinite(duration()) && duration()! > 0;
  const max = () => (local.kind === 'seek-slider' && hasDuration() ? duration()! : 1);
  const disabled = () => !!local.disabled || unavailable() || (local.kind === 'seek-slider' && !hasDuration());
  const volumeText = () => `${Math.round(value() * 100)}%`;
  return (
    <SliderParts
      {...rest}
      component={local.kind}
      value={Math.max(0, Math.min(max(), value()))}
      min={0}
      max={max()}
      step={0.01}
      largeStep={local.kind === 'seek-slider' ? Math.max(0.01, max() / 10) : 0.1}
      disabled={disabled()}
      {...(local.kind === 'volume-slider' && { 'data-spectral-state': muted() ? 'muted' : 'unmuted' })}
      onValueChange={(next) => {
        const instance = player();
        if (local.kind === 'seek-slider') instance.seek(next);
        else {
          instance.setVolume(next);
          if (next > 0 && instance.getSnapshot().muted) instance.setMuted(false);
        }
      }}
      aria-labelledby={local['aria-labelledby']}
      aria-label={
        local['aria-label'] ??
        (local['aria-labelledby'] ? undefined : local.kind === 'seek-slider' ? 'Playback position' : 'Volume')
      }
      valueText={local.kind === 'seek-slider' ? formatSeekTime(value()) : `${volumeText()}${muted() ? ', muted' : ''}`}
      valueLabel={local.kind === 'volume-slider' && local.showValue ? volumeText() : undefined}
    />
  );
}

export function SeekSlider(props: PlayerSliderProps): JSX.Element {
  return <PlayerSlider {...props} kind="seek-slider" />;
}

export function VolumeSlider(props: VolumeSliderProps): JSX.Element {
  return <PlayerSlider {...props} kind="volume-slider" />;
}

const defaultRates = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export function PlaybackRateSelect(props: PlaybackRateSelectProps): JSX.Element {
  const [local, rest] = splitProps(props, [
    'player',
    'rates',
    'children',
    'disabled',
    'onChange',
    'aria-label',
    'aria-labelledby',
  ]);
  const player = playerAccessor(props);
  const rate = createPlayerSelector((s) => s.playbackRate, Object.is, player);
  const disposed = createPlayerSelector((s) => s.disposed, Object.is, player);
  return (
    <select
      {...rest}
      value={String(rate())}
      disabled={local.disabled || disposed()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={local['aria-label'] ?? (local['aria-labelledby'] ? undefined : 'Speed')}
      data-spectral-component="playback-rate-select"
      data-spectral-part="root"
      onChange={(event) => {
        if (typeof local.onChange === 'function') local.onChange(event);
        else if (local.onChange) local.onChange[0](local.onChange[1], event);
        if (event.defaultPrevented) event.currentTarget.value = String(rate());
        else player().setPlaybackRate(Number(event.currentTarget.value));
      }}
    >
      {local.children ?? (
        <For
          each={
            (local.rates ?? defaultRates).includes(rate())
              ? (local.rates ?? defaultRates)
              : [...(local.rates ?? defaultRates), rate()]
          }
        >
          {(option) => (
            <option value={option} selected={option === rate()}>
              {option}×
            </option>
          )}
        </For>
      )}
    </select>
  );
}

export function LoopToggle(props: LoopToggleProps): JSX.Element {
  const [local, rest] = splitProps(props, ['player', 'disabled', 'onChange', 'aria-label', 'aria-labelledby']);
  const player = playerAccessor(props);
  const loop = createPlayerSelector((s) => s.loop, Object.is, player);
  const disposed = createPlayerSelector((s) => s.disposed, Object.is, player);
  return (
    <input
      {...rest}
      type="checkbox"
      checked={loop()}
      disabled={local.disabled || disposed()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={local['aria-label'] ?? (local['aria-labelledby'] ? undefined : 'Loop')}
      data-spectral-component="loop-toggle"
      data-spectral-part="root"
      onChange={(event) => {
        if (typeof local.onChange === 'function') local.onChange(event);
        else if (local.onChange) local.onChange[0](local.onChange[1], event);
        if (event.defaultPrevented) event.currentTarget.checked = loop();
        else player().setLoop(event.currentTarget.checked);
      }}
    />
  );
}

export function PlayerStatus(props: PlayerStatusProps): JSX.Element {
  const [local, rest] = splitProps(props, ['player', 'children', 'role']);
  const player = playerAccessor(props);
  const status = createPlayerSelector((s) => s.status, Object.is, player);
  return (
    <span
      {...rest}
      role={local.role ?? 'status'}
      data-spectral-component="player-status"
      data-spectral-part="root"
      data-spectral-state={status()}
    >
      {local.children ?? status()}
    </span>
  );
}
