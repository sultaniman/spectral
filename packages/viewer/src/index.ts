/** Mounts composable waveform and spectrogram viewers on a shared controller. */

import type { SpectralController } from '@spectrals/controller';
import {
  createViewerRoot,
  type PlotAxisVisibility,
  type ViewerPart,
} from './viewer-root.js';
export type { PlotAxisVisibility, ViewerPart } from './viewer-root.js';
import {
  createViewerInteraction,
  type AnnotationInteractionOptions,
  type PlotWheelZoom,
} from './viewer-interaction.js';
export type {
  AnnotationInteractionOptions,
  AnnotationRegionUpdate,
  AnnotationResizeUpdate,
  PlotWheelZoom,
} from './viewer-interaction.js';
export { mountPlotNavigation } from './plot-navigation.js';
export type { MountedPlotNavigation, PlotNavigationOptions } from './plot-navigation.js';
import { createSpectrogramSurface } from './spectrogram-surface.js';
import { createWaveformSurface } from './waveform-surface.js';
import { createViewerLayers, type ViewerLayerPart } from './viewer-layers.js';
import { createWaveformResource, type WaveformResource } from './waveform-resource.js';
export { applyPartPresentation } from './part-presentation.js';
export { createWaveformResource } from './waveform-resource.js';
export type {
  WaveformResource,
  WaveformResourceInput,
  WaveformResourceOptions,
  WaveformResourceSnapshot,
} from './waveform-resource.js';
import {
  createPlotHandle,
  validateDisplay,
  type PlotDisplayOverrides,
  type PlotHandle,
} from './plot.js';
import type { PlotDragMode } from './pan.js';
export type { PlotDragMode } from './pan.js';
export { createPlotHandle } from './plot.js';
export type {
  PlotDisplayOverrides,
  PlotHandle,
  PlotHandleOptions,
  PlotKind,
  PlotSnapshot,
} from './plot.js';
import type { WaveformEnvelopeResult } from '@spectrals/core';
import { extractWaveformEnvelope } from '@spectrals/workers';
import type { SpectrogramRasterCacheSnapshot } from '@spectrals/render-canvas';
import type { WaveformBarOptions } from '@spectrals/visualization';

/** Report rendering timing, geometry, and data availability for one draw. */
export interface ViewRenderSample {
  readonly kind: 'spectrogram' | 'waveform';
  /** JavaScript work in the scheduled draw callback, in milliseconds. */
  readonly durationMs: number;
  /** Content drawing time, in milliseconds. Zero when no content draw was performed. */
  readonly contentDurationMs: number;
  readonly contentDrawn: boolean;
  /** Whether a dense result, at least one tile, an overview, or a waveform envelope is available. */
  readonly hasData: boolean;
  /** Plot width and height in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly devicePixelRatio: number;
  readonly rasterCache?: SpectrogramRasterCacheSnapshot;
}

/** Local SVG waveform geometry. Bars have square corners by default. */
export type WaveformStyle = Pick<
  WaveformBarOptions,
  'mode' | 'gapRatio' | 'minBarHeight' | 'borderRadius'
>;

/** Configure spectrogram display, interaction, and render callbacks. */
export interface SpectrogramViewerOptions {
  readonly viewId?: string;
  /** Local overrides; omitted values follow the shared controller. */
  readonly display?: PlotDisplayOverrides;
  readonly axes?: PlotAxisVisibility;
  readonly selectionMode?: 'time' | 'time-frequency';
  /** Select or pan. Selection mode also supports Ctrl/Meta-drag to pan. */
  readonly dragMode?: PlotDragMode;
  /** Zoom around the pointer. Use 'modifier' to require Ctrl or Meta. Shift limits zoom to time, Alt to frequency. */
  readonly wheelZoom?: PlotWheelZoom;
  /** Enable annotation selection and interval resize gestures, with edits owned by the host. */
  readonly annotationInteraction?: AnnotationInteractionOptions;
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
}
/** Configure waveform display, interaction, and envelope loading. */
export interface WaveformViewerOptions {
  readonly viewId?: string;
  /** Local overrides; omitted values follow the shared controller. */
  readonly display?: PlotDisplayOverrides;
  readonly axes?: PlotAxisVisibility;
  readonly waveformStyle?: WaveformStyle;
  readonly selectionMode?: 'time';
  /** Select or pan. Selection mode also supports Ctrl/Meta-drag to pan. */
  readonly dragMode?: PlotDragMode;
  /** Zoom time around the pointer. Use 'modifier' to require Ctrl or Meta. */
  readonly wheelZoom?: PlotWheelZoom;
  /** Enable annotation selection and time-interval resize gestures, with edits owned by the host. */
  readonly annotationInteraction?: AnnotationInteractionOptions;
  /** Handle a stationary single tap at a source-relative time. Double taps still fit the timeline. */
  readonly onTimeTap?: (timeSeconds: number) => void;
  readonly onError?: (error: unknown) => void;
  readonly onRender?: (sample: ViewRenderSample) => void;
  readonly envelope?: WaveformEnvelopeResult;
  readonly loadEnvelope?: typeof extractWaveformEnvelope;
}
/**
 * Callable for backwards-compatible disposal. The plot is borrowed; call this function to dispose the viewer.
 * Viewer anatomy uses data-spectral-component="waveform-viewer" or "spectrogram-viewer", with parts
 * root, plot, surface, overlay, axes, time-axis, vertical-axis, selection, selection-preview, selection-handles,
 * cursor, playhead, annotations and loading. Existing classes and data-layer attributes are retained.
 */
export interface MountedViewer<Options> {
  (): void;
  readonly plot: PlotHandle;
  /** Borrowed waveform resource, disposed with this viewer. */
  readonly waveform?: WaveformResource;
  /** Replace the options without remounting. The view ID is fixed for the mount's lifetime. */
  setOptions(options: Options): void;
}

/** Represent an independently mounted and disposable viewer part. */
export interface MountedViewerPart {
  /** The owned DOM element, available for styling and accessibility attributes. */
  readonly element: Element;
  dispose(): void;
}

/** A plot and its resources; parts are absent until registered and are disposed with the root. */
export interface MountedViewerRoot<Options> {
  readonly root: HTMLElement;
  readonly plot: PlotHandle;
  readonly waveform?: WaveformResource;
  mountPart(part: ViewerPart): MountedViewerPart;
  setOptions(options: Options): void;
  dispose(): void;
}

/** Create a viewer root that owns its mounted parts and borrowed controller connection. */
function mountRoot(
  host: HTMLElement,
  controller: SpectralController,
  kind: 'spectrogram' | 'waveform',
  initialOptions: SpectrogramViewerOptions & {
    readonly envelope?: WaveformEnvelopeResult;
    readonly loadEnvelope?: typeof extractWaveformEnvelope;
    readonly waveformStyle?: WaveformStyle;
    readonly onTimeTap?: WaveformViewerOptions['onTimeTap'];
  },
): MountedViewerRoot<
  SpectrogramViewerOptions & {
    readonly envelope?: WaveformEnvelopeResult;
    readonly loadEnvelope?: typeof extractWaveformEnvelope;
    readonly waveformStyle?: WaveformStyle;
    readonly onTimeTap?: WaveformViewerOptions['onTimeTap'];
  }
> {
  validateDisplay(initialOptions.display ?? {});
  let options = initialOptions;
  const win = host.ownerDocument.defaultView!;
  const anatomy = createViewerRoot(host, kind);
  const { root, plot, surface, selectionHandles, annotationHandles, setBusy } = anatomy;
  const active = new Set<ViewerPart>();
  const applyAxes = () =>
    anatomy.applyAxisVisibility({
      time: active.has('time-axis') && options.axes?.time !== false,
      vertical: active.has('vertical-axis') && options.axes?.vertical !== false,
      reserveSpace: options.axes?.reserveSpace,
    });
  applyAxes();
  let stopped = false;
  const handle = createPlotHandle(plot, controller, kind, {
    viewId: options.viewId,
    display: options.display,
    onDraw: () => draw(),
  });
  const schedule = () => handle.requestDraw();
  const interaction = createViewerInteraction(
    plot,
    selectionHandles,
    annotationHandles,
    controller,
    kind,
    handle,
    () => options,
  );
  let spectrogramSurface: ReturnType<typeof createSpectrogramSurface> | undefined;
  let waveformSurface: ReturnType<typeof createWaveformSurface> | undefined;
  const layers = createViewerLayers(anatomy);
  const waveformResource =
    kind === 'waveform'
      ? createWaveformResource({
          getInput: (freshGeometry) => {
            const state = controller.getSnapshot();
            const view = handle.getSnapshot();
            const bounds = freshGeometry ? plot.getBoundingClientRect() : view;
            return {
              source: state.source,
              sourceId: state.sourceId,
              timeRange: state.timeRange,
              width: bounds.width,
              height: bounds.height,
              channelIndex: view.channelIndex,
              disposed: state.disposed || stopped,
              envelope: options.envelope,
              loadEnvelope: options.loadEnvelope,
            };
          },
          onError: (error) => {
            if (options.onError) options.onError(error);
            else if (typeof globalThis.reportError === 'function')
              globalThis.reportError(error);
            else console.error(error);
          },
        })
      : undefined;
  const unsubscribeResource = waveformResource?.subscribe(schedule);
  const resourceControllerKey = () => {
    const state = controller.getSnapshot();
    return [
      state.source,
      state.sourceId,
      state.timeRange?.min,
      state.timeRange?.max,
      state.disposed,
      handle.getSnapshot().channelIndex,
    ];
  };
  let previousResourceControllerKey = resourceControllerKey();
  const unsubscribeWaveformController =
    waveformResource && !controller.getSnapshot().disposed
      ? controller.subscribe(() => {
          const key = resourceControllerKey();
          if (key.some((value, i) => value !== previousResourceControllerKey[i])) {
            previousResourceControllerKey = key;
            waveformResource.update();
          }
        })
      : undefined;

  const draw = () => {
    if (stopped) return;
    const onRender = options.onRender;
    const start = onRender ? win.performance.now() : 0;
    let contentDurationMs = 0;
    let contentDrawn = false;
    let hasData = false;
    let width = 0;
    let height = 0;
    let ratio = 1;
    try {
      const view = handle.getSnapshot();
      const s = view.controller;
      ({ width, height, devicePixelRatio: ratio } = view);
      waveformResource?.update();
      if (spectrogramSurface) {
        const contentStart = onRender ? win.performance.now() : 0;
        ({ hasData, contentDrawn } = spectrogramSurface.draw(view, !!options.wheelZoom));
        if (onRender && contentDrawn)
          contentDurationMs = win.performance.now() - contentStart;
      } else if (waveformResource && waveformSurface) {
        const contentStart = onRender ? win.performance.now() : 0;
        ({ hasData, contentDrawn } = waveformSurface.draw(
          view,
          waveformResource.getSnapshot().envelope,
          options.waveformStyle,
        ));
        if (onRender && contentDrawn)
          contentDurationMs = win.performance.now() - contentStart;
      }
      setBusy(
        !s.disposed &&
          (kind === 'spectrogram'
            ? s.analysis.status === 'running'
            : !!waveformResource?.getSnapshot().pending),
        kind === 'spectrogram'
          ? s.tiled
            ? s.tiled.displayCoverage !== 'none'
            : !!s.spectrogram
          : !!waveformResource?.getSnapshot().envelope,
      );
      layers.draw(
        view,
        options.dragMode === 'pan' || interaction.isDragging(),
        !!options.annotationInteraction,
        !!options.annotationInteraction?.onMove && options.dragMode !== 'pan',
      );
    } catch (error) {
      setBusy(false);
      if (options.onError) options.onError(error);
      else if (typeof globalThis.reportError === 'function')
        globalThis.reportError(error);
      else console.error(error);
    } finally {
      if (onRender) {
        const durationMs = win.performance.now() - start;
        try {
          onRender({
            kind,
            durationMs,
            contentDurationMs,
            contentDrawn,
            hasData,
            width,
            height,
            devicePixelRatio: ratio,
            rasterCache: spectrogramSurface?.getRasterCacheSnapshot(),
          });
        } catch {
          // Observers must not interfere with rendering.
        }
      }
    }
  };
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    spectrogramSurface?.dispose();
    waveformSurface?.dispose();
    layers.dispose();
    unsubscribeWaveformController?.();
    unsubscribeResource?.();
    waveformResource?.dispose();
    interaction.dispose();
    handle.dispose();
    active.clear();
    root.remove();
  };
  const mountPart = (part: ViewerPart): MountedViewerPart => {
    if (stopped) throw new Error('Viewer is disposed');
    if (active.has(part)) throw new Error(`Viewer part ${part} is already mounted`);
    active.add(part);
    const nodes: readonly Element[] = anatomy.partNodes[part];
    if (part === 'surface') {
      plot.insertBefore(anatomy.surface, anatomy.overlay);
      if (kind === 'spectrogram')
        spectrogramSurface = createSpectrogramSurface(
          surface as HTMLCanvasElement,
          schedule,
        );
      else waveformSurface = createWaveformSurface(surface as SVGSVGElement);
    } else if (part === 'loading') plot.append(anatomy.loading);
    else if (part === 'time-axis' || part === 'vertical-axis') {
      anatomy.axes.append(nodes[0]);
      layers.setActive(part, true);
      applyAxes();
    } else {
      for (const node of anatomy.overlayOrder)
        if (nodes.includes(node) || node.parentNode === anatomy.overlay)
          anatomy.overlay.append(node);
      layers.setActive(part as ViewerLayerPart, true);
    }
    schedule();
    let mounted = true;
    return {
      element: nodes[0],
      dispose() {
        if (!mounted) return;
        mounted = false;
        if (stopped) return;
        active.delete(part);
        if (part === 'surface') {
          spectrogramSurface?.dispose();
          waveformSurface?.dispose();
          spectrogramSurface = undefined;
          waveformSurface = undefined;
        } else if (part !== 'loading') {
          layers.setActive(part as ViewerLayerPart, false);
          if (part === 'time-axis' || part === 'vertical-axis') applyAxes();
        }
        for (const node of nodes) node.remove();
        schedule();
      },
    };
  };
  return {
    root,
    plot: handle,
    waveform: waveformResource,
    mountPart,
    dispose,
    setOptions(next: typeof options) {
      if (stopped) throw new Error('Viewer is disposed');
      if (next.viewId !== undefined && next.viewId !== handle.viewId)
        throw new Error('A mounted view ID cannot change');
      validateDisplay(next.display ?? {});
      options = next;
      interaction.updateOptions();
      applyAxes();
      handle.setDisplay(options.display ?? {});
      waveformResource?.update();
      schedule();
    },
  };
}

/** Mount an empty spectrogram root for composing individual parts. */
export function mountSpectrogramRoot(
  host: HTMLElement,
  controller: SpectralController,
  options: SpectrogramViewerOptions = {},
): MountedViewerRoot<SpectrogramViewerOptions> {
  return mountRoot(host, controller, 'spectrogram', options);
}

/** Mount an empty waveform root for composing individual parts. */
export function mountWaveformRoot(
  host: HTMLElement,
  controller: SpectralController,
  options: WaveformViewerOptions = {},
): MountedViewerRoot<WaveformViewerOptions> {
  return mountRoot(host, controller, 'waveform', options);
}

/** Mount the standard set of viewer surfaces and overlays. */
function mountDefaults<Options>(
  root: MountedViewerRoot<Options>,
): MountedViewer<Options> {
  for (const part of [
    'surface',
    'time-axis',
    'vertical-axis',
    'playhead',
    'cursor',
    'selection',
    'annotations',
    'loading',
  ] as const)
    root.mountPart(part);
  return Object.assign(() => root.dispose(), {
    plot: root.plot,
    waveform: root.waveform,
    setOptions: root.setOptions,
  });
}

/** Mount a complete spectrogram viewer and return its disposer. */
export function mountSpectrogram(
  host: HTMLElement,
  controller: SpectralController,
  options: SpectrogramViewerOptions = {},
): MountedViewer<SpectrogramViewerOptions> {
  return mountDefaults(mountSpectrogramRoot(host, controller, options));
}
/** Mount a complete waveform viewer and return its disposer. */
export function mountWaveform(
  host: HTMLElement,
  controller: SpectralController,
  options: WaveformViewerOptions = {},
): MountedViewer<WaveformViewerOptions> {
  return mountDefaults(mountWaveformRoot(host, controller, options));
}

export {
  annotationChannelOptions,
  annotationNumberField,
  annotationPalette,
  annotationRegionOptions,
  annotationRow,
  annotationPlaybackAction,
  annotationEditorError,
} from './annotation-controls.js';
export type {
  AnnotationNumberFieldKey,
  AnnotationPanelOptions,
  AnnotationEditorOptions,
  AnnotationDraft,
  AnnotationDraftBounds,
} from './annotation-controls.js';
