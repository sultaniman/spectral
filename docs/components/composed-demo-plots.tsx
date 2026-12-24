import { useState } from 'react';
import {
  Checkbox,
  CursorLayer,
  FrequencyAxis,
  LoadingIndicator,
  Playhead,
  Select,
  SelectionLayer,
  SpectrogramRoot,
  SpectrogramSurface,
  TimeAxis,
  WaveformRoot,
  WaveformSurface,
} from '@spectrals/react';
import { createColorMap, createIntensityMapper } from '@spectrals/visualization';

const axes = { reserveSpace: true };
const waveformStyle = { mode: 'signed', gapRatio: 0.18 } as const;
const intensity = createIntensityMapper({ mode: 'stored', range: { min: -60, max: 0 } });
const ice = {
  colorMap: createColorMap([
    { position: 0, color: [9, 15, 30, 255] },
    { position: 0.55, color: [38, 104, 170, 255] },
    { position: 1, color: [228, 251, 255, 255] },
  ]),
  intensity,
};
const magma = { colorMap: createColorMap('magma'), intensity };

export function ComposedDemoPlots({
  pan,
  onError,
}: {
  readonly pan: boolean;
  readonly onError: (error: unknown) => void;
}) {
  const [palette, setPalette] = useState('ice');
  const [showCursor, setShowCursor] = useState(true);
  const dragMode = pan ? 'pan' : 'select';

  return (
    <div className="spectral-demo-composition">
      <div className="spectral-demo-display">
        <label>
          Palette
          <Select
            value={palette}
            onChange={(event) => setPalette(event.currentTarget.value)}
          >
            <option value="ice">Ice</option>
            <option value="magma">Magma</option>
          </Select>
        </label>
        <label>
          <Checkbox
            checked={showCursor}
            onChange={(event) => setShowCursor(event.currentTarget.checked)}
          />
          Show cursor
        </label>
      </div>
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
        display={palette === 'ice' ? ice : magma}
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
