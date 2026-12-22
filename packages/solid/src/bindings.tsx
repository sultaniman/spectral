import {
  createContext,
  createRenderEffect,
  createSignal,
  onCleanup,
  useContext,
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

type ViewerOptions = NonNullable<Parameters<typeof mountSpectrogram>[2]>;
export interface ViewerProps {
  controller?: SpectralController;
  viewId?: ViewerOptions['viewId'];
  selectionMode?: ViewerOptions['selectionMode'];
  onError?: ViewerOptions['onError'];
  onRender?: ViewerOptions['onRender'];
  class?: string;
  style?: JSX.CSSProperties | string;
  'aria-label'?: string;
}

function Viewer(props: ViewerProps & { mount: typeof mountSpectrogram }): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  const context = useContext(ControllerContext);
  const controller = () => {
    const instance = props.controller ?? context?.();
    if (!instance) throw new Error('A SpectralProvider or controller is required');
    return instance;
  };
  createRenderEffect(() => {
    const element = host();
    if (!element) return;
    const cleanup = props.mount(element, controller(), {
      viewId: props.viewId,
      selectionMode: props.selectionMode,
      onError: props.onError,
      onRender: props.onRender,
    });
    onCleanup(cleanup);
  });
  return <div ref={setHost} class={props.class} style={props.style} aria-label={props['aria-label']} />;
}
export function SpectrogramViewer(props: ViewerProps): JSX.Element {
  return <Viewer {...props} mount={mountSpectrogram} />;
}
export function WaveformViewer(
  props: Omit<ViewerProps, 'selectionMode'> & {
    selectionMode?: WaveformViewerOptions['selectionMode'];
    envelope?: WaveformViewerOptions['envelope'];
    loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
  },
): JSX.Element {
  return (
    <Viewer
      {...props}
      mount={(host, controller, options) =>
        mountWaveform(host, controller, {
          ...options,
          selectionMode: props.selectionMode,
          envelope: props.envelope,
          loadEnvelope: props.loadEnvelope,
        })
      }
    />
  );
}
