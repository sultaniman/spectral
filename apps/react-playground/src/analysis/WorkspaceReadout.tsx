import { Button, useSpectralController, useSpectralSelector } from '@spectrals/react';
import { defaultSpectrogramPlan } from '@spectrals/playground-shared/demo-audio';
import { sameSelection, selectReadout } from '@spectrals/playground-shared/workspace';
import inspectorStyles from '@spectrals/playground-shared/inspector.module.css';

/** Display the current cursor and selection values. */
export function WorkspaceReadout() {
  const s = useSpectralSelector(selectReadout, sameSelection);
  const c = useSpectralController();
  const range = s.timeRange;
  const selection = s.selectionPreview ?? s.selections.at(-1);

  return (
    <section
      className={`inspector-section readout-section ${inspectorStyles.inspectorSection}`}
    >
      <div className={`panel-header ${inspectorStyles.panelHeader}`}>
        <h2>Readout</h2>
        <span
          className={`status ${inspectorStyles.status}`}
          data-testid="analysis-status"
          role="status"
        >
          {s.analysis.status}
        </span>
      </div>
      <dl className={`readout ${inspectorStyles.readout}`}>
        {s.tiled && (
          <div data-testid="analysis-mode">
            <dt>Analysis</dt>
            <dd>
              {s.tiled.overviewActive
                ? s.tiled.model.overview
                  ? `Overview · ${s.tiled.model.overview.framesPerBucket} frames/bucket`
                  : 'Preparing overview'
                : `Tiled · ${s.tiled.cachedTiles} cached`}
            </dd>
          </div>
        )}
        <div>
          <dt>Source</dt>
          <dd>{s.sourceDurationSeconds?.toFixed(2) ?? '—'} s</dd>
        </div>
        <div>
          <dt>Viewport</dt>
          <dd data-testid="viewport-readout">
            {range ? `${range.min.toFixed(2)}–${range.max.toFixed(2)} s` : '—'}
          </dd>
        </div>
        <div>
          <dt>Cursor</dt>
          <dd data-testid="cursor-readout">
            {s.cursor
              ? `${s.cursor.timeSeconds.toFixed(2)} s${s.cursor.frequencyHz === undefined ? '' : ` · ${s.cursor.frequencyHz.toFixed(0)} Hz`}`
              : '—'}
          </dd>
        </div>
        <div>
          <dt>Selection</dt>
          <dd data-testid="selection-readout">
            {selection
              ? `${selection.timeSeconds.min.toFixed(2)}–${selection.timeSeconds.max.toFixed(2)} s${selection.frequencyHz ? ` · ${selection.frequencyHz.min.toFixed(0)}–${selection.frequencyHz.max.toFixed(0)} Hz` : ''}`
              : '—'}
          </dd>
        </div>
      </dl>
      <Button
        className={`clear-selection ${inspectorStyles.clearSelection}`}
        disabled={!selection}
        onClick={() => c.updateSelection({ type: 'clear' })}
      >
        Clear selection
      </Button>
      {s.tiled?.limited && (
        <p className="hint">
          {s.tiled.overviewActive
            ? s.tiled.model.overview
              ? 'Peak overview of the recording. Zoom in for full analysis resolution.'
              : 'Preparing the full recording overview'
            : 'This view exceeds the tile cache. Zoom in or pan to inspect another region.'}
        </p>
      )}
      <div className={`transform-meta ${inspectorStyles.transformMeta}`}>
        <span>FFT {defaultSpectrogramPlan.stft.fftSize}</span>
        <span>Hop {defaultSpectrogramPlan.stft.hopSize}</span>
        <span>Hann</span>
      </div>
    </section>
  );
}
