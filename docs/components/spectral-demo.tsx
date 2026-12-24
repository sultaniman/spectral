'use client';

import dynamic from 'next/dynamic';
import { useId, useState } from 'react';
import { assetPath } from '../lib/asset-path';

const ActiveDemo = dynamic(
  () => import('./active-demo').then((module) => module.ActiveDemo),
  {
    ssr: false,
    loading: () => (
      <p className="spectral-demo-loading" role="status">
        Starting demo…
      </p>
    ),
  },
);

const titles = {
  waveform: 'Waveform + player',
  spectrogram: 'Spectrogram',
  annotations: 'Annotations',
  composition: 'Waveform + spectrogram + player',
} as const;

export type DemoKind = keyof typeof titles;
const demoWav = assetPath('/samples/quick-brown-fox.wav');
const demoMp3 = assetPath('/samples/quick-brown-fox.mp3');

export function SpectralDemo({
  kind,
  defaultOpen = false,
}: {
  kind: DemoKind;
  defaultOpen?: boolean;
}) {
  const [active, setActive] = useState(defaultOpen);
  const bodyId = useId();

  return (
    <section
      className="not-prose spectral-demo"
      aria-label={`${titles[kind]} demo`}
      data-spectral-theme=""
    >
      <header className="spectral-demo-header">
        <strong>{titles[kind]}</strong>
        <button
          className="spectral-demo-action"
          type="button"
          aria-expanded={active}
          aria-controls={bodyId}
          onClick={() => setActive((open) => !open)}
        >
          {active ? 'Close demo' : 'Try demo'}
        </button>
      </header>
      <div id={bodyId} hidden={!active}>
        {active && <ActiveDemo kind={kind} sampleUrl={demoWav} />}
        <footer className="spectral-demo-footer">
          <details className="spectral-demo-transcript">
            <summary>Sample transcript</summary>
            <p>
              The quick brown fox jumps over the lazy dog. The lazy dog opens one eye,
              then goes back to sleep.
            </p>
          </details>
          <div
            className="spectral-demo-downloads"
            aria-label="Download sample audio"
            role="group"
          >
            <a href={demoWav} download aria-label="Download WAV">
              WAV
            </a>
            <a href={demoMp3} download aria-label="Download MP3">
              MP3
            </a>
          </div>
        </footer>
      </div>
      {!active && (
        <p className="spectral-demo-hint">
          Try it with a speech sample or open your own audio file.
        </p>
      )}
    </section>
  );
}
