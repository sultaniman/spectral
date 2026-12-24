/** Own the recording and transport for a standalone player page. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createController } from '@spectral/controller';
import { connectPlayer, createPlayer } from '@spectral/player';
import { PlayerProvider, SpectralProvider, useSpectralSelector } from '@spectral/react';
import { createSourceSession } from '@spectral/playground-shared/source-session';
import { defaultSpectrogramPlan } from '@spectral/playground-shared/demo-audio';
import { analysisStatus } from '@spectral/playground-shared/workspace';
import styles from '@spectral/playground-shared/standalone.module.css';
import { PlayerControls } from './PlayerControls.js';
import { StandalonePlot } from './StandalonePlot.js';
import { useStudioRecording } from './StudioLayout.js';

type PlotKind = 'waveform' | 'spectrogram';

function createPlayerSession(kind: PlotKind) {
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
    viewportOptions:
      kind === 'spectrogram'
        ? (source) => {
            const { display } = controller.getSnapshot();
            const frequencyScale =
              display.viewportOptions.frequencyScale === 'log' ? 'log' : 'linear';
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
        : undefined,
  });
  sourceSession.loadSample();

  return {
    controller,
    player,
    sourceSession,
    dispose() {
      sourceSession.dispose();
      disconnect();
      player.dispose();
      controller.dispose();
    },
  };
}

/** Mount a separate player session for each standalone page. */
export function StandalonePlayer({ kind }: { kind: PlotKind }) {
  const [session, setSession] = useState<ReturnType<typeof createPlayerSession>>();

  useEffect(() => {
    const next = createPlayerSession(kind);
    setSession(next);
    return next.dispose;
  }, [kind]);

  if (!session) return null;

  return (
    <SpectralProvider controller={session.controller}>
      <PlayerProvider player={session.player}>
        <PlayerDemo kind={kind} session={session} />
      </PlayerProvider>
    </SpectralProvider>
  );
}

function PlayerDemo({
  kind,
  session,
}: {
  kind: PlotKind;
  session: ReturnType<typeof createPlayerSession>;
}) {
  const { controller, sourceSession } = session;
  const [viewerError, setError] = useState('');
  const { isOpening, error: sourceError } = useSyncExternalStore(
    sourceSession.subscribe,
    sourceSession.getSnapshot,
  );
  const analysis = useSpectralSelector((snapshot) => snapshot.analysis);
  const selection = useSpectralSelector(
    (snapshot) => snapshot.selections.at(-1)?.timeSeconds,
  );
  const isSpectrogram = kind === 'spectrogram';
  const plotLabel = isSpectrogram ? 'Spectrogram' : 'Waveform';
  const status = analysisStatus(analysis, isOpening);
  const analysisError =
    analysis.status === 'error'
      ? analysis.error instanceof Error
        ? analysis.error.message
        : String(analysis.error)
      : '';
  const error = viewerError || sourceError || analysisError;

  useStudioRecording(
    useMemo(
      () => ({
        controller,
        sourceSession,
        loadSample() {
          setError('');
          sourceSession.loadSample();
        },
        openFile(file: File) {
          setError('');
          return sourceSession.openFile(file);
        },
        openUrl(url: string) {
          setError('');
          return sourceSession.openUrl(url);
        },
      }),
      [controller, sourceSession],
    ),
  );

  return (
    <div className={`player-demo-content ${styles.content}`}>
      <div className={`player-demo-heading ${styles.heading}`}>
        <h2>Player &amp; {kind}</h2>
        {(isOpening || isSpectrogram) && (
          <span
            className="analysis-indicator"
            data-status={status.status}
            role="status"
            data-testid={
              isSpectrogram ? 'spectrogram-analysis-status' : 'analysis-indicator'
            }
          >
            <i aria-hidden="true" />
            {status.label}
            {status.progress !== undefined && (
              <span className="analysis-progress" aria-hidden="true">
                {status.progress}%
              </span>
            )}
          </span>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <section
        className={`plot-player ${styles.plotPlayer}`}
        aria-label={`${plotLabel} player`}
        data-spectral-busy={isOpening ? '' : undefined}
        aria-busy={isOpening || undefined}
      >
        <StandalonePlot
          kind={kind}
          onError={(cause) =>
            setError(cause instanceof Error ? cause.message : `${plotLabel} viewer error`)
          }
        />
        <PlayerControls embedded selection={selection} />
      </section>
    </div>
  );
}
