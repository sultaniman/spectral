/** Test fixtures for player fake audio behavior. */

import { vi } from 'vitest';

export class FakeAudio extends EventTarget {
  src = '';
  preload = '';
  duration = Number.NaN;
  readyState = 0;
  currentTime = 0;
  paused = true;
  ended = false;
  seeking = false;
  volume = 1;
  muted = false;
  playbackRate = 1;
  defaultPlaybackRate = 1;
  loop = false;
  error: MediaError | null = null;

  play = vi.fn(async () => {
    this.paused = false;
    this.dispatchEvent(new Event('play'));
  });

  pause = vi.fn(() => {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  });

  load = vi.fn(() => {
    this.duration = Number.NaN;
    this.readyState = 0;
    this.currentTime = 0;
    this.ended = false;
    this.error = null;
    this.dispatchEvent(new Event('emptied'));
  });

  removeAttribute = vi.fn((name: string) => {
    if (name === 'src') this.src = '';
  });

  metadata(duration: number) {
    this.readyState = 4;
    this.duration = duration;
    this.dispatchEvent(new Event('loadedmetadata'));
  }
}
