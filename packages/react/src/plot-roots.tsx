/** Composable plot roots, snapshot subscriptions, and independently mounted visual parts. */
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, Ref } from 'react';
import type { SpectralController } from '@spectral/controller';
import {
  mountSpectrogramRoot,
  mountWaveformRoot,
  type PlotSnapshot,
  type SpectrogramViewerOptions,
  type WaveformViewerOptions,
} from '@spectral/viewer';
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
  ComponentPropsWithoutRef<'div'>,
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
  SpectrogramViewerOptions & {
    kind: 'waveform' | 'spectrogram';
    hostRef?: Ref<HTMLDivElement>;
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
      if (typeof props.hostRef === 'function') props.hostRef(element);
      else if (props.hostRef) props.hostRef.current = element;
    },
    [props.hostRef],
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
    props.onError,
    props.onRender,
    props.waveformStyle,
    props.envelope,
    props.loadEnvelope,
  ]);

  const {
    controller: _controller,
    kind: _kind,
    hostRef: _hostRef,
    viewId: _viewId,
    display: _display,
    axes: _axes,
    selectionMode: _selectionMode,
    dragMode: _dragMode,
    wheelZoom: _wheelZoom,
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
          <PlotContext.Provider value={mounted.root}>
            {props.children}
          </PlotContext.Provider>
        )}
    </div>
  );
}

/** Own a waveform plot and provide it to composable child parts. */
export const WaveformRoot = forwardRef<HTMLDivElement, WaveformRootProps>(
  function WaveformRoot(props, ref) {
    return <Root {...props} kind="waveform" hostRef={ref} />;
  },
);
/** Own a spectrogram plot and provide it to composable child parts. */
export const SpectrogramRoot = forwardRef<HTMLDivElement, SpectrogramRootProps>(
  function SpectrogramRoot(props, ref) {
    return <Root {...props} kind="spectrogram" hostRef={ref} />;
  },
);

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
    const oldClass = target.getAttribute('class');
    const oldLabel = target.getAttribute('aria-label');
    if (props.className)
      target.setAttribute('class', [oldClass, props.className].filter(Boolean).join(' '));
    const style = (target as HTMLElement | SVGElement).style;
    const savedStyles: [string, string, string][] = [];
    for (const [key, value] of Object.entries(props.style ?? {})) {
      const property = key.startsWith('--')
        ? key
        : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      savedStyles.push([
        property,
        style.getPropertyValue(property),
        style.getPropertyPriority(property),
      ]);
      const unitless =
        /^(opacity|z-index|font-weight|line-height|flex|flex-grow|flex-shrink|order|scale|stroke-opacity|fill-opacity)$/.test(
          property,
        );
      if (value !== undefined && value !== null)
        style.setProperty(
          property,
          typeof value === 'number' && value !== 0 && !unitless && !key.startsWith('--')
            ? `${value}px`
            : String(value),
        );
    }
    if (props['aria-label'] !== undefined)
      target.setAttribute('aria-label', props['aria-label']);
    return () => {
      for (const [property, value, priority] of savedStyles) {
        if (value) style.setProperty(property, value, priority);
        else style.removeProperty(property);
      }
      for (const [attribute, value] of [
        ['class', oldClass],
        ['aria-label', oldLabel],
      ] as const) {
        if (value === null) target.removeAttribute(attribute);
        else target.setAttribute(attribute, value);
      }
    };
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
