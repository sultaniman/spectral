import type { JSX } from '@solidjs/web';
/** Composable plot roots, snapshot subscriptions, and independently mounted visual parts. */
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  Show,
  omit,
  untrack,
  useContext,
} from 'solid-js';
import type { Accessor } from 'solid-js';
import type { SpectralController } from '@spectrals/controller';
import {
  applyPartPresentation,
  mountSpectrogramRoot,
  mountWaveformRoot,
  type PlotSnapshot,
  type SpectrogramViewerOptions,
  type WaveformViewerOptions,
} from '@spectrals/viewer';
import { useSpectralController } from './bindings.js';

type PlotRoot =
  | ReturnType<typeof mountWaveformRoot>
  | ReturnType<typeof mountSpectrogramRoot>;
type PartName = Parameters<PlotRoot['mountPart']>[0];
const PlotContext = createContext<Accessor<PlotRoot>>();

/** Borrow the root's plot and waveform resource. The root owns their disposal. */
export function usePlotContext(): Accessor<PlotRoot> {
  const context = useContext(PlotContext);
  if (!context) throw new Error('A WaveformRoot or SpectrogramRoot is required');
  return context;
}

/** Create a reactive accessor for the enclosing plot snapshot. */
export function createPlotSnapshot(): Accessor<PlotSnapshot> {
  const root = usePlotContext();
  const [revision, setRevision] = createSignal(0);
  const snapshot = createMemo(() => {
    revision();
    return root().plot.getSnapshot();
  });

  // Rebind the subscription if the provider replaces its root.
  createEffect(
    () => root().plot,
    (plot) => {
      const unsubscribe = plot.subscribe(() => setRevision((value) => value + 1));
      setRevision((value) => value + 1);
      return unsubscribe;
    },
  );
  return snapshot;
}

/** Create an equality-aware accessor for a selected plot value. */
export function createPlotSelector<Selection>(
  selector: (snapshot: PlotSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
): Accessor<Selection> {
  const snapshot = createPlotSnapshot();
  return createMemo(() => selector(snapshot()), { equals });
}

interface RootHostProps extends Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  keyof SpectrogramViewerOptions | keyof WaveformViewerOptions | 'children'
> {
  controller?: SpectralController;
  children?: JSX.Element;
}
/** Host and viewer options for a composable waveform root. */
export type WaveformRootProps = RootHostProps & WaveformViewerOptions;
/** Host and viewer options for a composable spectrogram root. */
export type SpectrogramRootProps = RootHostProps & SpectrogramViewerOptions;

type InternalRootProps = RootHostProps &
  SpectrogramViewerOptions &
  Pick<WaveformViewerOptions, 'onTimeTap' | 'onPlayheadScrub'> & {
    kind: 'waveform' | 'spectrogram';
    waveformStyle?: WaveformViewerOptions['waveformStyle'];
    envelope?: WaveformViewerOptions['envelope'];
    loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
  };

/** Own the imperative plot root for the current host and controller. */
function Root(props: InternalRootProps): JSX.Element {
  const contextController = useSpectralController(() => props.controller);
  const [host, setHost] = createSignal<HTMLDivElement>();
  const [mounted, setMounted] = createSignal<PlotRoot>();
  const options = () => ({
    display: props.display,
    axes: props.axes,
    selectionMode: props.selectionMode,
    dragMode: props.dragMode,
    wheelZoom: props.wheelZoom,
    annotationInteraction: props.annotationInteraction,
    onTimeTap: props.onTimeTap,
    onPlayheadScrub: props.onPlayheadScrub,
    onError: props.onError,
    onRender: props.onRender,
    waveformStyle: props.waveformStyle,
    envelope: props.envelope,
    loadEnvelope: props.loadEnvelope,
  });

  // Root identity controls its lifetime; presentation options are applied separately.
  createEffect(
    () => {
      const element = host();
      if (!element) return;

      return {
        element,
        controller: props.controller ?? contextController(),
        kind: props.kind,
        viewId: props.viewId,
      };
    },
    (identity) => {
      if (!identity) return;

      const initial = untrack(options);
      const root =
        identity.kind === 'waveform'
          ? mountWaveformRoot(identity.element, identity.controller, {
              ...initial,
              viewId: identity.viewId,
              selectionMode: initial.selectionMode === 'time' ? 'time' : undefined,
            })
          : mountSpectrogramRoot(identity.element, identity.controller, {
              ...initial,
              viewId: identity.viewId,
            });
      setMounted(root);
      return root.dispose;
    },
  );

  // Keep the existing root when only presentation options change.
  createEffect(
    () => ({ root: mounted(), next: options(), kind: props.kind }),
    ({ root, next, kind }) => {
      if (!root) return;
      if (kind === 'waveform')
        root.setOptions({
          ...next,
          selectionMode: next.selectionMode === 'time' ? 'time' : undefined,
        });
      else (root as ReturnType<typeof mountSpectrogramRoot>).setOptions(next);
    },
  );

  const hostProps = omit(
    props,
    'controller',
    'kind',
    'viewId',
    'display',
    'axes',
    'selectionMode',
    'dragMode',
    'wheelZoom',
    'annotationInteraction',
    'onTimeTap',
    'onPlayheadScrub',
    'onError',
    'onRender',
    'waveformStyle',
    'envelope',
    'loadEnvelope',
    'children',
    'ref',
  );
  return (
    <div {...hostProps} ref={props.ref}>
      {/* Keep Solid child reconciliation separate from the imperative viewer DOM. */}
      <div ref={setHost} style={{ display: 'contents' }} />
      <Show when={mounted()}>
        {(root) => <PlotContext value={root}>{props.children}</PlotContext>}
      </Show>
    </div>
  );
}

/** Own a waveform plot and provide it to composable child parts. */
export function WaveformRoot(props: WaveformRootProps): JSX.Element {
  return <Root {...props} kind="waveform" />;
}

/** Own a spectrogram plot and provide it to composable child parts. */
export function SpectrogramRoot(props: SpectrogramRootProps): JSX.Element {
  return <Root {...props} kind="spectrogram" />;
}

/** Optional host styling and accessible label for a visual part. */
export interface PlotPartProps {
  class?: string;
  style?: JSX.CSSProperties | string;
  'aria-label'?: string;
}

/** Mount one viewer-owned visual part and restore overridden attributes on cleanup. */
function Part(
  props: PlotPartProps & { name: PartName; kind?: 'waveform' | 'spectrogram' },
): JSX.Element {
  const root = usePlotContext();
  const [element, setElement] = createSignal<Element>();

  // Each part is mounted and disposed independently of its siblings.
  createEffect(
    () => ({ instance: root(), kind: props.kind, name: props.name }),
    ({ instance, kind, name }) => {
      if (kind && instance.plot.getSnapshot().kind !== kind)
        throw new Error(`${kind} part requires a ${kind} root`);

      const part = instance.mountPart(name);
      setElement(part.element);
      return () => {
        setElement(undefined);
        part.dispose();
      };
    },
  );

  // Restore the viewer's original attributes when overrides change or the part unmounts.
  createEffect(
    () => ({
      target: element(),
      className: props.class,
      style: props.style,
      label: props['aria-label'],
    }),
    ({ target, className, style, label }) => {
      if (!target) return;

      const inputStyle = target.ownerDocument.createElement('span').style;
      if (typeof style === 'string') inputStyle.cssText = style;
      else if (style) {
        for (const [property, value] of Object.entries(style)) {
          if (value !== undefined && value !== null)
            inputStyle.setProperty(property, String(value));
        }
      }

      const styles = Array.from(inputStyle, (property) => ({
        property,
        value: inputStyle.getPropertyValue(property),
        priority: inputStyle.getPropertyPriority(property),
      }));
      return applyPartPresentation(target, { className, label, styles });
    },
  );
  return null;
}

/** Mount the waveform rendering surface. */
export function WaveformSurface(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="surface" kind="waveform" />;
}

/** Mount the spectrogram rendering surface. */
export function SpectrogramSurface(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="surface" kind="spectrogram" />;
}

/** Mount the plot time axis. */
export function TimeAxis(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="time-axis" />;
}

/** Mount the spectrogram frequency axis. */
export function FrequencyAxis(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="vertical-axis" kind="spectrogram" />;
}

/** Mount the waveform amplitude axis. */
export function AmplitudeAxis(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="vertical-axis" kind="waveform" />;
}

/** Mount the synchronized playback position overlay. */
export function Playhead(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="playhead" />;
}

/** Mount the synchronized cursor overlay. */
export function CursorLayer(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="cursor" />;
}

/** Mount the selection and resize-handle overlay. */
export function SelectionLayer(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="selection" />;
}

/** Mount the annotation overlay. */
export function AnnotationLayer(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="annotations" />;
}

/** Mount the viewer-owned loading indicator. */
export function LoadingIndicator(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="loading" />;
}
