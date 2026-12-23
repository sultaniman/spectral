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
import { mountSpectrogram, mountWaveform, type WaveformViewerOptions } from '@spectral/viewer';

const ControllerContext = createContext<Accessor<SpectralController>>();

export function SpectralProvider(props: { controller: SpectralController; children: JSX.Element }): JSX.Element {
  return <ControllerContext.Provider value={() => props.controller}>{props.children}</ControllerContext.Provider>;
}

export function useSpectralController(controller?: Accessor<SpectralController>): Accessor<SpectralController> {
  const context = useContext(ControllerContext);
  if (!controller && !context) throw new Error('A SpectralProvider or controller is required');
  return controller ?? context!;
}

export function createSpectralSnapshot(controller?: Accessor<SpectralController>): Accessor<ControllerSnapshot> {
  const current = useSpectralController(controller);
  const [snapshot, setSnapshot] = createSignal(current().getSnapshot());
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
export interface ViewerProps {
  controller?: SpectralController;
  viewId?: ViewerOptions['viewId'];
  selectionMode?: ViewerOptions['selectionMode'];
  dragMode?: ViewerOptions['dragMode'];
  display?: ViewerOptions['display'];
  axes?: ViewerOptions['axes'];
  wheelZoom?: ViewerOptions['wheelZoom'];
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
    waveformStyle: props.waveformStyle,
    onError: props.onError,
    onRender: props.onRender,
    envelope: props.envelope,
    loadEnvelope: props.loadEnvelope,
  });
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
  createRenderEffect(() => {
    update()?.();
  });
  return <div ref={setHost} class={props.class} style={props.style} aria-label={props['aria-label']} />;
}
export function SpectrogramViewer(props: ViewerProps): JSX.Element {
  return <Viewer {...props} kind="spectrogram" />;
}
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
