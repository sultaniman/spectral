/** Own the recording and transport for a standalone player page. */
import { createSignal, onSettled, Show, untrack } from 'solid-js';
import {
  PlayerProvider,
  SpectralProvider,
  createSpectralSelector,
} from '@spectrals/solid';
import {
  createStandalonePlayerSession,
  type StandalonePlotKind,
} from '@spectrals/playground-shared/standalone-player';
import { createRecordingActions } from '@spectrals/playground-shared/recording-actions';
import {
  analysisErrorMessage,
  sourceChannelCount,
} from '@spectrals/playground-shared/workspace';
import styles from '@spectrals/playground-shared/standalone.module.css';
import { PlayerControls } from './PlayerControls.js';
import { StandalonePlot } from './StandalonePlot.js';
import { AnalysisIndicator } from '../studio/AnalysisIndicator.js';
import { useStudioHeader } from '../studio/StudioLayout.js';
import { createSourceSnapshot } from '../studio/create-source-snapshot.js';

/** Mount a standalone player with either a waveform or spectrogram. */
export function StandalonePlayer(props: { kind: StandalonePlotKind }) {
  const kind = untrack(() => props.kind);
  const session = createStandalonePlayerSession(kind);
  onSettled(() => session.dispose);
  return (
    <SpectralProvider controller={session.controller}>
      <PlayerProvider player={session.player}>
        <PlayerDemo kind={kind} session={session} />
      </PlayerProvider>
    </SpectralProvider>
  );
}

function PlayerDemo(props: {
  kind: StandalonePlotKind;
  session: ReturnType<typeof createStandalonePlayerSession>;
}) {
  const kind = untrack(() => props.kind);
  const { controller, sourceSession } = untrack(() => props.session);
  const isSpectrogram = kind === 'spectrogram';
  const plotLabel = isSpectrogram ? 'Spectrogram' : 'Waveform';
  const [viewerError, setError] = createSignal('');
  const sourceState = createSourceSnapshot(sourceSession);
  const opening = () => sourceState().isOpening;
  const analysis = createSpectralSelector((snapshot) => snapshot.analysis);
  const source = createSpectralSelector((snapshot) => snapshot.source);
  const duration = createSpectralSelector((snapshot) => snapshot.sourceDurationSeconds);
  const selection = createSpectralSelector(
    (snapshot) => snapshot.selections.at(-1)?.timeSeconds,
  );
  const error = () =>
    viewerError() || sourceState().error || analysisErrorMessage(analysis());
  const actions = createRecordingActions({
    controller,
    sourceSession,
    clearViewerError: () => setError(''),
  });

  onSettled(() => {
    sourceSession.loadSample();
  });

  useStudioHeader({
    get fileName() {
      return sourceState().fileName;
    },
    get sampleRate() {
      return source()?.sampleRate;
    },
    get channelCount() {
      return sourceChannelCount({ source: source() });
    },
    get durationSeconds() {
      return duration();
    },
    get opening() {
      return opening();
    },
    onLoadSample: actions.loadSample,
    onOpenFile: actions.openFile,
    onOpenUrl: actions.openUrl,
  });

  return (
    <div class={`player-demo-content ${styles.content}`}>
      <div class={`player-demo-heading ${styles.heading}`}>
        <h2>Player &amp; {kind}</h2>
        <Show when={opening() || isSpectrogram}>
          <AnalysisIndicator
            analysis={analysis()}
            opening={opening()}
            testId={isSpectrogram ? 'spectrogram-analysis-status' : undefined}
          />
        </Show>
      </div>
      <Show when={error()}>
        <p class="error" role="alert">
          {error()}
        </p>
      </Show>
      <section
        class={`plot-player ${styles.plotPlayer}`}
        aria-label={`${plotLabel} player`}
        data-spectral-busy={opening() ? '' : undefined}
        aria-busy={opening() ? 'true' : undefined}
      >
        <StandalonePlot
          kind={kind}
          onError={(cause) =>
            setError(cause instanceof Error ? cause.message : `${plotLabel} viewer error`)
          }
        />
        <PlayerControls embedded selection={selection()} />
      </section>
    </div>
  );
}
