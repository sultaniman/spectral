import {
  CursorLayer,
  FrequencyAxis,
  LoadingIndicator,
  Playhead,
  SelectionLayer,
  SpectrogramRoot,
  SpectrogramSurface,
  TimeAxis,
  WaveformRoot,
  WaveformSurface,
} from '@spectrals/react';
import { createIntensityMapper } from '@spectrals/visualization';

const axes = { reserveSpace: true };
const waveformStyle = { mode: 'signed', gapRatio: 0.18 } as const;
const spectrogramDisplay = {
  intensity: createIntensityMapper({ mode: 'stored', range: { min: -60, max: 0 } }),
};

export function ComposedDemoPlots({
  pan,
  showCursor,
  onError,
}: {
  readonly pan: boolean;
  readonly showCursor: boolean;
  readonly onError: (error: unknown) => void;
}) {
  const dragMode = pan ? 'pan' : 'select';

  return (
    <div className="spectral-demo-composition">
      <WaveformRoot
        aria-label="Waveform"
        className="spectral-demo-plot spectral-demo-overview"
        axes={axes}
        waveformStyle={waveformStyle}
        dragMode={dragMode}
        wheelZoom="modifier"
        onError={onError}
      >
        <WaveformSurface />
        <Playhead />
        {showCursor && <CursorLayer />}
        <SelectionLayer />
        <LoadingIndicator />
      </WaveformRoot>
      <SpectrogramRoot
        aria-label="Spectrogram"
        className="spectral-demo-plot spectral-demo-spectrogram"
        axes={axes}
        display={spectrogramDisplay}
        dragMode={dragMode}
        wheelZoom="modifier"
        onError={onError}
      >
        <SpectrogramSurface />
        <TimeAxis />
        <FrequencyAxis />
        <Playhead />
        {showCursor && <CursorLayer />}
        <SelectionLayer />
        <LoadingIndicator />
      </SpectrogramRoot>
    </div>
  );
}
