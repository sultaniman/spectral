/** Controller context, native subscriptions, and convenience viewer mounting. */
import {
  createContext,
  createMemo,
  createRenderEffect,
  createSignal,
  onCleanup,
  useContext,
  untrack,
  type Accessor,
  type JSX,
} from 'solid-js';
import type { ControllerSnapshot, SpectralController } from '@spectral/controller';
import {
  mountSpectrogram,
  mountWaveform,
  type WaveformViewerOptions,
} from '@spectral/viewer';

const ControllerContext = createContext<Accessor<SpectralController>>();

/** Provide a borrowed controller to descendant bindings. */
export function SpectralProvider(props: {
  controller: SpectralController;
  children: JSX.Element;
}): JSX.Element {
  return (
    <ControllerContext.Provider value={() => props.controller}>
      {props.children}
    </ControllerContext.Provider>
  );
}

/** Resolve an explicitly supplied controller or the nearest provider. */
export function useSpectralController(
  controller?: Accessor<SpectralController | undefined>,
): Accessor<SpectralController> {
  const context = useContext(ControllerContext);
  return () => {
    const resolved = controller?.() ?? context?.();
    if (!resolved) throw new Error('A SpectralProvider or controller is required');
    return resolved;
  };
}

/** Create a reactive accessor for the complete controller snapshot. */
export function createSpectralSnapshot(
  controller?: Accessor<SpectralController>,
): Accessor<ControllerSnapshot> {
  const current = useSpectralController(controller);
  const [snapshot, setSnapshot] = createSignal(current().getSnapshot());
  // Resubscribe when the controller accessor changes and close the previous subscription.
  createRenderEffect(() => {
    const instance = current();
    setSnapshot(instance.getSnapshot());
    if (instance.getSnapshot().disposed) return;
    const unsubscribe = instance.subscribe(() => setSnapshot(instance.getSnapshot()));
    setSnapshot(instance.getSnapshot());
    onCleanup(unsubscribe);
  });
  return snapshot;
}

/** Subscribe to one controller value; equal selections retain their previous identity. */
export function createSpectralSelector<Selection>(
  selector: (snapshot: ControllerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  controller?: Accessor<SpectralController>,
): Accessor<Selection> {
  const snapshot = createSpectralSnapshot(controller);
  return createMemo(() => selector(snapshot()), undefined, { equals });
}

type ViewerOptions = NonNullable<Parameters<typeof mountSpectrogram>[2]>;
/** Options and host attributes for a convenience viewer. */
export interface ViewerProps {
  controller?: SpectralController;
  viewId?: ViewerOptions['viewId'];
  selectionMode?: ViewerOptions['selectionMode'];
  dragMode?: ViewerOptions['dragMode'];
  display?: ViewerOptions['display'];
  axes?: ViewerOptions['axes'];
  wheelZoom?: ViewerOptions['wheelZoom'];
  annotationInteraction?: ViewerOptions['annotationInteraction'];
  onError?: ViewerOptions['onError'];
  onRender?: ViewerOptions['onRender'];
  class?: string;
  style?: JSX.CSSProperties | string;
  'aria-label'?: string;
}

type InternalViewerProps = ViewerProps & {
  kind: 'spectrogram' | 'waveform';
  waveformStyle?: WaveformViewerOptions['waveformStyle'];
  envelope?: WaveformViewerOptions['envelope'];
  loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
};

/** Mount a convenience viewer and update its options without remounting. */
function Viewer(props: InternalViewerProps): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  const [update, setUpdate] = createSignal<(() => void) | undefined>();
  const context = useContext(ControllerContext);
  const controller = () => {
    const instance = props.controller ?? context?.();
    if (!instance) throw new Error('A SpectralProvider or controller is required');
    return instance;
  };
  const options = () => ({
    viewId: props.viewId,
    selectionMode: props.selectionMode,
    dragMode: props.dragMode,
    display: props.display,
    axes: props.axes,
    wheelZoom: props.wheelZoom,
    annotationInteraction: props.annotationInteraction,
    waveformStyle: props.waveformStyle,
    onError: props.onError,
    onRender: props.onRender,
    envelope: props.envelope,
    loadEnvelope: props.loadEnvelope,
  });
  // Track viewer identity here; untracked options are updated by the separate effect below.
  createRenderEffect(() => {
    const element = host();
    const instance = controller();
    const viewId = props.viewId;
    const kind = props.kind;
    if (!element) return;
    if (kind === 'spectrogram') {
      const mounted = mountSpectrogram(element, instance, untrack(options));
      setUpdate(() => () => mounted.setOptions({ ...options(), viewId }));
      onCleanup(() => {
        setUpdate(undefined);
        mounted();
      });
      return;
    }

    const waveOptions = () => ({
      ...options(),
      viewId,
      selectionMode: props.selectionMode === 'time' ? ('time' as const) : undefined,
    });
    const mounted = mountWaveform(element, instance, untrack(waveOptions));
    setUpdate(() => () => mounted.setOptions(waveOptions()));
    onCleanup(() => {
      setUpdate(undefined);
      mounted();
    });
  });
  // Option changes update the mounted viewer without rebuilding its DOM.
  createRenderEffect(() => {
    update()?.();
  });
  return (
    <div
      ref={setHost}
      class={props.class}
      style={props.style}
      aria-label={props['aria-label']}
    />
  );
}
/** Mount the default spectrogram viewer and its visual layers. */
export function SpectrogramViewer(props: ViewerProps): JSX.Element {
  return <Viewer {...props} kind="spectrogram" />;
}
/** Mount the default waveform viewer and its visual layers. */
export function WaveformViewer(
  props: Omit<ViewerProps, 'selectionMode'> & {
    selectionMode?: WaveformViewerOptions['selectionMode'];
    waveformStyle?: WaveformViewerOptions['waveformStyle'];
    envelope?: WaveformViewerOptions['envelope'];
    loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
  },
): JSX.Element {
  return <Viewer {...props} kind="waveform" />;
}
