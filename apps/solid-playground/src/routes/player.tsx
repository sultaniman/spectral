import { createSignal, For, onCleanup, Show } from 'solid-js';
import { createController } from '@spectral/controller';
import { createPlayer, connectPlayer } from '@spectral/player';
import { decodeAudio } from '@spectral/audio-file';
import type { PcmSignal } from '@spectral/core';
import {
  Button,
  Checkbox,
  PlayerProvider,
  Select,
  SpectralProvider,
  WaveformViewer,
  createPlayerSelector,
  createSpectralSelector,
  usePlayer,
  useSpectralController,
} from '@spectral/solid';
import { createDemoPcm } from '@spectral/playground-shared/demo-audio';
import { createDemoWave } from '@spectral/playground-shared/playback';
import {
  SAMPLE_NAME,
  channelLabel,
  sameWorkspace,
  selectWorkspace,
  sourceChannelCount,
} from '@spectral/playground-shared/workspace';
import { PlayerControls } from '../PlayerControls.js';
import { useStudioHeader } from '../studio-layout.js';
import { waveformPresetOptions, waveformPresets, type WaveformPreset } from '../waveform-presets.js';

function PlayerDemo() {
  const c = useSpectralController();
  const p = usePlayer();
  const s = createSpectralSelector(selectWorkspace, sameWorkspace);
  const [fileName, setFileName] = createSignal(SAMPLE_NAME);
  const [error, setError] = createSignal('');
  const [opening, setOpening] = createSignal(false);
  const [showWaveform, setShowWaveform] = createSignal(true);
  const [showTimeAxis, setShowTimeAxis] = createSignal(false);
  const [showAmplitudeAxis, setShowAmplitudeAxis] = createSignal(false);
  const [preset, setPreset] = createSignal<WaveformPreset>('square');
  const channels = () => sourceChannelCount(s());
  const range = () => s().timeRange;
  const selection = () => s().selectionPreview ?? s().selections.at(-1);
  const committedSelection = () => s().selections.at(-1)?.timeSeconds;
  const duration = createPlayerSelector((snapshot) => snapshot.durationSeconds);
  const canPlaySelection = () => {
    const selected = committedSelection();
    const end = duration();
    return !s().selectionPreview && selected !== undefined && end !== undefined && selected.min < end;
  };
  let loadRevision = 0;

  function setSource(source: PcmSignal, encoded: Blob, name: string) {
    c().setSource(source);
    p().setSource(encoded);
    setFileName(name);
  }

  function loadSample() {
    loadRevision++;
    setError('');
    setOpening(false);
    const pcm = createDemoPcm();
    setSource(pcm, createDemoWave(pcm), SAMPLE_NAME);
  }

  async function openFile(file: File) {
    const revision = ++loadRevision;
    setOpening(true);
    setError('');
    let context: AudioContext | undefined;
    try {
      context = new AudioContext();
      const source = await decodeAudio(await file.arrayBuffer(), context);
      if (revision === loadRevision) setSource(source, file, file.name);
    } catch (cause) {
      if (revision === loadRevision) setError(cause instanceof Error ? cause.message : 'Could not open audio file');
    } finally {
      if (context) {
        await context.close().catch((cause: unknown) => {
          if (revision === loadRevision)
            setError(cause instanceof Error ? cause.message : 'Could not close audio context');
        });
      }
      if (revision === loadRevision) setOpening(false);
    }
  }

  loadSample();
  onCleanup(() => loadRevision++);

  useStudioHeader({
    get fileName() {
      return fileName();
    },
    get sampleRate() {
      return s().source?.sampleRate;
    },
    get channelCount() {
      return channels();
    },
    get durationSeconds() {
      return s().sourceDurationSeconds;
    },
    onLoadSample: loadSample,
    onOpenFile: openFile,
  });

  return (
    <>
      <div class="player-demo-content">
        <div class="player-demo-heading">
          <h2>Player &amp; waveform</h2>
          <Show when={opening()}>
            <span class="technical-value" role="status">
              Opening audio…
            </span>
          </Show>
        </div>
        <Show when={error()}>
          <p class="error" role="alert">
            {error()}
          </p>
        </Show>
        <section class="waveform-player" aria-label="Waveform player">
          <div class="waveform-player-toolbar">
            <label class="checkbox-row">
              <Checkbox checked={showWaveform()} onChange={(event) => setShowWaveform(event.currentTarget.checked)} />
              Waveform
            </label>
            <Show when={showWaveform()}>
              <div class="waveform-player-options">
                <label>
                  Channel
                  <Select
                    aria-label="Channel"
                    controlSize="sm"
                    value={String(s().channelIndex ?? 0)}
                    disabled={channels() <= 1}
                    onChange={(event) => c().setChannelIndex(Number(event.currentTarget.value))}
                  >
                    <For each={Array.from({ length: Math.max(1, channels()) }, (_, index) => index)}>
                      {(index) => <option value={index}>{channelLabel(index, Math.max(1, channels()))}</option>}
                    </For>
                  </Select>
                </label>
                <label>
                  Waveform style
                  <Select
                    value={preset()}
                    controlSize="sm"
                    onChange={(event) => setPreset(event.currentTarget.value as WaveformPreset)}
                  >
                    <For each={waveformPresetOptions}>
                      {({ value, label }) => <option value={value}>{label}</option>}
                    </For>
                  </Select>
                </label>
                <label class="checkbox-row">
                  <Checkbox
                    checked={showTimeAxis()}
                    onChange={(event) => setShowTimeAxis(event.currentTarget.checked)}
                  />
                  Time axis
                </label>
                <label class="checkbox-row">
                  <Checkbox
                    checked={showAmplitudeAxis()}
                    onChange={(event) => setShowAmplitudeAxis(event.currentTarget.checked)}
                  />
                  Amplitude axis
                </label>
              </div>
              <div class="toolbar-navigation waveform-player-navigation" aria-label="Timeline navigation">
                <div class="tool-group">
                  <Button
                    class="icon-button"
                    aria-label="Zoom out"
                    title="Zoom out"
                    disabled={!range()}
                    onClick={() => c().zoomTime({ factor: 0.5 })}
                  >
                    <span class="icon icon-minus" aria-hidden="true" />
                  </Button>
                  <Button
                    class="icon-button"
                    aria-label="Zoom in"
                    title="Zoom in"
                    disabled={!range()}
                    onClick={() => c().zoomTime({ factor: 2 })}
                  >
                    <span class="icon icon-plus" aria-hidden="true" />
                  </Button>
                </div>
                <div class="tool-group">
                  <Button
                    class="icon-button"
                    aria-label="Pan left"
                    title="Pan left"
                    disabled={!range()}
                    onClick={() => c().panTime(-0.5)}
                  >
                    <span class="icon icon-left" aria-hidden="true" />
                  </Button>
                  <Button
                    class="icon-button"
                    aria-label="Pan right"
                    title="Pan right"
                    disabled={!range()}
                    onClick={() => c().panTime(0.5)}
                  >
                    <span class="icon icon-right" aria-hidden="true" />
                  </Button>
                </div>
                <Button class="fit-button" aria-label="Fit view" disabled={!range()} onClick={() => c().fitTime()}>
                  <span class="icon icon-fit" aria-hidden="true" /> Fit
                </Button>
              </div>
            </Show>
          </div>
          <Show when={showWaveform()}>
            <div class="waveform-player-surface">
              <WaveformViewer
                class="plot-host waveform-host player-demo-waveform"
                axes={{ time: showTimeAxis(), vertical: showAmplitudeAxis() }}
                waveformStyle={waveformPresets[preset()]}
                onError={(cause) => setError(cause instanceof Error ? cause.message : 'Waveform viewer error')}
              />
            </div>
            <div class="waveform-player-readout">
              <span class="technical-value" data-testid="waveform-window">
                {range() ? `${range()!.min.toFixed(2)}–${range()!.max.toFixed(2)} s` : '—'}
              </span>
              <span class="technical-value" data-testid="waveform-cursor">
                Cursor {s().cursor ? `${s().cursor!.timeSeconds.toFixed(2)} s` : '—'}
              </span>
              <span class="technical-value" data-testid="waveform-selection">
                Selection{' '}
                {selection()
                  ? `${selection()!.timeSeconds.min.toFixed(2)}–${selection()!.timeSeconds.max.toFixed(2)} s`
                  : '—'}
              </span>
              <div class="waveform-selection-actions">
                <Button
                  controlSize="sm"
                  disabled={!canPlaySelection()}
                  onClick={() => {
                    const selected = committedSelection();
                    if (selected)
                      void p()
                        .playRange(selected)
                        .catch(() => {});
                  }}
                >
                  <span class="icon icon-playback" aria-hidden="true" /> Play selection
                </Button>
                <Button
                  controlSize="sm"
                  variant="ghost"
                  disabled={!selection()}
                  onClick={() => c().updateSelection({ type: 'clear' })}
                >
                  Clear selection
                </Button>
              </div>
            </div>
          </Show>
          <PlayerControls embedded />
        </section>
      </div>
    </>
  );
}

export default function PlayerPage() {
  const controller = createController();
  const player = createPlayer();
  const disconnect = connectPlayer(player, controller, { followPlayback: true });
  onCleanup(() => {
    disconnect();
    player.dispose();
    controller.dispose();
  });
  return (
    <SpectralProvider controller={controller}>
      <PlayerProvider player={player}>
        <PlayerDemo />
      </PlayerProvider>
    </SpectralProvider>
  );
}
