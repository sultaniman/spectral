/** Composable plot roots, snapshot subscriptions, and independently mounted visual parts. */
import {
  createContext,
  createMemo,
  createRenderEffect,
  createSignal,
  onCleanup,
  Show,
  splitProps,
  untrack,
  useContext,
} from 'solid-js';
import type { Accessor, JSX } from 'solid-js';
import type { SpectralController } from '@spectral/controller';
import {
  mountSpectrogramRoot,
  mountWaveformRoot,
  type PlotSnapshot,
  type SpectrogramViewerOptions,
  type WaveformViewerOptions,
} from '@spectral/viewer';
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
  const [snapshot, setSnapshot] = createSignal(root().plot.getSnapshot());
  // Rebind the subscription if the provider replaces its root.
  createRenderEffect(() => {
    const plot = root().plot;
    setSnapshot(plot.getSnapshot());
    const unsubscribe = plot.subscribe(() => setSnapshot(plot.getSnapshot()));
    setSnapshot(plot.getSnapshot());
    onCleanup(unsubscribe);
  });
  return snapshot;
}

/** Create an equality-aware accessor for a selected plot value. */
export function createPlotSelector<Selection>(
  selector: (snapshot: PlotSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
): Accessor<Selection> {
  const snapshot = createPlotSnapshot();
  return createMemo(() => selector(snapshot()), undefined, { equals });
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
  SpectrogramViewerOptions & {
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
    viewId: props.viewId,
    display: props.display,
    axes: props.axes,
    selectionMode: props.selectionMode,
    dragMode: props.dragMode,
    wheelZoom: props.wheelZoom,
    onError: props.onError,
    onRender: props.onRender,
    waveformStyle: props.waveformStyle,
    envelope: props.envelope,
    loadEnvelope: props.loadEnvelope,
  });

  // Root identity controls its lifetime; presentation options are applied separately.
  createRenderEffect(() => {
    const element = host();
    const controller = props.controller ?? contextController();
    const kind = props.kind;
    const viewId = props.viewId;
    if (!element) return;
    if (!controller) throw new Error('A SpectralProvider or controller is required');
    const initial = untrack(options);
    const root =
      kind === 'waveform'
        ? mountWaveformRoot(element, controller, {
            ...initial,
            viewId,
            selectionMode: initial.selectionMode === 'time' ? 'time' : undefined,
          })
        : mountSpectrogramRoot(element, controller, { ...initial, viewId });
    setMounted(root);
    onCleanup(() => {
      setMounted(undefined);
      root.dispose();
    });
  });

  // Keep the existing root when only presentation options change.
  createRenderEffect(() => {
    const root = mounted();
    const next = options();
    if (!root) return;
    if (props.kind === 'waveform')
      root.setOptions({
        ...next,
        selectionMode: next.selectionMode === 'time' ? 'time' : undefined,
      });
    else (root as ReturnType<typeof mountSpectrogramRoot>).setOptions(next);
  });

  const [local, hostProps] = splitProps(props, [
    'controller',
    'kind',
    'viewId',
    'display',
    'axes',
    'selectionMode',
    'dragMode',
    'wheelZoom',
    'onError',
    'onRender',
    'waveformStyle',
    'envelope',
    'loadEnvelope',
    'children',
    'ref',
  ]);
  return (
    <div
      {...hostProps}
      ref={(element) => {
        if (typeof local.ref === 'function') local.ref(element);
      }}
    >
      {/* Keep Solid child reconciliation separate from the imperative viewer DOM. */}
      <div ref={setHost} style={{ display: 'contents' }} />
      <Show when={mounted()} keyed>
        {(root) => (
          <PlotContext.Provider value={() => root}>{props.children}</PlotContext.Provider>
        )}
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
  createRenderEffect(() => {
    const instance = root();
    if (props.kind && instance.plot.getSnapshot().kind !== props.kind)
      throw new Error(`${props.kind} part requires a ${props.kind} root`);
    const part = instance.mountPart(props.name);
    setElement(part.element);
    onCleanup(() => {
      setElement(undefined);
      part.dispose();
    });
  });
  // Restore the viewer's original attributes when overrides change or the part unmounts.
  createRenderEffect(() => {
    const target = element();
    const className = props.class;
    const style = props.style;
    const label = props['aria-label'];
    if (!target) return;
    const oldClass = target.getAttribute('class');
    const oldLabel = target.getAttribute('aria-label');
    if (className)
      target.setAttribute('class', [oldClass, className].filter(Boolean).join(' '));
    const targetStyle = (target as HTMLElement | SVGElement).style;
    const inputStyle = target.ownerDocument.createElement('span').style;
    if (typeof style === 'string') inputStyle.cssText = style;
    else if (style) {
      for (const [property, value] of Object.entries(style)) {
        if (value !== undefined && value !== null)
          inputStyle.setProperty(property, String(value));
      }
    }
    const savedStyles: [string, string, string][] = [];
    for (const property of Array.from(inputStyle)) {
      savedStyles.push([
        property,
        targetStyle.getPropertyValue(property),
        targetStyle.getPropertyPriority(property),
      ]);
      targetStyle.setProperty(
        property,
        inputStyle.getPropertyValue(property),
        inputStyle.getPropertyPriority(property),
      );
    }
    if (label !== undefined) target.setAttribute('aria-label', label);
    onCleanup(() => {
      for (const [property, value, priority] of savedStyles) {
        if (value) targetStyle.setProperty(property, value, priority);
        else targetStyle.removeProperty(property);
      }
      for (const [attribute, value] of [
        ['class', oldClass],
        ['aria-label', oldLabel],
      ] as const) {
        if (value === null) target.removeAttribute(attribute);
        else target.setAttribute(attribute, value);
      }
    });
  });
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
/** Mount the selection overlay and its interaction handles. */
export function SelectionLayer(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="selection" />;
}
/** Mount the persistent annotation overlay. */
export function AnnotationLayer(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="annotations" />;
}
/** Mount the plot loading indicator. */
export function LoadingIndicator(props: PlotPartProps): JSX.Element {
  return <Part {...props} name="loading" />;
}
