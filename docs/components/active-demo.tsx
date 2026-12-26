'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Button,
  Checkbox,
  createBrowserSession,
  Player,
  PlotNavigation,
  Select,
  SpectrogramViewer,
  usePlayerSelector,
  useSpectralSelector,
  type BrowserSession,
} from '@spectrals/react';
import type { BuiltinColorMapName } from '@spectrals/visualization';
import {
  createAnnotationAnchors,
  type AnnotationAnchors,
} from '@spectrals/playground-shared/annotation-anchors';
import {
  createAnnotationWorkspace,
  type AnnotationWorkspace,
} from '@spectrals/playground-shared/annotation-workspace';
import { DemoAnnotationPlot, DemoAnnotations } from './demo-annotations';
import { ComposedDemoPlots } from './composed-demo-plots';
import type { DemoKind } from './spectral-demo';

const icePalette = [
  { position: 0, color: [9, 15, 30, 255] },
  { position: 0.55, color: [38, 104, 170, 255] },
  { position: 1, color: [228, 251, 255, 255] },
] as const;

interface DemoSession {
  readonly session: BrowserSession;
  readonly openRecording: (source: File | string) => void;
  readonly annotations?: {
    readonly workspace: AnnotationWorkspace;
    readonly anchors: AnnotationAnchors;
  };
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

interface DemoProps {
  readonly kind: DemoKind;
  readonly sampleUrl: string;
}

export function ActiveDemo({ kind, sampleUrl }: DemoProps) {
  const [demo, setDemo] = useState<DemoSession>();

  useEffect(() => {
    const session = createBrowserSession();
    let samplePending = false;
    let sourceCleared = false;
    const unsubscribe = session.controller.subscribe(() => {
      if (!samplePending) return;

      const { sourceId } = session.controller.getSnapshot();
      if (!sourceId) {
        sourceCleared = true;
        return;
      }

      if (!sourceCleared) return;

      samplePending = false;
      session.controller.setAnnotations([
        {
          id: 'urn:spectral:demo:annotation:first-phrase',
          source: sourceId,
          region: {
            kind: 'time-frequency',
            timeSeconds: { min: 0.4, max: 2.2 },
            frequencyHz: { min: 200, max: 3500 },
          },
          body: { type: 'TextualBody', value: 'First phrase', purpose: 'tagging' },
          color: '#22D3EE',
        },
        {
          id: 'urn:spectral:demo:annotation:second-phrase',
          source: sourceId,
          region: {
            kind: 'time-frequency',
            timeSeconds: { min: 3.8, max: 5.3 },
            frequencyHz: { min: 200, max: 3500 },
          },
          body: { type: 'TextualBody', value: 'Second phrase', purpose: 'tagging' },
          color: '#EAB308',
        },
        {
          id: 'urn:spectral:demo:annotation:ending',
          source: sourceId,
          region: { kind: 'time-range', timeSeconds: { min: 5.6, max: 7.3 } },
          body: { type: 'TextualBody', value: 'Ending', purpose: 'tagging' },
          color: '#F472B6',
        },
      ]);
    });
    function openRecording(source: File | string) {
      samplePending = kind === 'annotations' && source === sampleUrl;
      sourceCleared = !session.controller.getSnapshot().sourceId;
      void session.setSource(source);
    }
    const releaseWaveform =
      kind === 'composition' ? session.attachPlot('waveform') : undefined;
    const releaseSpectrogram =
      kind !== 'waveform' ? session.attachPlot('spectrogram') : undefined;
    const annotations =
      kind === 'annotations'
        ? {
            workspace: createAnnotationWorkspace(session.controller),
            anchors: createAnnotationAnchors(),
          }
        : undefined;
    session.controller.setColorMap(kind === 'composition' ? icePalette : 'magma');
    setDemo({ session, annotations, openRecording });
    openRecording(sampleUrl);

    return () => {
      unsubscribe();
      annotations?.workspace.dispose();
      releaseWaveform?.();
      releaseSpectrogram?.();
      session.dispose();
    };
  }, [kind, sampleUrl]);

  if (!demo)
    return (
      <p className="spectral-demo-loading" role="status">
        Starting demo…
      </p>
    );

  return (
    <Player.Root session={demo.session}>
      <DemoControls kind={kind} sampleUrl={sampleUrl} {...demo} />
    </Player.Root>
  );
}

function DemoControls({
  kind,
  sampleUrl,
  session,
  annotations,
  openRecording: setRecording,
}: DemoSession & DemoProps) {
  const { isOpening, error, fileName } = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
  );
  const analysis = useSpectralSelector((snapshot) => snapshot.analysis);
  const sourceId = useSpectralSelector((snapshot) => snapshot.sourceId);
  const playerError = usePlayerSelector((snapshot) => snapshot.error);
  const canSeek = usePlayerSelector(
    ({ durationSeconds, sourceError, disposed }) =>
      !disposed && !sourceError && durationSeconds !== undefined && durationSeconds > 0,
  );
  const selection = useSpectralSelector((snapshot) => snapshot.selections.at(-1));
  const palette = useSpectralSelector(({ display }) =>
    typeof display.colorMapDefinition === 'string' ? display.colorMapDefinition : 'ice',
  );
  const [plotError, setPlotError] = useState('');
  const [pan, setPan] = useState(false);
  const [showCursor, setShowCursor] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const spectrogram = kind !== 'waveform';
  const problem =
    error ||
    (analysis.status === 'error' && message(analysis.error)) ||
    plotError ||
    (playerError !== undefined && message(playerError));
  const busy = isOpening || (spectrogram && analysis.status === 'running');
  const sourceName =
    sampleUrl.split('/').at(-1) === fileName ? 'Quick brown fox' : fileName;

  function openRecording(source: File | string) {
    setPlotError('');
    setRecording(source);
  }

  function playWaveformPosition(timeSeconds: number) {
    const { controller, player } = session;
    const { disposed, durationSeconds, sourceError } = player.getSnapshot();
    if (
      isOpening ||
      disposed ||
      sourceError ||
      durationSeconds === undefined ||
      timeSeconds >= durationSeconds
    ) {
      return;
    }

    controller.updateSelection({ type: 'clear' });
    player.seek(timeSeconds);
    void player.play().catch(() => {});
  }

  return (
    <>
      <div className="spectral-demo-source">
        <div className="spectral-demo-source-info">
          <span>Source</span>
          <span className="spectral-demo-status" role="status" title={sourceName}>
            {busy ? 'Preparing recording…' : sourceName || 'No audio loaded'}
          </span>
        </div>
        <div className="spectral-demo-source-actions">
          <label className="spectral-demo-file">
            Open audio
            <input
              className="sr-only"
              type="file"
              accept="audio/*"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) openRecording(file);
                event.currentTarget.value = '';
              }}
            />
          </label>
          <Button onClick={() => openRecording(sampleUrl)}>Load sample</Button>
        </div>
      </div>
      {problem && (
        <p className="spectral-demo-error" role="alert">
          {problem}
        </p>
      )}
      {spectrogram ? (
        <div className="spectral-demo-display">
          <label>
            Palette
            <Select
              value={palette}
              onChange={(event) => {
                const value = event.currentTarget.value as BuiltinColorMapName | 'ice';
                session.controller.setColorMap(value === 'ice' ? icePalette : value);
              }}
            >
              <option value="viridis">Viridis</option>
              <option value="magma">Magma</option>
              <option value="grayscale">Grayscale</option>
              <option value="ice">Ice</option>
            </Select>
          </label>
          {kind === 'composition' && (
            <label>
              <Checkbox
                checked={showCursor}
                onChange={(event) => setShowCursor(event.currentTarget.checked)}
              />
              Show cursor
            </label>
          )}
        </div>
      ) : (
        <div className="spectral-demo-display">
          <label>
            <Checkbox
              checked={showAxes}
              onChange={(event) => setShowAxes(event.currentTarget.checked)}
            />
            Show axes
          </label>
        </div>
      )}
      {annotations ? (
        <DemoAnnotationPlot
          {...annotations}
          pan={pan}
          onError={(error) => setPlotError(message(error))}
        />
      ) : kind === 'composition' ? (
        <ComposedDemoPlots
          pan={pan}
          showCursor={showCursor}
          onError={(error) => setPlotError(message(error))}
        />
      ) : spectrogram ? (
        <SpectrogramViewer
          aria-label="Spectrogram"
          className="spectral-demo-plot spectral-demo-spectrogram"
          axes={{ time: true, vertical: true }}
          dragMode={pan ? 'pan' : 'select'}
          wheelZoom="modifier"
          onError={(error) => setPlotError(message(error))}
        />
      ) : (
        <Player.Waveform
          aria-label="Waveform"
          className="spectral-demo-plot"
          axes={{ time: showAxes, vertical: showAxes }}
          onTimeTap={playWaveformPosition}
          onPlayheadScrub={(timeSeconds) => {
            if (!isOpening && canSeek) session.player.seek(timeSeconds);
          }}
          onError={(error) => setPlotError(message(error))}
        />
      )}
      <div className="spectral-demo-transport" aria-label="Playback" role="group">
        <Player.PlayPauseButton range={selection?.timeSeconds} />
        <div className="spectral-demo-time">
          <Player.CurrentTime format={formatTime} aria-label="Playback time" />
          <span aria-hidden="true">/</span>
          <Player.Duration format={formatTime} aria-label="Duration" />
        </div>
        <Player.SeekSlider className="spectral-demo-seek" />
        <label className="spectral-demo-loop">
          <Player.LoopToggle /> Loop
        </label>
        {kind === 'waveform' && (
          <div className="spectral-demo-volume" aria-label="Volume controls" role="group">
            <Player.MuteButton />
            <Player.VolumeSlider showValue />
          </div>
        )}
      </div>
      {spectrogram && (
        <div className="spectral-demo-navigation">
          <PlotNavigation frequency panMode={pan} onPanModeChange={setPan} />
        </div>
      )}
      <div className="spectral-demo-selection">
        <DemoReadout spectrogram={spectrogram} />
        <Button
          disabled={!selection}
          onClick={() => session.controller.updateSelection({ type: 'clear' })}
        >
          Clear selection
        </Button>
      </div>
      {annotations && (
        <DemoAnnotations {...annotations} disabled={!sourceId || isOpening} />
      )}
    </>
  );
}

function formatTime(seconds: number | undefined) {
  if (seconds === undefined) return '–:––.–';

  const tenths = Math.floor(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return `${minutes}:${remainder}.${tenths % 10}`;
}

function DemoReadout({ spectrogram }: { spectrogram: boolean }) {
  const cursor = useSpectralSelector((snapshot) => snapshot.cursor);
  const selection = useSpectralSelector(
    (snapshot) => snapshot.selectionPreview ?? snapshot.selections.at(-1),
  );
  const time = selection?.timeSeconds;
  const frequency = selection?.frequencyHz;

  return (
    <div className="spectral-demo-readout">
      {time ? (
        <span>
          Selection {time.min.toFixed(2)}–{time.max.toFixed(2)} s
          {frequency && ` · ${Math.round(frequency.min)}–${Math.round(frequency.max)} Hz`}
        </span>
      ) : spectrogram && cursor ? (
        <span>
          Cursor {cursor.timeSeconds.toFixed(2)} s
          {cursor.frequencyHz !== undefined && ` · ${Math.round(cursor.frequencyHz)} Hz`}
        </span>
      ) : (
        <span>Drag to select a region.</span>
      )}
    </div>
  );
}
