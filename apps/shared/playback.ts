import type { PcmSignal } from '@spectral/core';

/** Encode the generated playground sample as a PCM WAV. Uploaded files play their original encoded bytes. */
export function createDemoWave(pcm: PcmSignal): Blob {
  const channelCount = pcm.channels.length;
  const blockAlign = channelCount * 2;
  const dataBytes = pcm.frameCount * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataBytes));
  const identifier = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };

  identifier(0, 'RIFF');
  view.setUint32(4, view.byteLength - 8, true);
  identifier(8, 'WAVE');
  identifier(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, pcm.sampleRate, true);
  view.setUint32(28, pcm.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  identifier(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let frame = 0; frame < pcm.frameCount; frame++) {
    for (let channel = 0; channel < channelCount; channel++) {
      const sample = Math.max(-1, Math.min(1, pcm.channels[channel][frame]));
      view.setInt16(44 + frame * blockAlign + channel * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
    }
  }

  return new Blob([view.buffer], { type: 'audio/wav' });
}

export function formatPlaybackTime(seconds: number | undefined): string {
  if (seconds === undefined) return '—';
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
