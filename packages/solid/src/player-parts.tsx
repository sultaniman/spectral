import type { JSX } from '@solidjs/web';
import { createContext, createEffect, Show, useContext, type Accessor } from 'solid-js';
import type { BrowserSession } from '@spectrals/browser';
import type { SpectralController } from '@spectrals/controller';
import type { SpectralPlayer } from '@spectrals/player';
import { SpectralProvider, useSpectralController, WaveformViewer } from './bindings.js';
import { PlayerProvider } from './player.js';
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
  VolumeSlider,
} from './player-controls.js';

const SessionContext = createContext<Accessor<BrowserSession | undefined>>();

/** Borrow a browser session or supply a player and its optional connected controller. */
export type PlayerRootProps = { children: JSX.Element } & (
  | { session: BrowserSession; player?: never; controller?: never }
  | { session?: never; player: SpectralPlayer; controller?: SpectralController }
);

/** Waveform presentation and gesture options within a player root. */
export type PlayerWaveformProps = Omit<
  Parameters<typeof WaveformViewer>[0],
  'controller'
>;

function PlayerRoot(props: PlayerRootProps): JSX.Element {
  const controller = () => props.session?.controller ?? props.controller;

  return (
    <SessionContext value={() => props.session}>
      <PlayerProvider player={props.session ? props.session.player : props.player}>
        <Show when={controller()} fallback={props.children}>
          {(current) => (
            <SpectralProvider controller={current()}>{props.children}</SpectralProvider>
          )}
        </Show>
      </PlayerProvider>
    </SessionContext>
  );
}

function PlayerWaveform(props: PlayerWaveformProps): JSX.Element {
  const session = useContext(SessionContext);
  const controller = useSpectralController(() => session?.()?.controller);

  createEffect(
    () => session?.(),
    (current) => current?.attachPlot('waveform'),
  );

  return (
    <WaveformViewer
      {...props}
      controller={controller()}
      onTimeTap={props.onTimeTap ?? controller().seek}
      onPlayheadScrub={props.onPlayheadScrub ?? controller().seek}
    />
  );
}

/** Composable playback controls and waveform with a shared player root. */
export const Player = {
  Root: PlayerRoot,
  Waveform: PlayerWaveform,
  PlayPauseButton,
  StopButton,
  SeekSlider,
  CurrentTime,
  Duration,
  VolumeSlider,
  MuteButton,
  PlaybackRateSelect,
  LoopToggle,
  Status: PlayerStatus,
} as const;
