/** Prepare the generated sample for the browser player. */
import type { PcmSignal } from '@spectrals/core';

const chunkHeaderBytes = 8;
const chunkSizeOffset = 4;
const waveHeaderBytes = 12;
const pcmFormatBytes = 16;
const pcmIntegerFormat = 1;
const bytesPerSample = Int16Array.BYTES_PER_ELEMENT;
const bitsPerSample = bytesPerSample * 8;
const negativeSampleScale = 2 ** (bitsPerSample - 1);
const positiveSampleScale = negativeSampleScale - 1;

const formatChunkOffset = waveHeaderBytes;
const formatOffset = formatChunkOffset + chunkHeaderBytes;
const dataChunkOffset = formatOffset + pcmFormatBytes;
const samplesOffset = dataChunkOffset + chunkHeaderBytes;

const channelCountOffset = formatOffset + 2;
const sampleRateOffset = formatOffset + 4;
const byteRateOffset = formatOffset + 8;
const blockAlignOffset = formatOffset + 12;
const bitDepthOffset = formatOffset + 14;

/** Encode the generated playground sample as a PCM WAV. Uploaded files play their original encoded bytes. */
export function createDemoWave(pcm: PcmSignal): Blob {
  const channelCount = pcm.channels.length;
  const blockAlign = channelCount * bytesPerSample;
  const dataBytes = pcm.frameCount * blockAlign;
  const view = new DataView(new ArrayBuffer(samplesOffset + dataBytes));
  const identifier = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++)
      view.setUint8(offset + index, value.charCodeAt(index));
  };

  identifier(0, 'RIFF');
  view.setUint32(chunkSizeOffset, view.byteLength - chunkHeaderBytes, true);
  identifier(chunkHeaderBytes, 'WAVE');

  identifier(formatChunkOffset, 'fmt ');
  view.setUint32(formatChunkOffset + chunkSizeOffset, pcmFormatBytes, true);
  view.setUint16(formatOffset, pcmIntegerFormat, true);
  view.setUint16(channelCountOffset, channelCount, true);
  view.setUint32(sampleRateOffset, pcm.sampleRate, true);
  view.setUint32(byteRateOffset, pcm.sampleRate * blockAlign, true);
  view.setUint16(blockAlignOffset, blockAlign, true);
  view.setUint16(bitDepthOffset, bitsPerSample, true);

  identifier(dataChunkOffset, 'data');
  view.setUint32(dataChunkOffset + chunkSizeOffset, dataBytes, true);

  for (let frame = 0; frame < pcm.frameCount; frame++) {
    for (let channel = 0; channel < channelCount; channel++) {
      const sample = Math.max(-1, Math.min(1, pcm.channels[channel][frame]));
      view.setInt16(
        samplesOffset + frame * blockAlign + channel * bytesPerSample,
        Math.round(sample * (sample < 0 ? negativeSampleScale : positiveSampleScale)),
        true,
      );
    }
  }

  return new Blob([view.buffer], { type: 'audio/wav' });
}
