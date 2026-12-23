import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import audioFixtures from '../../validation/audio/manifest.json' with { type: 'json' };

const origin = 'http://spectral.test';

for (const recording of audioFixtures.recordings) {
  test(`decodes ${recording.id} at its native rate within one PCM16 step`, async ({ page }) => {
    const url = `/real-audio/${recording.file}`;
    const path = fileURLToPath(new URL(`../../validation/audio/${recording.file}`, import.meta.url));
    await page.route(`${origin}${url}`, (route) => route.fulfill({ contentType: 'audio/wav', path }));

    const decoded = await page.evaluate(
      async ({ url, sampleRate, channelCount }) => {
        const audioModuleUrl = '/audio-file.js';
        const { decodeAudio, parseAudioMetadata } = (await import(
          audioModuleUrl
        )) as typeof import('../../packages/audio-file/src/index.js');
        const bytes = await (await fetch(url)).arrayBuffer();
        const metadata = parseAudioMetadata(bytes);
        const pcm = await decodeAudio(bytes, new OfflineAudioContext(channelCount, 1, sampleRate));

        // The committed excerpts have a canonical PCM16 WAV header and interleaved sample data.
        const headerLength = 44;
        const bytesPerSample = 2;
        const pcm16Scale = 32768;
        const view = new DataView(bytes);
        const matchesCanonicalHeader = String.fromCharCode(...new Uint8Array(bytes, 36, 4)) === 'data';
        const encodedFrameCount = (bytes.byteLength - headerLength) / (channelCount * bytesPerSample);
        let maxSampleError = 0;

        for (const [channelIndex, channel] of pcm.channels.entries()) {
          for (let frame = 0; frame < channel.length; frame++) {
            const sampleIndex = frame * channelCount + channelIndex;
            const expected = view.getInt16(headerLength + sampleIndex * bytesPerSample, true) / pcm16Scale;
            maxSampleError = Math.max(maxSampleError, Math.abs(channel[frame] - expected));
          }
        }

        return {
          metadata,
          sampleRate: pcm.sampleRate,
          frameCount: pcm.frameCount,
          channelCount: pcm.channels.length,
          matchesCanonicalHeader,
          encodedFrameCount,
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
    expect(decoded.matchesCanonicalHeader).toBe(true);
    expect(decoded.encodedFrameCount).toBe(recording.frameCount);
    // Browser PCM-to-float conversion may use a different rounding or scaling convention.
    expect(decoded.maxSampleError).toBeLessThanOrEqual(1 / 32768);
  });
}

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
      body: '<!doctype html><script type="importmap">{"imports":{"@spectral/core":"/core.js","@spectral/visualization":"/visualization.js"}}</script>',
    }),
  );

  for (const name of ['core', 'audio-file', 'visualization']) {
    const path = fileURLToPath(new URL(`../../packages/${name}/dist/index.js`, import.meta.url));
    await page.route(`${origin}/${name}.js`, (route) => route.fulfill({ contentType: 'text/javascript', path }));
  }

  await page.route(`${origin}/stereo.wav`, (route) => route.fulfill({ contentType: 'audio/wav', body: stereoWav() }));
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
  test(`decodes ${fileFormat} and analyzes PCM at the decoded rate`, async ({ page }) => {
    const result = await page.evaluate(async (file) => {
      const audioModuleUrl = '/audio-file.js';
      const coreModuleUrl = '/core.js';
      const visualizationModuleUrl = '/visualization.js';
      const { createPcmSource, decodeAudio, getBrowserAudioCapabilities, parseAudioMetadata } = (await import(
        audioModuleUrl
      )) as typeof import('../../packages/audio-file/src/index.js');
      const {
        decibelSpectrogram,
        magnitudeSpectrogram,
        melSpectrogram,
        mfcc,
        powerSpectrogram,
        rmsEnergy,
        spectralBandwidth,
        spectralCentroid,
        spectralFlux,
        spectralRolloff,
        stft,
      } = (await import(coreModuleUrl)) as typeof import('../../packages/core/src/index.js');
      const {
        createSpectrogramModel,
        createViewportModel,
        createIntensityMapper,
        createDecibelRange,
        createColorMap,
        lookupColorIndex,
      } = (await import(visualizationModuleUrl)) as typeof import('../../packages/visualization/src/index.js');
      const bytes = await (await fetch(file)).arrayBuffer();
      const metadata = parseAudioMetadata(bytes);
      const capabilities = getBrowserAudioCapabilities();
      const context = new OfflineAudioContext(2, 1, 48_000);
      const pcm = await decodeAudio(bytes, context);
      const chunk = await createPcmSource(pcm).read(0, 4);
      const sourceReadMatches =
        chunk.frameCount === 4 &&
        chunk.channels.length === pcm.channels.length &&
        chunk.channels.every((channel, i) => channel.every((value, j) => value === pcm.channels[i][j]));
      const spectrum = stft(pcm, {
        fftSize: 1024,
        windowLength: 1024,
        hopSize: 1024,
        window: 'hann-periodic',
        precision: 'float32',
      });
      const magnitude = magnitudeSpectrogram(spectrum);
      const power = powerSpectrogram(spectrum);
      const decibelOptions = { reference: 1, floorDb: -120 };
      const magnitudeDb = decibelSpectrogram(magnitude, decibelOptions);
      const powerDb = decibelSpectrogram(power, decibelOptions);
      const mel = melSpectrogram(power, {
        bandCount: 40,
        minFrequency: 20,
        maxFrequency: 8000,
        scale: 'slaney',
        normalization: 'none',
      });
      const melDb = decibelSpectrogram(mel, decibelOptions);
      const features = mfcc(melDb, { coefficientCount: 13 });
      const melBandCount = melDb.shape.binCount;
      const expectedC0 = melDb.channels.map((channel) => {
        const frame = channel.subarray(2 * melBandCount, 3 * melBandCount);
        const sum = frame.reduce((total, value) => total + value, 0);
        return Math.fround(sum / Math.sqrt(melBandCount));
      });
      const centroid = spectralCentroid(magnitude);
      const bandwidth = spectralBandwidth(magnitude);
      const rolloff = spectralRolloff(power, { fraction: 0.85 });
      const flux = spectralFlux(magnitude);
      const rms = rmsEnergy(pcm, { windowLength: 1024, hopSize: 1024, precision: 'float32' });
      const acousticFeatures = [centroid, bandwidth, rolloff, flux, rms];
      const expectedRms = pcm.channels.map((channel) => {
        const frame = channel.subarray(2048, 3072);
        const sumSquares = frame.reduce((total, sample) => total + sample * sample, 0);
        return Math.sqrt(sumSquares / 1024);
      });

      function peaks(spectrogram: typeof magnitude | typeof power | typeof magnitudeDb | typeof mel | typeof melDb) {
        // MP3 startup samples can contain encoder and decoder delay.
        const { binCount } = spectrogram.shape;
        const frameOffset = 2 * binCount;
        const frequencyAxis = spectrogram.axes.frequency;

        return spectrogram.channels.map((values) => {
          let peakBin = 0;

          for (let bin = 1; bin < binCount; bin++) {
            if (values[frameOffset + bin] > values[frameOffset + peakBin]) {
              peakBin = bin;
            }
          }

          const frequency =
            'values' in frequencyAxis
              ? frequencyAxis.values[peakBin]
              : frequencyAxis.start + peakBin * frequencyAxis.step;
          return { bin: peakBin, frequency, value: values[frameOffset + peakBin] };
        });
      }

      // Simulate a custom visual's cursor readout using only the shared public coordinate and data APIs.
      function inspect(spectrogram: typeof magnitudeDb | typeof melDb) {
        const model = createSpectrogramModel(spectrogram);
        const viewportModel =
          spectrogram.transform === 'stft'
            ? createViewportModel(model, {
                frequencyScale: 'log',
                frequencyBounds: { min: 20, max: model.frequency.extent!.max },
              })!
            : createViewportModel(model, { frequencyScale: { kind: 'mel', convention: 'slaney' } })!;

        const frame = model.time.cellBounds(2);
        const seconds = frame.min + (frame.max - frame.min) / 2;
        const timeExtent = viewportModel.bounds.timeSeconds;
        const timeAnchor = (seconds - timeExtent.min) / (timeExtent.max - timeExtent.min);
        const zoomed = viewportModel.zoom(viewportModel.bounds, {
          time: { factor: 2, anchor: timeAnchor },
          frequency: { factor: 2, anchor: spectrogram.transform === 'stft' ? 0.55 : 0.25 },
        });
        const viewport = viewportModel.pan(zoomed, { time: 0.05, frequency: 0.05 });
        const scales = viewportModel.scales(viewport, {
          time: { start: 0, end: 640 },
          frequency: { start: 480, end: 0 },
        });
        const visible = viewportModel.visibleRanges(viewport);
        const cursorSeconds = scales.time.fromPosition(scales.time.toPosition(seconds));
        const peakValues = peaks(spectrogram);
        const clamped = viewportModel.pan(viewport, { time: 100, frequency: 100 });

        return {
          borrowed: model.result === spectrogram,
          channelCount: model.channelCount,
          timeSeconds: model.time.coordinateAt(2),
          endTimeExcluded: model.time.indexAt(model.time.extent!.max) === undefined,
          lastFrequencyIncluded: model.frequency.indexAt(model.frequency.extent!.max) === model.frequency.count - 1,
          viewport,
          bounds: viewportModel.bounds,
          visible,
          clamped,
          cursorInView:
            scales.time.toPosition(seconds) >= 0 &&
            scales.time.toPosition(seconds) <= 640 &&
            peakValues.every((peak) => {
              const position = scales.frequency.toPosition(peak.frequency);
              return position >= 0 && position <= 480;
            }),
          readouts: peakValues.map((peak, channelIndex) => {
            const cursorHz = scales.frequency.fromPosition(scales.frequency.toPosition(peak.frequency));
            return model.query(channelIndex, cursorSeconds, cursorHz);
          }),
        };
      }

      // Use one display range and one texture-sized lookup table for all scalar sources and channels.
      const displayRange = createDecibelRange(60, 80);
      const storedIntensity = createIntensityMapper({ mode: 'stored', range: displayRange });
      const colorMap = createColorMap('viridis');
      const paletteSize = 256;
      const rgbaChannels = 4;
      const lookupTable = colorMap.createLookupTable(paletteSize);

      function colorPeaks(
        source: typeof magnitude | typeof power | typeof mel,
        converted: typeof magnitudeDb | typeof powerDb | typeof melDb,
      ) {
        const rawIntensity = createIntensityMapper({
          mode: 'decibels',
          sourceQuantity: source.quantity,
          reference: decibelOptions.reference,
          range: displayRange,
        });

        return peaks(converted).map((peak, channelIndex) => {
          const value = source.channels[channelIndex][2 * source.shape.binCount + peak.bin];
          const intensity = storedIntensity.toIntensity(peak.value);
          const paletteIndex = lookupColorIndex(intensity, paletteSize);
          const offset = paletteIndex * rgbaChannels;

          return {
            intensity,
            rawIntensity: rawIntensity.toIntensity(value),
            paletteIndex,
            color: Array.from(lookupTable.subarray(offset, offset + rgbaChannels)),
            sampledColor: colorMap.sample(paletteIndex / (paletteSize - 1)),
          };
        });
      }

      return {
        metadata,
        capabilities,
        sourceReadMatches,
        pcmRate: pcm.sampleRate,
        magnitudePeaks: peaks(magnitude).map(({ frequency }) => frequency),
        powerPeaks: peaks(power).map(({ frequency }) => frequency),
        magnitudeDbPeaks: peaks(magnitudeDb),
        powerDbPeaks: peaks(powerDb),
        melPeaks: peaks(mel),
        melDbPeaks: peaks(melDb),
        melFilterPoints: Array.from(mel.filterPointsHz),
        melFrameCount: mel.shape.frameCount,
        melTimeAxis: mel.axes.time,
        mfccShape: features.shape,
        mfccAxes: features.axes,
        mfccC0: features.channels.map((channel) => channel[2 * features.shape.coefficientCount]),
        expectedC0,
        mfccAllFinite: features.channels.every((channel) => channel.every(Number.isFinite)),
        acousticShapes: acousticFeatures.map((feature) => feature.shape),
        acousticTimeAxes: acousticFeatures.map((feature) => feature.axes.time),
        acousticAllFinite: acousticFeatures.every((feature) =>
          feature.channels.every((channel) => channel.every(Number.isFinite)),
        ),
        centroidAtFrame: centroid.channels.map((channel) => channel[2]),
        bandwidthAtFrame: bandwidth.channels.map((channel) => channel[2]),
        rolloffAtFrame: rolloff.channels.map((channel) => channel[2]),
        fluxAtFirstFrame: flux.channels.map((channel) => channel[0]),
        rmsAtFrame: rms.channels.map((channel) => channel[2]),
        expectedRms,
        visualization: [inspect(magnitudeDb), inspect(melDb)],
        colorMapping: {
          range: displayRange,
          lowestColor: colorMap.sample(storedIntensity.toIntensity(displayRange.min)),
          highestColor: colorMap.sample(storedIntensity.toIntensity(displayRange.max)),
          peaks: [colorPeaks(magnitude, magnitudeDb), colorPeaks(power, powerDb), colorPeaks(mel, melDb)],
        },
        encodedFormatAfterDecode: parseAudioMetadata(bytes).format,
      };
    }, url);

    expect(result.capabilities.webAudio).toBe(true);
    expect(result.sourceReadMatches).toBe(true);
    expect(result.metadata).toMatchObject({
      format: fileFormat,
      sampleRate: 44_100,
      channelCount: expectedPeaks.length,
    });
    expect(result.pcmRate).toBe(48_000);
    expect(result.magnitudePeaks).toEqual(expectedPeaks);
    expect(result.powerPeaks).toEqual(expectedPeaks);
    expect(result.magnitudeDbPeaks.map(({ frequency }) => frequency)).toEqual(expectedPeaks);
    expect(result.powerDbPeaks.map(({ frequency }) => frequency)).toEqual(expectedPeaks);

    for (const [channel, peak] of result.magnitudeDbPeaks.entries()) {
      expect(peak.value).toBeGreaterThan(0);
      expect(peak.value).toBeCloseTo(result.powerDbPeaks[channel].value, 4);
    }

    expect(result.melPeaks).toHaveLength(expectedPeaks.length);

    for (const [channel, peak] of result.melPeaks.entries()) {
      const expectedFrequency = expectedPeaks[channel];
      expect(expectedFrequency).toBeGreaterThanOrEqual(result.melFilterPoints[peak.bin]);
      expect(expectedFrequency).toBeLessThanOrEqual(result.melFilterPoints[peak.bin + 2]);
      expect(peak.frequency).toBe(result.melFilterPoints[peak.bin + 1]);
      expect(result.melDbPeaks[channel].bin).toBe(peak.bin);
    }

    expect(result.mfccShape).toEqual({ frameCount: result.melFrameCount, coefficientCount: 13 });
    expect(result.mfccAxes.time).toEqual(result.melTimeAxis);
    expect(result.mfccAxes.coefficient).toEqual({ start: 0, step: 1, unit: 'index' });
    expect(result.mfccAllFinite).toBe(true);
    expect(result.mfccC0).toHaveLength(expectedPeaks.length);

    for (const [channel, c0] of result.mfccC0.entries()) {
      expect(c0).toBeCloseTo(result.expectedC0[channel], 3);
    }

    expect(result.acousticAllFinite).toBe(true);

    for (const shape of result.acousticShapes) {
      expect(shape).toEqual({ frameCount: result.melFrameCount });
    }

    for (const timeAxis of result.acousticTimeAxes) {
      expect(timeAxis).toEqual(result.melTimeAxis);
    }

    expect(result.centroidAtFrame).toHaveLength(expectedPeaks.length);

    for (const [channel, frequency] of expectedPeaks.entries()) {
      expect(Math.abs(result.centroidAtFrame[channel] - frequency)).toBeLessThan(250);
      expect(result.bandwidthAtFrame[channel]).toBeGreaterThan(0);
      expect(Math.abs(result.rolloffAtFrame[channel] - frequency)).toBeLessThanOrEqual((2 * 48_000) / 1024);
      expect(result.fluxAtFirstFrame[channel]).toBe(0);
      expect(result.rmsAtFrame[channel]).toBeGreaterThan(0);
      expect(result.rmsAtFrame[channel]).toBeCloseTo(result.expectedRms[channel], 5);
    }

    for (const [index, visualization] of result.visualization.entries()) {
      expect(visualization.borrowed).toBe(true);
      expect(visualization.channelCount).toBe(expectedPeaks.length);
      expect(visualization.endTimeExcluded).toBe(true);
      expect(visualization.lastFrequencyIncluded).toBe(true);
      expect(visualization.cursorInView).toBe(true);
      expect(visualization.viewport.timeSeconds.max - visualization.viewport.timeSeconds.min).toBeCloseTo(
        (visualization.bounds.timeSeconds.max - visualization.bounds.timeSeconds.min) / 2,
        10,
      );
      expect(visualization.clamped.timeSeconds.max).toBe(visualization.bounds.timeSeconds.max);
      expect(visualization.clamped.frequencyHz.max).toBe(visualization.bounds.frequencyHz.max);
      expect(visualization.visible.frames.start).toBeLessThanOrEqual(2);
      expect(visualization.visible.frames.endExclusive).toBeGreaterThan(2);

      const expected = index === 0 ? result.magnitudeDbPeaks : result.melDbPeaks;
      for (const peak of expected) {
        expect(visualization.visible.bins.start).toBeLessThanOrEqual(peak.bin);
        expect(visualization.visible.bins.endExclusive).toBeGreaterThan(peak.bin);
      }

      expect(visualization.readouts).toEqual(
        expected.map((peak, channelIndex) => ({
          channelIndex,
          frameIndex: 2,
          binIndex: peak.bin,
          timeSeconds: visualization.timeSeconds,
          frequencyHz: peak.frequency,
          value: peak.value,
        })),
      );
    }

    expect(result.colorMapping.range).toEqual({ min: -20, max: 60 });
    expect(result.colorMapping.lowestColor).toEqual([68, 1, 84, 255]);
    expect(result.colorMapping.highestColor).toEqual([253, 231, 37, 255]);

    for (const channelPeaks of result.colorMapping.peaks) {
      expect(channelPeaks).toHaveLength(expectedPeaks.length);

      for (const peak of channelPeaks) {
        expect(peak.intensity).toBeGreaterThan(0);
        expect(peak.intensity).toBeLessThanOrEqual(1);
        expect(peak.rawIntensity).toBeCloseTo(peak.intensity, 6);
        expect(peak.paletteIndex).toBe(Math.round(peak.intensity * 255));
        expect(peak.color).toEqual(peak.sampledColor);
      }
    }

    expect(result.encodedFormatAfterDecode).toBe(fileFormat);
  });
}
