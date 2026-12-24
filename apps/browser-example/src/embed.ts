import {
  createBrowserSession,
  mountPlayer,
  mountSpectrogram,
  mountWaveform,
} from '@spectrals/browser';
import '@spectrals/browser/styles.css';

const session = createBrowserSession();
const lifetime = new AbortController();
const { signal } = lifetime;
const recording = document.querySelector<HTMLInputElement>('#recording')!;
const urlForm = document.querySelector<HTMLFormElement>('#open-url')!;
const audioUrl = document.querySelector<HTMLInputElement>('#audio-url')!;
const status = document.querySelector<HTMLElement>('#status')!;

function recordingStatus(): string {
  const { fileName, isOpening, error } = session.getSnapshot();
  if (error) return error;
  if (isOpening) return 'Opening audio';

  const playerError = session.player.getSnapshot().sourceError;
  if (playerError) {
    return playerError.code === MediaError.MEDIA_ERR_DECODE
      ? 'The browser could not decode this audio.'
      : 'The browser could not play this audio source.';
  }

  const { analysis } = session.controller.getSnapshot();
  if (analysis.status === 'error') {
    return analysis.error instanceof Error
      ? analysis.error.message
      : 'Could not analyze audio.';
  }

  return fileName ? `Opened ${fileName}` : 'Choose an audio file or URL.';
}

function showStatus(): void {
  const next = recordingStatus();
  if (status.textContent !== next) status.textContent = next;
}

const unsubscribe = session.subscribe(showStatus);
const unsubscribeAnalysis = session.controller.subscribe(showStatus);
const unsubscribePlayer = session.player.subscribe(showStatus);

const unmountTools = Object.entries({
  player: mountPlayer,
  waveform: mountWaveform,
  spectrogram: mountSpectrogram,
}).map(([name, mount]) => {
  const toggle = document.querySelector<HTMLInputElement>(`#tools [name="${name}"]`)!;
  const host = document.getElementById(name)!;
  let unmount: (() => void) | undefined;

  function update(): void {
    if (toggle.checked) unmount ??= mount(host, session);
    else {
      unmount?.();
      unmount = undefined;
    }
  }

  toggle.addEventListener('change', update, { signal });
  update();
  return () => unmount?.();
});

recording.addEventListener(
  'change',
  () => {
    const file = recording.files?.[0];
    recording.value = '';
    if (file) void session.setSource(file);
  },
  { signal },
);
urlForm.addEventListener(
  'submit',
  (event) => {
    event.preventDefault();
    void session.setSource(audioUrl.value);
  },
  { signal },
);

function dispose(): void {
  if (signal.aborted) return;

  lifetime.abort();
  unsubscribe();
  unsubscribeAnalysis();
  unsubscribePlayer();
  for (const unmount of unmountTools) unmount();

  session.dispose();
}

window.addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) dispose();
  },
  { signal },
);
import.meta.hot?.dispose(dispose);
