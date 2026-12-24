/** Own the recording and transport for a standalone player page. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PlayerProvider, SpectralProvider, useSpectralSelector } from '@spectrals/react';
import {
  createStandalonePlayerSession,
  type StandalonePlotKind,
} from '@spectrals/playground-shared/standalone-player';
import { analysisErrorMessage } from '@spectrals/playground-shared/workspace';
import { createRecordingActions } from '@spectrals/playground-shared/recording-actions';
import { AnalysisIndicator } from '../studio/AnalysisIndicator.js';
import styles from '@spectrals/playground-shared/standalone.module.css';
import { PlayerControls } from './PlayerControls.js';
import { StandalonePlot } from './StandalonePlot.js';
import { useStudioRecording } from '../studio/StudioLayout.js';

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
  const analysisError = analysisErrorMessage(analysis);
  const error = viewerError || sourceError || analysisError;

  useStudioRecording(
    useMemo(
      () => ({
        controller,
        sourceSession,
        ...createRecordingActions({
          controller,
          sourceSession,
          clearViewerError: () => setError(''),
        }),
      }),
      [controller, sourceSession],
    ),
  );

  return (
    <div className={`player-demo-content ${styles.content}`}>
      <div className={`player-demo-heading ${styles.heading}`}>
        <h2>Player &amp; {kind}</h2>
        {(isOpening || isSpectrogram) && (
          <AnalysisIndicator
            analysis={analysis}
            opening={isOpening}
            testId={isSpectrogram ? 'spectrogram-analysis-status' : undefined}
          />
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
