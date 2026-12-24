/** Composable plot roots, snapshot subscriptions, and independently mounted visual parts. */
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ComponentPropsWithRef, CSSProperties, ReactNode } from 'react';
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
import { useExternalSelector } from './selector.js';

type PlotRoot =
  | ReturnType<typeof mountWaveformRoot>
  | ReturnType<typeof mountSpectrogramRoot>;
type PartName = Parameters<PlotRoot['mountPart']>[0];
const PlotContext = createContext<PlotRoot | undefined>(undefined);

/** Borrow the root's plot and waveform resource. The root owns their disposal. */
export function usePlotContext(): PlotRoot {
  const context = useContext(PlotContext);
  if (!context) throw new Error('A WaveformRoot or SpectrogramRoot is required');
  return context;
}

/** Subscribe to the enclosing plot snapshot. */
export function usePlotSnapshot(): PlotSnapshot {
  const { plot } = usePlotContext();
  const subscribe = useCallback(
    (listener: () => void) => plot.subscribe(listener),
    [plot],
  );
  const snapshot = useCallback(() => plot.getSnapshot(), [plot]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Subscribe to a selected plot value, retaining equal selections. */
export function usePlotSelector<Selection>(
  selector: (snapshot: PlotSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
): Selection {
  const { plot } = usePlotContext();
  const subscribe = useCallback(
    (listener: () => void) => plot.subscribe(listener),
    [plot],
  );
  const snapshot = useCallback(() => plot.getSnapshot(), [plot]);
  return useExternalSelector(subscribe, snapshot, selector, equals);
}

interface RootHostProps extends Omit<
  ComponentPropsWithRef<'div'>,
  keyof SpectrogramViewerOptions | keyof WaveformViewerOptions | 'children'
> {
  controller?: SpectralController;
  children?: ReactNode;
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
function Root(props: InternalRootProps) {
  const controller = useSpectralController(props.controller);
  const host = useRef<HTMLDivElement>(null);
  const setHost = useCallback(
    (element: HTMLDivElement | null) => {
      host.current = element;
      if (typeof props.ref === 'function') {
        const cleanup = props.ref(element);
        if (typeof cleanup === 'function') {
          return () => {
            host.current = null;
            cleanup();
          };
        }
      } else if (props.ref) {
        props.ref.current = element;
      }
    },
    [props.ref],
  );
  const [mounted, setMounted] = useState<{
    root: PlotRoot;
    controller: SpectralController;
    kind: InternalRootProps['kind'];
    viewId: string | undefined;
  }>();
  const active = useRef<PlotRoot | undefined>(undefined);
  const options = {
    viewId: props.viewId,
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
  };
  const current = useRef(options);
  current.current = options;

  // Mount before paint so children only receive a live root, and dispose on identity changes.
  useLayoutEffect(() => {
    if (!host.current) return;
    const root =
      props.kind === 'waveform'
        ? mountWaveformRoot(host.current, controller, {
            ...current.current,
            selectionMode: current.current.selectionMode === 'time' ? 'time' : undefined,
          })
        : mountSpectrogramRoot(host.current, controller, current.current);
    active.current = root;
    setMounted({ root, controller, kind: props.kind, viewId: props.viewId });
    return () => {
      if (active.current === root) active.current = undefined;
      root.dispose();
    };
  }, [controller, props.kind, props.viewId]);

  // Ignore a root already disposed by the preceding lifecycle effect.
  useLayoutEffect(() => {
    const root = mounted?.root;
    if (!root || active.current !== root) return;
    if (props.kind === 'waveform') {
      root.setOptions({
        ...options,
        selectionMode: options.selectionMode === 'time' ? 'time' : undefined,
      });
    } else {
      (root as ReturnType<typeof mountSpectrogramRoot>).setOptions(options);
    }
  }, [
    mounted,
    props.kind,
    props.viewId,
    props.display,
    props.axes,
    props.selectionMode,
    props.dragMode,
    props.wheelZoom,
    props.annotationInteraction,
    props.onTimeTap,
    props.onPlayheadScrub,
    props.onError,
    props.onRender,
    props.waveformStyle,
    props.envelope,
    props.loadEnvelope,
  ]);

  const {
    controller: _controller,
    kind: _kind,
    ref: _ref,
    viewId: _viewId,
    display: _display,
    axes: _axes,
    selectionMode: _selectionMode,
    dragMode: _dragMode,
    wheelZoom: _wheelZoom,
    annotationInteraction: _annotationInteraction,
    onTimeTap: _onTimeTap,
    onPlayheadScrub: _onPlayheadScrub,
    onError: _onError,
    onRender: _onRender,
    waveformStyle: _waveformStyle,
    envelope: _envelope,
    loadEnvelope: _loadEnvelope,
    children: _children,
    ...hostProps
  } = props;
  return (
    <div {...hostProps} ref={setHost}>
      {mounted &&
        mounted.controller === controller &&
        mounted.kind === props.kind &&
        mounted.viewId === props.viewId && (
          <PlotContext value={mounted.root}>{props.children}</PlotContext>
        )}
    </div>
  );
}

/** Own a waveform plot and provide it to composable child parts. */
export function WaveformRoot(props: WaveformRootProps) {
  return <Root {...props} kind="waveform" />;
}
/** Own a spectrogram plot and provide it to composable child parts. */
export function SpectrogramRoot(props: SpectrogramRootProps) {
  return <Root {...props} kind="spectrogram" />;
}

/** Optional host styling and accessible label for a visual part. */
export interface PlotPartProps {
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
}

/** Mount one viewer-owned visual part and restore overridden attributes on cleanup. */
function Part({
  name,
  kind,
  ...props
}: PlotPartProps & { name: PartName; kind?: 'waveform' | 'spectrogram' }) {
  const root = usePlotContext();
  const element = useRef<Element | undefined>(undefined);
  if (kind && root.plot.getSnapshot().kind !== kind)
    throw new Error(`${kind} part requires a ${kind} root`);

  // Each part owns only its mounted element and releases it independently.
  useLayoutEffect(() => {
    const part = root.mountPart(name);
    element.current = part.element;
    return () => {
      element.current = undefined;
      part.dispose();
    };
  }, [root, name]);

  // Restore viewer attributes when the caller's presentation overrides change or unmount.
  useLayoutEffect(() => {
    const target = element.current;
    if (!target) return;
    const styles = Object.entries(props.style ?? {}).map(([key, value]) => {
      const property = key.startsWith('--')
        ? key
        : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      const unitless =
        /^(opacity|z-index|font-weight|line-height|flex|flex-grow|flex-shrink|order|scale|stroke-opacity|fill-opacity)$/.test(
          property,
        );
      return {
        property,
        value:
          value === undefined || value === null
            ? undefined
            : typeof value === 'number' &&
                value !== 0 &&
                !unitless &&
                !key.startsWith('--')
              ? `${value}px`
              : String(value),
      };
    });
    return applyPartPresentation(target, {
      className: props.className,
      label: props['aria-label'],
      styles,
    });
  }, [root, name, props.className, props.style, props['aria-label']]);
  return null;
}

/** Mount the waveform rendering surface. */
export function WaveformSurface(props: PlotPartProps) {
  return <Part {...props} name="surface" kind="waveform" />;
}
/** Mount the spectrogram rendering surface. */
export function SpectrogramSurface(props: PlotPartProps) {
  return <Part {...props} name="surface" kind="spectrogram" />;
}
/** Mount the plot time axis. */
export function TimeAxis(props: PlotPartProps) {
  return <Part {...props} name="time-axis" />;
}
/** Mount the spectrogram frequency axis. */
export function FrequencyAxis(props: PlotPartProps) {
  return <Part {...props} name="vertical-axis" kind="spectrogram" />;
}
/** Mount the waveform amplitude axis. */
export function AmplitudeAxis(props: PlotPartProps) {
  return <Part {...props} name="vertical-axis" kind="waveform" />;
}
/** Mount the synchronized playback position overlay. */
export function Playhead(props: PlotPartProps) {
  return <Part {...props} name="playhead" />;
}
/** Mount the synchronized cursor overlay. */
export function CursorLayer(props: PlotPartProps) {
  return <Part {...props} name="cursor" />;
}
/** Mount the selection overlay and its interaction handles. */
export function SelectionLayer(props: PlotPartProps) {
  return <Part {...props} name="selection" />;
}
/** Mount the persistent annotation overlay. */
export function AnnotationLayer(props: PlotPartProps) {
  return <Part {...props} name="annotations" />;
}
/** Mount the plot loading indicator. */
export function LoadingIndicator(props: PlotPartProps) {
  return <Part {...props} name="loading" />;
}
