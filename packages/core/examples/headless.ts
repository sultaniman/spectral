import { melSpectrogram, powerSpectrogram, stft } from '@spectrals/core';

const sampleRate = 16_000;
const testFrequencyHz = 1_000;
const samples = Float32Array.from({ length: 2_048 }, (_, frame) =>
  Math.sin((2 * Math.PI * testFrequencyHz * frame) / sampleRate),
);

const spectrum = stft(
  {
    channels: [samples],
    frameCount: samples.length,
    sampleRate,
    sampleUnit: null,
    precision: 'float32',
  },
  {
    fftSize: 256,
    windowLength: 256,
    hopSize: 128,
    window: 'hann-periodic',
    precision: 'float32',
  },
);
const power = powerSpectrogram(spectrum);
const mel = melSpectrogram(power, {
  bandCount: 24,
  minFrequency: 0,
  maxFrequency: sampleRate / 2,
  scale: 'slaney',
  normalization: 'slaney',
});

// Channel buffers are frame-major. The first frame occupies the first binCount values.
const firstPowerFrame = power.channels[0].subarray(0, power.shape.binCount);
const firstMelFrame = mel.channels[0].subarray(0, mel.shape.binCount);
const peakBin = firstPowerFrame.indexOf(Math.max(...firstPowerFrame));
const peakBand = firstMelFrame.indexOf(Math.max(...firstMelFrame));

console.log({
  stft: {
    shape: spectrum.shape,
    timeSeconds: spectrum.axes.time.start,
    peakHz: spectrum.axes.frequency.start + peakBin * spectrum.axes.frequency.step,
    coefficient: {
      real: spectrum.channels[0].real[peakBin],
      imaginary: spectrum.channels[0].imaginary[peakBin],
    },
    power: firstPowerFrame[peakBin],
  },
  mel: {
    shape: mel.shape,
    timeSeconds: mel.axes.time.start,
    peakBandCenterHz: mel.axes.frequency.values[peakBand],
    power: firstMelFrame[peakBand],
  },
});
