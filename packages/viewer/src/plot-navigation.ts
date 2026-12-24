/** Mount viewport controls independently of any plot's DOM. */
import type { SpectralController } from '@spectrals/controller';

export interface PlotNavigationOptions {
  /** Show frequency pan buttons when navigating a spectrogram. */
  readonly frequency?: boolean;
  /** The host's current drag mode and callback for the optional Pan toggle. */
  readonly panMode?: boolean;
  readonly onPanModeChange?: (enabled: boolean) => void;
}

export interface MountedPlotNavigation {
  setOptions(options: PlotNavigationOptions): void;
  dispose(): void;
}

/** Mount keyboard-accessible zoom and pan controls in a host chosen by the caller. */
export function mountPlotNavigation(
  host: HTMLElement,
  controller: SpectralController,
  initialOptions: PlotNavigationOptions = {},
): MountedPlotNavigation {
  const document = host.ownerDocument;
  const root = document.createElement('div');
  root.dataset.spectralComponent = 'plot-navigation';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Timeline navigation');

  let options = initialOptions;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  function button(
    label: string,
    text: string,
    action: () => void,
    appearance: 'text' | 'icon' = 'text',
  ): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.dataset.spectralComponent = 'button';
    element.dataset.spectralPart = 'root';
    element.title = label;
    element.setAttribute('aria-label', label);
    if (appearance === 'icon') {
      element.dataset.spectralIconOnly = '';
      const icon = document.createElement('span');
      icon.dataset.spectralPart = 'icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = text;
      element.append(icon);
    } else element.textContent = text;

    element.addEventListener('click', action, { signal });
    root.append(element);
    return element;
  }

  const zoomOut = button(
    'Zoom out',
    '−',
    () => controller.zoomTime({ factor: 0.5 }),
    'icon',
  );
  const zoomIn = button('Zoom in', '+', () => controller.zoomTime({ factor: 2 }), 'icon');
  const pan = button('Pan tool', 'Pan', () =>
    options.onPanModeChange?.(!options.panMode),
  );
  pan.title = 'Pan by dragging, or hold Ctrl or Command while dragging';
  const left = button('Pan left', '←', () => controller.panTime(-0.5), 'icon');
  const right = button('Pan right', '→', () => controller.panTime(0.5), 'icon');
  const up = button('Pan up', '↑', () => controller.pan({ frequency: 0.5 }), 'icon');
  const down = button('Pan down', '↓', () => controller.pan({ frequency: -0.5 }), 'icon');
  const selection = button('Zoom to selection', 'Zoom selection', () =>
    controller.fitSelection(),
  );
  const fit = button('Fit view', 'Fit', () => controller.resetViewport());

  function setDisabled(button: HTMLButtonElement, disabled: boolean): void {
    if (button.disabled !== disabled) button.disabled = disabled;
  }

  function update(): void {
    const state = controller.getSnapshot();
    const time = state.timeRange;
    const frequency = state.viewport?.frequencyHz;
    const timeBounds = state.viewportModel?.bounds.timeSeconds ?? {
      min: 0,
      max: state.sourceDurationSeconds ?? 0,
    };
    const frequencyBounds = state.viewportModel?.bounds.frequencyHz;
    const unavailable = state.disposed || !time;

    setDisabled(zoomOut, unavailable);
    setDisabled(zoomIn, unavailable);
    setDisabled(pan, unavailable);
    setDisabled(left, !time || state.disposed || time.min <= timeBounds.min);
    setDisabled(right, !time || state.disposed || time.max >= timeBounds.max);
    setDisabled(
      up,
      state.disposed ||
        !frequency ||
        !frequencyBounds ||
        frequency.max >= frequencyBounds.max,
    );
    setDisabled(
      down,
      state.disposed ||
        !frequency ||
        !frequencyBounds ||
        frequency.min <= frequencyBounds.min,
    );
    setDisabled(
      selection,
      unavailable || !state.selections.length || !!state.selectionPreview,
    );
    setDisabled(fit, unavailable);
  }

  function setOptions(next: PlotNavigationOptions): void {
    options = next;
    up.hidden = down.hidden = !options.frequency;
    pan.hidden = !options.onPanModeChange;
    pan.setAttribute('aria-pressed', String(options.panMode ?? false));
  }

  setOptions(initialOptions);
  update();
  host.append(root);
  const unsubscribe = controller.getSnapshot().disposed
    ? () => {}
    : controller.subscribe(update);

  return {
    setOptions,
    dispose() {
      if (signal.aborted) return;

      lifetime.abort();
      unsubscribe();
      root.remove();
    },
  };
}
