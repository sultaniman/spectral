/** Mount native controls and plots that borrow a browser session. */
import {
  clampPlayerSliderValue,
  formatPlayerSeekTime,
  formatPlayerTime,
  getPlayPauseAction,
  getPlayPauseLabel,
  getSeekSliderBounds,
  isPlaybackRangeUnavailable,
  playerControlLabels,
  type PlayerStatus,
} from '@spectrals/player';
import {
  mountSpectrogram as mountSpectrogramViewer,
  mountWaveform as mountWaveformViewer,
} from '@spectrals/viewer';
import type { BrowserSession } from './session.js';

const playbackStatusLabels: Readonly<Record<PlayerStatus, string>> = {
  idle: 'No recording',
  loading: 'Loading playback',
  paused: 'Paused',
  playing: 'Playing',
  ended: 'Playback ended',
  error: 'Audio playback failed',
  disposed: 'Player closed',
};

function playbackStatus(status: PlayerStatus, error: unknown): string {
  if (
    status === 'error' &&
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  )
    return error.message;

  return playbackStatusLabels[status];
}

/** Mount a play button, position slider, and time and status readouts. */
export function mountPlayer(host: HTMLElement, session: BrowserSession): () => void {
  const { player, controller } = session;
  const doc = host.ownerDocument;
  const root = doc.createElement('section');
  root.dataset.spectralComponent = 'browser-player';
  root.setAttribute('aria-label', 'Audio player');

  const playPause = doc.createElement('button');
  playPause.type = 'button';
  playPause.dataset.spectralComponent = 'play-pause-button';
  playPause.dataset.spectralPart = 'root';

  const seek = doc.createElement('input');
  seek.type = 'range';
  seek.min = '0';
  seek.dataset.spectralPart = 'seek';
  seek.setAttribute('aria-label', playerControlLabels.seek);

  const time = doc.createElement('span');
  time.dataset.spectralPart = 'time';
  const status = doc.createElement('span');
  status.dataset.spectralComponent = 'player-status';
  status.setAttribute('role', 'status');
  root.append(playPause, seek, time, status);
  host.append(root);

  const selectedRange = () => controller.getSnapshot().selections.at(-1)?.timeSeconds;
  const update = () => {
    const state = player.getSnapshot();
    const opening = state.source === undefined ? session.getSnapshot() : undefined;
    const range = selectedRange();
    const unavailable = state.disposed || state.source === undefined;
    playPause.disabled =
      unavailable ||
      state.sourceError !== undefined ||
      (!state.playing && isPlaybackRangeUnavailable(range, state.durationSeconds));
    playPause.dataset.spectralState = state.playing ? 'playing' : 'paused';
    const label = getPlayPauseLabel(state.playing, range);
    if (playPause.getAttribute('aria-label') !== label)
      playPause.setAttribute('aria-label', label);
    const buttonText = state.playing ? 'Pause' : 'Play';
    if (playPause.textContent !== buttonText) playPause.textContent = buttonText;

    const bounds = getSeekSliderBounds(state.durationSeconds);
    seek.disabled = unavailable || !bounds.available;
    seek.max = String(bounds.max);
    seek.step = String(bounds.step);
    seek.value = String(clampPlayerSliderValue(state.timeSeconds, bounds.max));
    seek.setAttribute('aria-valuetext', formatPlayerSeekTime(seek.valueAsNumber));

    const clockText = `${formatPlayerTime(state.timeSeconds)} / ${formatPlayerTime(state.durationSeconds)}`;
    if (time.textContent !== clockText) time.textContent = clockText;
    const message = state.disposed
      ? playbackStatusLabels.disposed
      : opening?.isOpening
        ? 'Opening audio'
        : opening?.error ||
          (state.sourceError?.code === MediaError.MEDIA_ERR_DECODE
            ? 'The browser could not decode this audio.'
            : state.sourceError
              ? 'The browser could not play this audio source.'
              : playbackStatus(state.status, state.error));
    status.dataset.spectralState = state.status;
    if (status.textContent !== message) status.textContent = message;
  };

  const lifetime = new AbortController();
  playPause.addEventListener(
    'click',
    () => {
      const state = player.getSnapshot();
      const range = selectedRange();
      const action = getPlayPauseAction(state, range);
      if (action === 'pause') {
        player.pause();
        return;
      }

      const start =
        action === 'play-range' && range ? player.playRange(range) : player.play();
      void start.catch(() => {
        // Transport failures are reported through the player's snapshot.
      });
    },
    { signal: lifetime.signal },
  );
  seek.addEventListener('input', () => player.seek(seek.valueAsNumber), {
    signal: lifetime.signal,
  });

  const unsubscribePlayer = player.subscribe(update);
  const unsubscribeController = controller.subscribe(update);
  const unsubscribeSession = session.subscribe(update);
  update();

  return () => {
    if (lifetime.signal.aborted) return;

    lifetime.abort();
    unsubscribeSession();
    unsubscribeController();
    unsubscribePlayer();
    root.remove();
  };
}

function mountPlot(
  host: HTMLElement,
  session: BrowserSession,
  kind: 'waveform' | 'spectrogram',
): () => void {
  const interaction = { dragMode: 'select', wheelZoom: 'modifier' } as const;
  const disposeViewer =
    kind === 'waveform'
      ? mountWaveformViewer(host, session.controller, interaction)
      : mountSpectrogramViewer(host, session.controller, interaction);
  try {
    const releasePlot = session.attachPlot(kind);
    let mounted = true;
    return () => {
      if (!mounted) return;
      mounted = false;

      try {
        releasePlot();
      } finally {
        disposeViewer();
      }
    };
  } catch (error) {
    disposeViewer();
    throw error;
  }
}

/** Mount a waveform in a sized host. The disposer releases only this plot. */
export function mountWaveform(host: HTMLElement, session: BrowserSession): () => void {
  return mountPlot(host, session, 'waveform');
}

/** Mount a spectrogram in a sized host. The disposer releases this plot's analysis demand. */
export function mountSpectrogram(host: HTMLElement, session: BrowserSession): () => void {
  return mountPlot(host, session, 'spectrogram');
}
