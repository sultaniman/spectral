/** Composable transport controls backed by player snapshots and actions. */
import type { JSX } from '@solidjs/web';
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
} from '@spectrals/player';
import type { PlaybackRange, SpectralPlayer } from '@spectrals/player';
import { For, omit, type Accessor } from 'solid-js';
import { createPlayerSelector, usePlayer } from './player.js';
import { SliderParts } from './range-slider.js';

type PlayerProp = { player?: SpectralPlayer };
type ButtonProps = PlayerProp & JSX.ButtonHTMLAttributes<HTMLButtonElement>;
type OutputProps = PlayerProp & JSX.OutputHTMLAttributes<HTMLOutputElement>;
/** Native button attributes and an optional borrowed player. */
export type PlayerButtonProps = ButtonProps;
/** Play button attributes with an optional playback range. */
export type PlayPauseButtonProps = ButtonProps & { range?: PlaybackRange };
/** Time output attributes and an optional seconds formatter. */
export type PlayerTimeProps = OutputProps & {
  format?: (seconds: number | undefined) => string;
};
/** Player slider attributes and an optional borrowed player. */
export type PlayerSliderProps = PlayerProp &
  Omit<JSX.HTMLAttributes<HTMLDivElement>, 'children'> & { disabled?: boolean };
/** Volume slider attributes with an optional visible value. */
export type VolumeSliderProps = PlayerSliderProps & { showValue?: boolean };
/** Playback-rate select attributes and optional rate choices. */
export type PlaybackRateSelectProps = PlayerProp &
  Omit<JSX.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'defaultValue'> & {
    rates?: readonly number[];
  };
/** Loop checkbox attributes and an optional borrowed player. */
export type LoopToggleProps = PlayerProp &
  Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'defaultChecked'>;
/** Player status output attributes and an optional borrowed player. */
export type PlayerStatusProps = PlayerProp & JSX.HTMLAttributes<HTMLSpanElement>;

/** Resolve a player reactively from component props or context. */
function playerAccessor(props: PlayerProp): Accessor<SpectralPlayer> {
  return usePlayer(() => props.player);
}

/** Invoke either Solid event-handler representation before the default action. */
function callHandler<T extends HTMLElement, E extends Event>(
  handler: JSX.EventHandlerUnion<T, E> | undefined,
  event: E & { currentTarget: T; target: Element },
): void {
  if (typeof handler === 'function') handler(event);
  else if (handler) handler[0](handler[1], event);
}

function playerControlLabel(
  label: JSX.HTMLAttributes<HTMLElement>['aria-label'],
  labelledBy: JSX.HTMLAttributes<HTMLElement>['aria-labelledby'],
  fallback: string,
) {
  if (label === false || label === null) return label;
  return getPlayerControlLabel(
    label,
    typeof labelledBy === 'string' ? labelledBy : undefined,
    fallback,
  );
}

/** Toggle playback, optionally restricted to a range. */
export function PlayPauseButton(props: PlayPauseButtonProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
    'range',
  );
  const player = playerAccessor(props);
  const playing = createPlayerSelector((s) => s.playing, Object.is, player);
  const unavailable = createPlayerSelector(
    (s) => s.source === undefined || s.disposed,
    Object.is,
    player,
  );
  const sourceFailed = createPlayerSelector(
    (s) => s.sourceError !== undefined,
    Object.is,
    player,
  );
  const duration = createPlayerSelector((s) => s.durationSeconds, Object.is, player);
  const rangeUnavailable = () => isPlaybackRangeUnavailable(local.range, duration());
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      disabled={
        local.disabled ||
        sourceFailed() ||
        unavailable() ||
        (!playing() && rangeUnavailable())
      }
      aria-labelledby={local['aria-labelledby']}
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        getPlayPauseLabel(playing(), local.range),
      )}
      data-spectral-component="play-pause-button"
      data-spectral-part="root"
      data-spectral-state={playing() ? 'playing' : 'paused'}
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (event.defaultPrevented) return;
        const instance = player();
        const range = local.range;
        const action = getPlayPauseAction(instance.getSnapshot(), range);
        if (action === 'pause') {
          instance.pause();
          return;
        }

        const start =
          action === 'play-range' && range ? instance.playRange(range) : instance.play();
        void start.catch(() => {});
      }}
    >
      {local.children ?? (playing() ? 'Pause' : local.range ? 'Play selection' : 'Play')}
    </button>
  );
}

/** Stop playback and reset its position. */
export function StopButton(props: ButtonProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
  );
  const player = playerAccessor(props);
  const unavailable = createPlayerSelector(
    (s) => s.source === undefined || s.disposed,
    Object.is,
    player,
  );
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      disabled={local.disabled || unavailable()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        playerControlLabels.stop,
      )}
      data-spectral-component="stop-button"
      data-spectral-part="root"
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (!event.defaultPrevented) player().stop();
      }}
    >
      {local.children ?? playerControlLabels.stop}
    </button>
  );
}

/** Toggle the player mute state. */
export function MuteButton(props: ButtonProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'children',
    'disabled',
    'onClick',
    'type',
    'aria-label',
    'aria-labelledby',
  );
  const player = playerAccessor(props);
  const muted = createPlayerSelector((s) => s.muted, Object.is, player);
  const volumeLevel = createPlayerSelector(
    (s) => getPlayerVolumeLevel(s.volume),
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
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        getMuteLabel(muted()),
      )}
      data-spectral-state={getPlayerMuteState(muted())}
      data-spectral-volume-level={volumeLevel()}
      data-spectral-component="mute-button"
      data-spectral-part="root"
      onClick={(event) => {
        callHandler(local.onClick, event);
        if (!event.defaultPrevented) player().setMuted(!muted());
      }}
    >
      {local.children ?? getMuteLabel(muted())}
    </button>
  );
}

/** Render a formatted current-time or duration output. */
function TimeOutput(
  props: PlayerTimeProps & { kind: 'current-time' | 'duration' },
): JSX.Element {
  const local = props;
  const rest = omit(props, 'player', 'format', 'kind', 'children', 'aria-live');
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
      {local.children ?? (local.format ?? formatPlayerTime)(seconds())}
    </output>
  );
}

/** Display the current playback time. */
export function CurrentTime(props: PlayerTimeProps): JSX.Element {
  return <TimeOutput {...props} kind="current-time" />;
}

/** Display the source duration. */
export function Duration(props: PlayerTimeProps): JSX.Element {
  return <TimeOutput {...props} kind="duration" />;
}

/** Bind the shared slider to seeking or volume actions. */
function PlayerSlider(
  props: VolumeSliderProps & { kind: 'seek-slider' | 'volume-slider' },
): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'kind',
    'disabled',
    'showValue',
    'aria-label',
    'aria-labelledby',
  );
  const player = playerAccessor(props);
  const value = createPlayerSelector(
    (s) => (local.kind === 'seek-slider' ? s.timeSeconds : s.volume),
    Object.is,
    player,
  );
  const duration = createPlayerSelector((s) => s.durationSeconds, Object.is, player);
  const muted = createPlayerSelector(
    (s) => local.kind === 'volume-slider' && s.muted,
    Object.is,
    player,
  );
  const unavailable = createPlayerSelector(
    (s) => s.disposed || (local.kind === 'seek-slider' && s.source === undefined),
    Object.is,
    player,
  );
  const seekBounds = () => getSeekSliderBounds(duration());
  const max = () =>
    local.kind === 'seek-slider' ? seekBounds().max : volumeSliderBounds.max;
  const disabled = () =>
    !!local.disabled ||
    unavailable() ||
    (local.kind === 'seek-slider' && !seekBounds().available);
  const volumeText = () => getVolumeControlText(value(), muted());
  return (
    <SliderParts
      {...rest}
      component={local.kind}
      value={clampPlayerSliderValue(value(), max())}
      min={0}
      max={max()}
      step={local.kind === 'seek-slider' ? seekBounds().step : volumeSliderBounds.step}
      largeStep={
        local.kind === 'seek-slider'
          ? seekBounds().largeStep
          : volumeSliderBounds.largeStep
      }
      disabled={disabled()}
      {...(local.kind === 'volume-slider' && {
        'data-spectral-state': getPlayerMuteState(muted()),
      })}
      onValueChange={(next) => {
        const instance = player();
        if (local.kind === 'seek-slider') instance.seek(next);
        else {
          instance.setVolume(next);
          if (shouldUnmuteForVolume(next, instance.getSnapshot().muted))
            instance.setMuted(false);
        }
      }}
      aria-labelledby={local['aria-labelledby']}
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        local.kind === 'seek-slider'
          ? playerControlLabels.seek
          : playerControlLabels.volume,
      )}
      valueText={
        local.kind === 'seek-slider'
          ? formatPlayerSeekTime(value())
          : volumeText().accessible
      }
      valueLabel={
        local.kind === 'volume-slider' && local.showValue ? volumeText().value : undefined
      }
    />
  );
}

/** Seek within the available duration. */
export function SeekSlider(props: PlayerSliderProps): JSX.Element {
  return <PlayerSlider {...props} kind="seek-slider" />;
}

/** Adjust the player volume and unmute when appropriate. */
export function VolumeSlider(props: VolumeSliderProps): JSX.Element {
  return <PlayerSlider {...props} kind="volume-slider" />;
}

/** Select the playback rate. */
export function PlaybackRateSelect(props: PlaybackRateSelectProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'rates',
    'children',
    'disabled',
    'onChange',
    'aria-label',
    'aria-labelledby',
  );
  const player = playerAccessor(props);
  const rate = createPlayerSelector((s) => s.playbackRate, Object.is, player);
  const disposed = createPlayerSelector((s) => s.disposed, Object.is, player);
  return (
    <select
      {...rest}
      value={String(rate())}
      disabled={local.disabled || disposed()}
      aria-labelledby={local['aria-labelledby']}
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        playerControlLabels.rate,
      )}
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
        <For each={getPlaybackRateOptions(local.rates ?? defaultPlaybackRates, rate())}>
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

/** Toggle looping for playback. */
export function LoopToggle(props: LoopToggleProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'player',
    'disabled',
    'onChange',
    'aria-label',
    'aria-labelledby',
  );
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
      aria-label={playerControlLabel(
        local['aria-label'],
        local['aria-labelledby'],
        playerControlLabels.loop,
      )}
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

/** Display the current player status. */
export function PlayerStatus(props: PlayerStatusProps): JSX.Element {
  const local = props;
  const rest = omit(props, 'player', 'children', 'role');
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
