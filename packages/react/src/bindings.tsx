/** Controller context, native subscriptions, and convenience viewer mounting. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ControllerSnapshot, SpectralController } from '@spectrals/controller';
import { mountSpectrogram, mountWaveform } from '@spectrals/viewer';
import type {
  PlotAxisVisibility,
  PlotDisplayOverrides,
  WaveformViewerOptions,
} from '@spectrals/viewer';
import { useExternalSelector } from './selector.js';

const ControllerContext = createContext<SpectralController | undefined>(undefined);

/** Provide a borrowed controller to descendant bindings. */
export function SpectralProvider({
  controller,
  children,
}: {
  controller: SpectralController;
  children: ReactNode;
}) {
  return <ControllerContext value={controller}>{children}</ControllerContext>;
}

/** Resolve an explicitly supplied controller or the nearest provider. */
export function useSpectralController(
  controller?: SpectralController,
): SpectralController {
  const context = useContext(ControllerContext);
  const resolved = controller ?? context;
  if (!resolved) throw new Error('A SpectralController or SpectralProvider is required');
  return resolved;
}

/** Subscribe to the complete controller snapshot. */
export function useSpectralSnapshot(controller?: SpectralController): ControllerSnapshot {
  const resolved = useSpectralController(controller);
  const subscribe = useCallback(
    (listener: () => void) => {
      if (resolved.getSnapshot().disposed) return () => {};
      return resolved.subscribe(listener);
    },
    [resolved],
  );
  const getSnapshot = useCallback(() => resolved.getSnapshot(), [resolved]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Subscribe to one controller value; equal selections retain their previous identity. */
export function useSpectralSelector<Selection>(
  selector: (snapshot: ControllerSnapshot) => Selection,
  equals: (previous: Selection, next: Selection) => boolean = Object.is,
  controller?: SpectralController,
): Selection {
  const resolved = useSpectralController(controller);
  const subscribe = useCallback(
    (listener: () => void) => {
      if (resolved.getSnapshot().disposed) return () => {};
      return resolved.subscribe(listener);
    },
    [resolved],
  );
  const getSnapshot = useCallback(() => resolved.getSnapshot(), [resolved]);
  return useExternalSelector(subscribe, getSnapshot, selector, equals);
}

/** Options and host attributes for a convenience viewer. */
export interface ViewerProps {
  controller?: SpectralController;
  viewId?: string;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
  selectionMode?: 'time' | 'time-frequency';
  dragMode?: WaveformViewerOptions['dragMode'];
  display?: PlotDisplayOverrides;
  axes?: PlotAxisVisibility;
  wheelZoom?: WaveformViewerOptions['wheelZoom'];
  annotationInteraction?: WaveformViewerOptions['annotationInteraction'];
  onError?: (error: unknown) => void;
  onRender?: WaveformViewerOptions['onRender'];
  envelope?: WaveformViewerOptions['envelope'];
  loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
  waveformStyle?: WaveformViewerOptions['waveformStyle'];
}

/** Mount a convenience viewer and update its options without remounting. */
function Viewer({
  kind,
  controller,
  viewId,
  className,
  style,
  'aria-label': label,
  selectionMode,
  dragMode,
  display,
  axes,
  wheelZoom,
  annotationInteraction,
  onTimeTap,
  onPlayheadScrub,
  onError,
  onRender,
  envelope,
  loadEnvelope,
  waveformStyle,
}: ViewerProps &
  Pick<WaveformViewerOptions, 'onTimeTap' | 'onPlayheadScrub'> & {
    kind: 'spectrogram' | 'waveform';
  }) {
  const resolved = useSpectralController(controller);
  const host = useRef<HTMLDivElement>(null);
  // Keep the latest options available to the mount effect without remounting on every change.
  const current = useRef({
    selectionMode,
    dragMode,
    display,
    axes,
    wheelZoom,
    annotationInteraction,
    onTimeTap,
    onPlayheadScrub,
    onError,
    onRender,
    envelope,
    loadEnvelope,
    waveformStyle,
  });
  current.current = {
    selectionMode,
    dragMode,
    display,
    axes,
    wheelZoom,
    annotationInteraction,
    onTimeTap,
    onPlayheadScrub,
    onError,
    onRender,
    envelope,
    loadEnvelope,
    waveformStyle,
  };
  const update = useRef<(() => void) | undefined>(undefined);

  // A changed identity needs a new viewer; cleanup releases its DOM and subscriptions.
  useEffect(() => {
    if (!host.current) return;
    if (kind === 'spectrogram') {
      const mounted = mountSpectrogram(host.current, resolved, {
        viewId,
        ...current.current,
      });
      update.current = () => mounted.setOptions({ viewId, ...current.current });
      return () => {
        update.current = undefined;
        mounted();
      };
    }

    const options = () => ({
      ...current.current,
      viewId,
      selectionMode:
        current.current.selectionMode === 'time' ? ('time' as const) : undefined,
    });
    const mounted = mountWaveform(host.current, resolved, options());
    update.current = () => mounted.setOptions(options());
    return () => {
      update.current = undefined;
      mounted();
    };
  }, [kind, resolved, viewId]);

  // Presentation changes update the existing viewer separately from its lifecycle.
  useEffect(() => {
    update.current?.();
  }, [
    kind,
    resolved,
    viewId,
    selectionMode,
    dragMode,
    display,
    axes,
    wheelZoom,
    annotationInteraction,
    onTimeTap,
    onPlayheadScrub,
    onError,
    onRender,
    envelope,
    loadEnvelope,
    waveformStyle,
  ]);
  return <div ref={host} className={className} style={style} aria-label={label} />;
}

/** Mount the default spectrogram viewer and its visual layers. */
export function SpectrogramViewer(props: ViewerProps) {
  return <Viewer {...props} kind="spectrogram" />;
}
/** Mount the default waveform viewer and its visual layers. */
export function WaveformViewer(
  props: ViewerProps & Pick<WaveformViewerOptions, 'onTimeTap' | 'onPlayheadScrub'>,
) {
  return <Viewer {...props} kind="waveform" />;
}
