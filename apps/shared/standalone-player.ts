/** Own the controller, player, and source session for a standalone player page. */
import { createController } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import { connectPlayer, createPlayer } from '@spectrals/player';
import { defaultSpectrogramPlan } from './demo-audio.js';
import { createSourceSession } from './source-session.js';

export type StandalonePlotKind = 'waveform' | 'spectrogram';

/** Preserve the complete time range and valid lower bin when using a logarithmic scale. */
function standaloneSpectrogramViewportOptions(
  source: PcmSignal,
  frequencyScale: 'linear' | 'log',
) {
  const duration = source.frameCount / source.sampleRate;

  return {
    frequencyScale,
    timeBounds: duration > 0 ? { min: 0, max: duration } : undefined,
    frequencyBounds:
      frequencyScale === 'log'
        ? {
            min: source.sampleRate / defaultSpectrogramPlan.stft.fftSize,
            max: source.sampleRate / 2,
          }
        : undefined,
  };
}

/** Create and own a standalone player session; callers choose when to load its sample. */
export function createStandalonePlayerSession(kind: StandalonePlotKind) {
  const controller = createController();
  if (kind === 'spectrogram') controller.setColorMap('grayscale');

  const player = createPlayer();
  const disconnect = connectPlayer(player, controller, {
    followPlayback: true,
    followSelection: true,
  });
  const sourceSession = createSourceSession({
    controller,
    player,
    mode: kind,
    ...(kind === 'spectrogram'
      ? {
          viewportOptions: (source: PcmSignal) => {
            const { display } = controller.getSnapshot();
            const frequencyScale =
              display.viewportOptions.frequencyScale === 'log' ? 'log' : 'linear';
            return standaloneSpectrogramViewportOptions(source, frequencyScale);
          },
        }
      : {}),
  });

  let disposed = false;
  return {
    controller,
    player,
    sourceSession,
    dispose() {
      if (disposed) return;

      disposed = true;
      sourceSession.dispose();
      disconnect();
      player.dispose();
      controller.dispose();
    },
  };
}
