import type { JSX } from '@solidjs/web';
/** Controller context, native subscriptions, and convenience viewer mounting. */
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
  untrack,
  type Accessor,
} from 'solid-js';
import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import {
  mountSpectrogram,
  mountWaveform,
  type WaveformViewerOptions,
} from '@spectrals/viewer';

const ControllerContext = createContext<Accessor<SpectralController> | null>(null);

/** Provide a borrowed controller to descendant bindings. */
export function SpectralProvider(props: {
  controller: SpectralController;
  children: JSX.Element;
}): JSX.Element {
  return (
    <ControllerContext value={() => props.controller}>{props.children}</ControllerContext>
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
  const [revision, setRevision] = createSignal(0);
  const snapshot = createMemo(() => {
    revision();
    return current().getSnapshot();
  });

  // Resubscribe when the controller accessor changes and close the previous subscription.
  createEffect(
    () => current(),
    (instance) => {
      if (instance.getSnapshot().disposed) return;

      const unsubscribe = instance.subscribe(() => setRevision((value) => value + 1));
      setRevision((value) => value + 1);
      return unsubscribe;
    },
  );
  return snapshot;
}

/** Subscribe to one controller value; equal selections retain their previous identity. */
export function createSpectralSelector<Selection>(
  selector: (snapshot: ControllerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  controller?: Accessor<SpectralController>,
): Accessor<Selection> {
  const snapshot = createSpectralSnapshot(controller);
  return createMemo(() => selector(snapshot()), { equals });
}

type SpectrogramOptions = NonNullable<Parameters<typeof mountSpectrogram>[2]>;
type ViewerOptions = SpectrogramOptions &
  Pick<
    WaveformViewerOptions,
    'waveformStyle' | 'envelope' | 'loadEnvelope' | 'onTimeTap' | 'onPlayheadScrub'
  >;
type ViewerUpdate = (options: ViewerOptions) => void;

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
  onTimeTap?: WaveformViewerOptions['onTimeTap'];
  onPlayheadScrub?: WaveformViewerOptions['onPlayheadScrub'];
  waveformStyle?: WaveformViewerOptions['waveformStyle'];
  envelope?: WaveformViewerOptions['envelope'];
  loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
};

/** Mount a convenience viewer and update its options without remounting. */
function Viewer(props: InternalViewerProps): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  const [update, setUpdate] = createSignal<ViewerUpdate>();
  const context = useContext(ControllerContext);
  const controller = () => {
    const instance = props.controller ?? context?.();
    if (!instance) throw new Error('A SpectralProvider or controller is required');
    return instance;
  };
  const options = (): ViewerOptions => ({
    viewId: props.viewId,
    selectionMode: props.selectionMode,
    dragMode: props.dragMode,
    display: props.display,
    axes: props.axes,
    wheelZoom: props.wheelZoom,
    annotationInteraction: props.annotationInteraction,
    onTimeTap: props.onTimeTap,
    onPlayheadScrub: props.onPlayheadScrub,
    waveformStyle: props.waveformStyle,
    onError: props.onError,
    onRender: props.onRender,
    envelope: props.envelope,
    loadEnvelope: props.loadEnvelope,
  });

  // Track viewer identity here; untracked options are updated by the separate effect below.
  createEffect(
    () => ({
      element: host(),
      instance: controller(),
      viewId: props.viewId,
      kind: props.kind,
    }),
    ({ element, instance, viewId, kind }) => {
      if (!element) return;

      if (kind === 'spectrogram') {
        const mounted = mountSpectrogram(element, instance, untrack(options));
        setUpdate(() => (next) => mounted.setOptions({ ...next, viewId }));
        return () => {
          setUpdate(undefined);
          mounted();
        };
      }

      const waveOptions = (next: ViewerOptions = options()) => ({
        ...next,
        viewId,
        selectionMode: next.selectionMode === 'time' ? ('time' as const) : undefined,
      });
      const mounted = mountWaveform(element, instance, untrack(waveOptions));
      setUpdate(() => (next) => mounted.setOptions(waveOptions(next)));
      return () => {
        setUpdate(undefined);
        mounted();
      };
    },
  );

  // Option changes update the mounted viewer without rebuilding its DOM.
  createEffect(
    () => ({ update: update(), next: options() }),
    ({ update: apply, next }) => apply?.(next),
  );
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
    onTimeTap?: WaveformViewerOptions['onTimeTap'];
    onPlayheadScrub?: WaveformViewerOptions['onPlayheadScrub'];
    waveformStyle?: WaveformViewerOptions['waveformStyle'];
    envelope?: WaveformViewerOptions['envelope'];
    loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
  },
): JSX.Element {
  return <Viewer {...props} kind="waveform" />;
}
