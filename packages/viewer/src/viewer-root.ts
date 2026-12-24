/** Creates the DOM and SVG anatomy shared by viewer compositions. */

import type { PlotKind } from './plot.js';

const ns = 'http://www.w3.org/2000/svg';

/** Axis labels and ticks are visible by default. Hidden axes release their gutters. */
export interface PlotAxisVisibility {
  readonly time?: boolean;
  readonly vertical?: boolean;
  /** Retain both axis gutters to align plots with independently visible axes. */
  readonly reserveSpace?: boolean;
}

/** Independently mounted visual parts. Axis and overlay containers belong to the root. */
export type ViewerPart =
  | 'surface'
  | 'time-axis'
  | 'vertical-axis'
  | 'playhead'
  | 'cursor'
  | 'selection'
  | 'annotations'
  | 'loading';

/** Build the compatibility viewer anatomy. The caller owns removal. */
export function createViewerRoot(host: HTMLElement, kind: PlotKind) {
  const doc = host.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'spectral-viewer';
  root.dataset.spectralComponent = `${kind}-viewer`;
  root.dataset.spectralPart = 'root';
  Object.assign(root.style, { position: 'relative', width: '100%', height: '100%' });
  const plot = doc.createElement('div');
  plot.className = 'spectral-plot';
  plot.dataset.spectralComponent = `${kind}-viewer`;
  plot.dataset.spectralPart = 'plot';
  Object.assign(plot.style, { position: 'absolute', touchAction: 'none' });
  const surface =
    kind === 'spectrogram' ? doc.createElement('canvas') : doc.createElementNS(ns, 'svg');
  surface.setAttribute(
    'class',
    kind === 'spectrogram' ? 'spectral-spectrogram-canvas' : 'spectral-waveform-svg',
  );
  surface.setAttribute('data-spectral-component', `${kind}-viewer`);
  surface.setAttribute('data-spectral-part', 'surface');
  surface.setAttribute('role', 'img');
  surface.setAttribute('aria-label', kind === 'spectrogram' ? 'Spectrogram' : 'Waveform');
  Object.assign(surface.style, { display: 'block', width: '100%', height: '100%' });
  const loading = doc.createElement('span');
  loading.dataset.spectralComponent = `${kind}-viewer`;
  loading.dataset.spectralPart = 'loading';
  loading.textContent = kind === 'waveform' ? 'Preparing waveform' : 'Analyzing audio';
  loading.hidden = true;
  loading.setAttribute('aria-hidden', 'true');
  Object.assign(loading.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
  });
  const overlay = doc.createElementNS(ns, 'svg');
  overlay.setAttribute('class', 'spectral-overlay');
  overlay.setAttribute('data-spectral-component', `${kind}-viewer`);
  overlay.setAttribute('data-spectral-part', 'overlay');
  Object.assign(overlay.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  const selections = doc.createElementNS(ns, 'g');
  selections.setAttribute('data-layer', 'selections');
  const selectionBody = doc.createElementNS(ns, 'rect');
  selectionBody.setAttribute('fill', 'transparent');
  selectionBody.setAttribute('pointer-events', 'all');
  selectionBody.style.cursor = 'move';
  selectionBody.style.display = 'none';
  const preview = doc.createElementNS(ns, 'g');
  preview.setAttribute('data-layer', 'preview');
  const selectionHandles = doc.createElementNS(ns, 'g');
  selectionHandles.setAttribute('data-layer', 'selection-handles');
  const cursor = doc.createElementNS(ns, 'g');
  cursor.setAttribute('data-layer', 'cursor');
  const annotations = doc.createElementNS(ns, 'g');
  annotations.setAttribute('data-layer', 'annotations');
  const annotationHandles = doc.createElementNS(ns, 'g');
  annotationHandles.setAttribute('data-layer', 'annotation-handles');
  const playback = doc.createElementNS(ns, 'g');
  playback.setAttribute('data-layer', 'playback');
  const timeAxis = doc.createElementNS(ns, 'g');
  timeAxis.setAttribute('data-layer', 'time-axis');
  timeAxis.setAttribute('font-size', '10');
  const verticalAxis = doc.createElementNS(ns, 'g');
  verticalAxis.setAttribute('data-layer', 'vertical-axis');
  verticalAxis.setAttribute('font-size', '10');
  const applyAxisVisibility = (axesOptions: PlotAxisVisibility | undefined) => {
    const timeVisible = axesOptions?.time !== false;
    const verticalVisible = axesOptions?.vertical !== false;
    const reserveSpace = axesOptions?.reserveSpace === true;
    timeAxis.style.display = timeVisible ? '' : 'none';
    verticalAxis.style.display = verticalVisible ? '' : 'none';

    const blockPadding = 'var(--spectral-plot-padding-block, 10px)';
    const inlinePadding = 'var(--spectral-plot-padding-inline, 12px)';
    const bottom =
      timeVisible || reserveSpace
        ? 'var(--spectral-time-axis-gutter, 24px)'
        : blockPadding;
    const left =
      verticalVisible || reserveSpace
        ? 'var(--spectral-vertical-axis-gutter, 52px)'
        : inlinePadding;
    plot.style.inset = `${blockPadding} ${inlinePadding} ${bottom} ${left}`;
  };
  const axes = doc.createElementNS(ns, 'svg');
  axes.setAttribute('class', 'spectral-axes');
  axes.setAttribute('data-spectral-component', `${kind}-viewer`);
  axes.setAttribute('data-spectral-part', 'axes');
  axes.setAttribute('aria-hidden', 'true');
  Object.assign(axes.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  for (const [part, element] of [
    ['selection', selections],
    ['selection-body-hitbox', selectionBody],
    ['selection-preview', preview],
    ['selection-handles', selectionHandles],
    ['cursor', cursor],
    ['annotations', annotations],
    ['annotation-handles', annotationHandles],
    ['playhead', playback],
    ['time-axis', timeAxis],
    ['vertical-axis', verticalAxis],
  ] as const) {
    element.setAttribute('data-spectral-component', `${kind}-viewer`);
    element.setAttribute('data-spectral-part', part);
  }

  const partNodes = {
    surface: [surface],
    loading: [loading],
    selection: [selections, preview, selectionHandles, selectionBody],
    cursor: [cursor],
    annotations: [annotations, annotationHandles],
    playhead: [playback],
    'time-axis': [timeAxis],
    'vertical-axis': [verticalAxis],
  } satisfies Record<ViewerPart, Element[]>;
  const overlayOrder = [
    selectionBody,
    annotations,
    selections,
    preview,
    playback,
    cursor,
    selectionHandles,
    annotationHandles,
  ];
  plot.append(overlay);
  root.append(plot, axes);
  host.append(root);
  const setBusy = (busy: boolean, hasData = false) => {
    if (root.getAttribute('aria-busy') !== String(busy)) {
      root.toggleAttribute('data-spectral-busy', busy);
      root.setAttribute('aria-busy', String(busy));
    }

    const hideLoading = !busy || hasData;
    if (loading.hidden !== hideLoading) loading.hidden = hideLoading;
  };
  return {
    root,
    plot,
    surface,
    loading,
    overlay,
    axes,
    selections,
    selectionBody,
    preview,
    selectionHandles,
    cursor,
    annotations,
    annotationHandles,
    playback,
    timeAxis,
    verticalAxis,
    partNodes,
    overlayOrder,
    applyAxisVisibility,
    setBusy,
  };
}
