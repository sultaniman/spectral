import {
  annotationRegionFromSelection,
  createAnnotation,
  exportWebAnnotation,
} from '@spectrals/annotations';
import { decodeAudio } from '@spectrals/audio-file';
import { createController } from '@spectrals/controller';
import { mountSpectrogram } from '@spectrals/viewer';
import { createWorkerAnalysisExecutor } from '@spectrals/workers';
import '@spectrals/viewer/styles.css';

const windowLength = 1024;
const hopSize = windowLength / 4; // 75% overlap.
// A full-scale bin-centered sinusoid has magnitude windowLength / 4 with a periodic Hann window.
const fullScaleTonePower = (windowLength / 4) ** 2;
const spectrogramFloorDb = -80;
const bytesPerMiB = 1024 ** 2;
const maxDenseOutputBytes = 64 * bytesPerMiB;

const recording = document.querySelector<HTMLInputElement>('#recording')!;
const status = document.querySelector<HTMLElement>('#status')!;
const exportButton = document.querySelector<HTMLButtonElement>('#export')!;
const lifetime = new AbortController();
const controller = createController();
const unmount = mountSpectrogram(
  document.querySelector<HTMLElement>('#plot')!,
  controller,
  {
    selectionMode: 'time-frequency',
    onError: showError,
  },
);
const analyze = createWorkerAnalysisExecutor({
  output: 'power',
  stft: {
    fftSize: windowLength,
    windowLength,
    hopSize,
    window: 'hann-periodic',
    precision: 'float32',
  },
  decibels: { reference: fullScaleTonePower, floorDb: spectrogramFloorDb },
  execution: { maxOutputBytes: maxDenseOutputBytes },
});
let audioContext: AudioContext | undefined;

function showError(error: unknown) {
  status.textContent = error instanceof Error ? error.message : String(error);
}

function updateExportButton() {
  const { analysis, selections } = controller.getSnapshot();
  exportButton.disabled =
    recording.disabled || analysis.status !== 'ready' || !selections.length;
}

const unsubscribe = controller.subscribe(updateExportButton);

async function openFile(file: File) {
  recording.disabled = true;
  updateExportButton();
  status.textContent = `Decoding ${file.name}`;

  try {
    audioContext ??= new AudioContext();
    const bytes = await file.arrayBuffer();
    if (lifetime.signal.aborted) return;

    // Use the same content-based source ID as the playgrounds for JSON-LD interchange.
    const [pcm, digest] = await Promise.all([
      decodeAudio(bytes, audioContext),
      crypto.subtle.digest('SHA-256', bytes),
    ]);
    if (lifetime.signal.aborted) return;

    const hex = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    controller.setSource(pcm, `urn:spectral:playground:sha256:${hex}`);
    status.textContent = `Analyzing ${file.name}`;
    const result = await controller.analyze(analyze);
    if (result && !lifetime.signal.aborted) status.textContent = `Ready · ${file.name}`;
  } catch (error) {
    if (!lifetime.signal.aborted) showError(error);
  } finally {
    if (!lifetime.signal.aborted) {
      recording.disabled = false;
      updateExportButton();
    }
  }
}

function exportSelection() {
  const { sourceId, selections, channelIndex } = controller.getSnapshot();
  const selection = selections.at(-1);
  if (!sourceId || !selection) return;

  const annotation = createAnnotation({
    source: sourceId,
    region: annotationRegionFromSelection(
      selection,
      selection.frequencyHz ? channelIndex : undefined,
    ),
  });
  const json = JSON.stringify(exportWebAnnotation(annotation), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/ld+json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'selection.jsonld';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function dispose() {
  if (lifetime.signal.aborted) return;

  lifetime.abort();
  unsubscribe();
  unmount();
  controller.dispose();
  void audioContext?.close().catch(() => undefined);
}

recording.addEventListener(
  'change',
  () => {
    const file = recording.files?.[0];
    recording.value = '';
    if (file) void openFile(file);
  },
  { signal: lifetime.signal },
);
exportButton.addEventListener('click', exportSelection, { signal: lifetime.signal });
window.addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) dispose();
  },
  { signal: lifetime.signal },
);
import.meta.hot?.dispose(dispose);
