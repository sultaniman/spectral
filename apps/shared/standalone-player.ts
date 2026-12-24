/** Own the controller, player, and source session for a standalone player page. */
import { createController, type ControllerSnapshot } from '@spectrals/controller';
import type { PcmSignal } from '@spectrals/core';
import { connectPlayer, createPlayer } from '@spectrals/player';
import { defaultSpectrogramPlan } from './demo-audio.js';
import { createSourceSession } from './source-session.js';
import { formatFrequency } from './workspace.js';

export type StandalonePlotKind = 'waveform' | 'spectrogram';

/** Narrow the readout subscription to the cursor, selection, and visible ranges. */
export function selectStandaloneReadout(snapshot: ControllerSnapshot) {
  const { timeRange, viewport, cursor, selectionPreview, selections } = snapshot;
  return {
    timeRange,
    viewport,
    cursor,
    selection: selectionPreview ?? selections.at(-1),
  };
}

/** Format the same time and frequency values in each standalone player. */
export function standaloneReadout(
  { timeRange, viewport, cursor, selection }: ReturnType<typeof selectStandaloneReadout>,
  kind: StandalonePlotKind,
) {
  const isSpectrogram = kind === 'spectrogram';
  const frequency = isSpectrogram ? viewport?.frequencyHz : undefined;
  const cursorFrequency = isSpectrogram ? cursor?.frequencyHz : undefined;
  const selectedFrequency = isSpectrogram ? selection?.frequencyHz : undefined;
  const selectedTime = selection?.timeSeconds;
  const cursorTime = cursor ? `${cursor.timeSeconds.toFixed(2)} s` : '—';
  const selectionTime = selectedTime
    ? `${selectedTime.min.toFixed(2)}–${selectedTime.max.toFixed(2)} s`
    : '—';

  return {
    time: timeRange ? `${timeRange.min.toFixed(2)}–${timeRange.max.toFixed(2)} s` : '—',
    frequency: frequency
      ? `${formatFrequency(frequency.min)}–${formatFrequency(frequency.max)}`
      : undefined,
    cursor:
      cursorFrequency === undefined
        ? cursorTime
        : `${cursorTime} · ${formatFrequency(cursorFrequency)}`,
    selection: selectedFrequency
      ? `${selectionTime} · ${formatFrequency(selectedFrequency.min)}–${formatFrequency(selectedFrequency.max)}`
      : selectionTime,
    hasSelection: selection !== undefined,
  };
}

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
