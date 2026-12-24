/** Own the recording and transport for a standalone player page. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PlayerProvider, SpectralProvider, useSpectralSelector } from '@spectrals/react';
import {
  createStandalonePlayerSession,
  type StandalonePlotKind,
} from '@spectrals/playground-shared/standalone-player';
import { analysisStatus } from '@spectrals/playground-shared/workspace';
import styles from '@spectrals/playground-shared/standalone.module.css';
import { PlayerControls } from './PlayerControls.js';
import { StandalonePlot } from './StandalonePlot.js';
import { useStudioRecording } from './StudioLayout.js';

/** Mount a separate player session for each standalone page. */
export function StandalonePlayer({ kind }: { kind: StandalonePlotKind }) {
  const [session, setSession] =
    useState<ReturnType<typeof createStandalonePlayerSession>>();

  useEffect(() => {
    const next = createStandalonePlayerSession(kind);
    next.sourceSession.loadSample();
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
  kind: StandalonePlotKind;
  session: ReturnType<typeof createStandalonePlayerSession>;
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
