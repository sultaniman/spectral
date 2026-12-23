import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { ControllerSnapshot, SpectralController } from '@spectral/controller';
import { mountSpectrogram, mountWaveform } from '@spectral/viewer';
import type { PlotAxisVisibility, PlotDisplayOverrides, WaveformViewerOptions } from '@spectral/viewer';
import { useExternalSelector } from './selector.js';

const ControllerContext = createContext<SpectralController | undefined>(undefined);

export function SpectralProvider({ controller, children }: { controller: SpectralController; children: ReactNode }) {
  return <ControllerContext.Provider value={controller}>{children}</ControllerContext.Provider>;
}

export function useSpectralController(controller?: SpectralController): SpectralController {
  const context = useContext(ControllerContext);
  const resolved = controller ?? context;
  if (!resolved) throw new Error('A SpectralController or SpectralProvider is required');
  return resolved;
}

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
  onError?: (error: unknown) => void;
  onRender?: WaveformViewerOptions['onRender'];
  envelope?: WaveformViewerOptions['envelope'];
  loadEnvelope?: WaveformViewerOptions['loadEnvelope'];
}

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
  onError,
  onRender,
  envelope,
  loadEnvelope,
}: ViewerProps & { kind: 'spectrogram' | 'waveform' }) {
  const resolved = useSpectralController(controller);
  const host = useRef<HTMLDivElement>(null);
  const current = useRef({
    selectionMode,
    dragMode,
    display,
    axes,
    wheelZoom,
    onError,
    onRender,
    envelope,
    loadEnvelope,
  });
  current.current = { selectionMode, dragMode, display, axes, wheelZoom, onError, onRender, envelope, loadEnvelope };
  const update = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!host.current) return;
    if (kind === 'spectrogram') {
      const mounted = mountSpectrogram(host.current, resolved, { viewId, ...current.current });
      update.current = () => mounted.setOptions({ viewId, ...current.current });
      return () => {
        update.current = undefined;
        mounted();
      };
    }

    const options = () => ({
      ...current.current,
      viewId,
      selectionMode: current.current.selectionMode === 'time' ? ('time' as const) : undefined,
    });
    const mounted = mountWaveform(host.current, resolved, options());
    update.current = () => mounted.setOptions(options());
    return () => {
      update.current = undefined;
      mounted();
    };
  }, [kind, resolved, viewId]);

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
    onError,
    onRender,
    envelope,
    loadEnvelope,
  ]);
  return <div ref={host} className={className} style={style} aria-label={label} />;
}

export function SpectrogramViewer(props: ViewerProps) {
  return <Viewer {...props} kind="spectrogram" />;
}
export function WaveformViewer(props: ViewerProps) {
  return <Viewer {...props} kind="waveform" />;
}
