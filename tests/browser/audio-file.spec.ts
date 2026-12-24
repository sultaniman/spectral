/** Verify browser decoding, metadata, channel order, and analysis against committed audio fixtures. */

import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import audioFixtures from '../../validation/audio/manifest.json' with { type: 'json' };

const origin = 'http://spectral.test';

for (const recording of audioFixtures.recordings) {
  test(`decodes ${recording.id} at its native rate within one PCM16 step`, async ({
    page,
  }) => {
    const url = `/real-audio/${recording.file}`;
    const path = fileURLToPath(
      new URL(`../../validation/audio/${recording.file}`, import.meta.url),
    );
    await page.route(`${origin}${url}`, (route) =>
      route.fulfill({ contentType: 'audio/wav', path }),
    );

    const decoded = await page.evaluate(
      async ({ url, sampleRate, channelCount }) => {
        const audioModuleUrl = '/audio-file.js';
        const { decodeAudio, parseAudioMetadata } = (await import(
          audioModuleUrl
        )) as typeof import('../../packages/audio-file/src/index.js');
        const bytes = await (await fetch(url)).arrayBuffer();
        const metadata = parseAudioMetadata(bytes);
        const pcm = await decodeAudio(
          bytes,
          new OfflineAudioContext(channelCount, 1, sampleRate),
        );

        // The committed excerpts have a canonical PCM16 WAV header and interleaved sample data.
        const headerLength = 44;
        const bytesPerSample = 2;
        const pcm16Scale = 32768;
        const view = new DataView(bytes);
        if (String.fromCharCode(...new Uint8Array(bytes, 36, 4)) !== 'data') {
          throw new Error('Expected the canonical PCM16 fixture header');
        }
        let maxSampleError = 0;

        for (const [channelIndex, channel] of pcm.channels.entries()) {
          for (let frame = 0; frame < channel.length; frame++) {
            const sampleIndex = frame * channelCount + channelIndex;
            const expected =
              view.getInt16(headerLength + sampleIndex * bytesPerSample, true) /
              pcm16Scale;
            maxSampleError = Math.max(
              maxSampleError,
              Math.abs(channel[frame] - expected),
            );
          }
        }

        return {
          metadata,
          sampleRate: pcm.sampleRate,
          frameCount: pcm.frameCount,
          channelCount: pcm.channels.length,
          maxSampleError,
        };
      },
      { url, sampleRate: recording.sampleRate, channelCount: recording.channelCount },
    );

    expect(decoded.metadata).toMatchObject({
      format: 'wav',
      codec: 'pcm-integer',
      bitDepth: 16,
      sampleRate: recording.sampleRate,
      channelCount: recording.channelCount,
      durationSeconds: recording.frameCount / recording.sampleRate,
    });
    expect(decoded.sampleRate).toBe(recording.sampleRate);
    expect(decoded.frameCount).toBe(recording.frameCount);
    expect(decoded.channelCount).toBe(recording.channelCount);
    // Browser PCM-to-float conversion may use a different rounding or scaling convention.
    expect(decoded.maxSampleError).toBeLessThanOrEqual(1 / 32768);
  });
}

/** Generate stereo PCM16 bytes with distinct test frequencies in each channel. */
function stereoWav(): Buffer {
  const sampleRate = 44_100;
  const frameCount = 4_410;
  const bytesPerFrame = 4;
  const headerSize = 44;
  const dataSize = frameCount * bytesPerFrame;
  const bytes = Buffer.alloc(headerSize + dataSize);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(2, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * bytesPerFrame, 28);
  bytes.writeUInt16LE(bytesPerFrame, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(dataSize, 40);

  for (let frame = 0; frame < frameCount; frame++) {
    const frameOffset = headerSize + frame * bytesPerFrame;
    const angle = (2 * Math.PI * frame) / sampleRate;
    const left = Math.round(15_000 * Math.sin(750 * angle));
    const right = Math.round(15_000 * Math.sin(1500 * angle));
    bytes.writeInt16LE(left, frameOffset);
    bytes.writeInt16LE(right, frameOffset + 2);
  }

  return bytes;
}

test.beforeEach(async ({ page }) => {
  await page.route(`${origin}/`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script type="importmap">{"imports":{"@spectrals/core":"/core.js"}}</script>',
    }),
  );

  for (const name of ['core', 'audio-file']) {
    const path = fileURLToPath(
      new URL(`../../packages/${name}/dist/index.js`, import.meta.url),
    );
    await page.route(`${origin}/${name}.js`, (route) =>
      route.fulfill({ contentType: 'text/javascript', path }),
    );
  }

  await page.route(`${origin}/stereo.wav`, (route) =>
    route.fulfill({ contentType: 'audio/wav', body: stereoWav() }),
  );
  await page.route(`${origin}/tone.mp3`, (route) =>
    route.fulfill({
      contentType: 'audio/mpeg',
      path: fileURLToPath(new URL('./fixtures/750hz.mp3', import.meta.url)),
    }),
  );
  await page.goto(`${origin}/`);
});

for (const { url, fileFormat, expectedPeaks } of [
  { url: '/stereo.wav', fileFormat: 'wav', expectedPeaks: [750, 1500] },
  { url: '/tone.mp3', fileFormat: 'mp3', expectedPeaks: [750] },
]) {
  test(`decodes ${fileFormat} and preserves spectral frequencies at the decoded rate`, async ({
    page,
  }) => {
    const result = await page.evaluate(async (file) => {
      const audioModuleUrl = '/audio-file.js';
      const coreModuleUrl = '/core.js';
      const {
        createPcmSource,
        decodeAudio,
        getBrowserAudioCapabilities,
        parseAudioMetadata,
      } = (await import(
        audioModuleUrl
      )) as typeof import('../../packages/audio-file/src/index.js');
      const { powerSpectrogram, stft } = (await import(
        coreModuleUrl
      )) as typeof import('../../packages/core/src/index.js');
      const bytes = await (await fetch(file)).arrayBuffer();
      const metadata = parseAudioMetadata(bytes);
      const context = new OfflineAudioContext(2, 1, 48_000);
      const pcm = await decodeAudio(bytes, context);
      const chunk = await createPcmSource(pcm).read(0, 4);
      const power = powerSpectrogram(
        stft(pcm, {
          fftSize: 1024,
          windowLength: 1024,
          hopSize: 1024,
          window: 'hann-periodic',
          precision: 'float32',
        }),
      );
      const { binCount } = power.shape;
      // Skip MP3 startup samples, which may contain encoder and decoder delay.
      const frameOffset = 2 * binCount;
      const peaks = power.channels.map((channel) => {
        let peakBin = 0;
        for (let bin = 1; bin < binCount; bin++) {
          if (channel[frameOffset + bin] > channel[frameOffset + peakBin]) peakBin = bin;
        }
        return power.axes.frequency.start + peakBin * power.axes.frequency.step;
      });

      return {
        metadata,
        webAudio: getBrowserAudioCapabilities().webAudio,
        pcmRate: pcm.sampleRate,
        sourceReadMatches:
          chunk.frameCount === 4 &&
          chunk.channels.length === pcm.channels.length &&
          chunk.channels.every((channel, i) =>
            channel.every((value, j) => value === pcm.channels[i][j]),
          ),
        peaks,
        encodedFormatAfterDecode: parseAudioMetadata(bytes).format,
      };
    }, url);

    expect(result.webAudio).toBe(true);
    expect(result.metadata).toMatchObject({
      format: fileFormat,
      sampleRate: 44_100,
      channelCount: expectedPeaks.length,
    });
    expect(result.pcmRate).toBe(48_000);
    expect(result.sourceReadMatches).toBe(true);
    expect(result.peaks).toEqual(expectedPeaks);
    expect(result.encodedFormatAfterDecode).toBe(fileFormat);
  });
}
