import { createContext, useContext, useEffect, type ReactNode } from 'react';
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

const SessionContext = createContext<BrowserSession | undefined>(undefined);

/** Borrow a browser session or supply a player and its optional connected controller. */
export type PlayerRootProps = { children: ReactNode } & (
  | { session: BrowserSession; player?: never; controller?: never }
  | { session?: never; player: SpectralPlayer; controller?: SpectralController }
);

/** Waveform presentation and gesture options within a player root. */
export type PlayerWaveformProps = Omit<
  Parameters<typeof WaveformViewer>[0],
  'controller'
>;

function PlayerRoot({ session, player, controller, children }: PlayerRootProps) {
  const resolvedPlayer = session ? session.player : player;
  const resolvedController = session?.controller ?? controller;

  return (
    <SessionContext value={session}>
      <PlayerProvider player={resolvedPlayer}>
        {resolvedController ? (
          <SpectralProvider controller={resolvedController}>{children}</SpectralProvider>
        ) : (
          children
        )}
      </PlayerProvider>
    </SessionContext>
  );
}

function PlayerWaveform(props: PlayerWaveformProps) {
  const session = useContext(SessionContext);
  const controller = useSpectralController(session?.controller);

  useEffect(() => session?.attachPlot('waveform'), [session]);

  return (
    <WaveformViewer
      {...props}
      controller={controller}
      onTimeTap={props.onTimeTap ?? controller.seek}
      onPlayheadScrub={props.onPlayheadScrub ?? controller.seek}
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
