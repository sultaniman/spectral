/** Accessible single-value slider parts backed by a native range input. */
import type { JSX } from '@solidjs/web';
import { Show, omit } from 'solid-js';

/** Controlled slider value, bounds, accessibility text, and change handler. */
export type RangeSliderProps = Omit<
  JSX.HTMLAttributes<HTMLDivElement>,
  'children' | 'onChange'
> & {
  value: number;
  min: number;
  max: number;
  step?: number;
  largeStep?: number;
  disabled?: boolean;
  valueText?: string;
  onValueChange: (value: number) => void;
};

/** Render the shared accessible slider anatomy for range and player controls. */
export function SliderParts(
  props: RangeSliderProps & {
    component: 'range-slider' | 'seek-slider' | 'volume-slider';
    valueLabel?: string;
  },
): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'component',
    'value',
    'min',
    'max',
    'step',
    'largeStep',
    'disabled',
    'valueText',
    'valueLabel',
    'onValueChange',
    'aria-label',
    'aria-labelledby',
  );
  const fraction = () =>
    local.max > local.min
      ? Math.min(1, Math.max(0, (local.value - local.min) / (local.max - local.min)))
      : 0;
  const percent = () => `${fraction() * 100}%`;
  const changeByLargeStep: JSX.EventHandler<HTMLInputElement, KeyboardEvent> = (
    event,
  ) => {
    if (event.key !== 'PageUp' && event.key !== 'PageDown') return;

    event.preventDefault();
    const defaultStep = Math.max(local.step ?? 1, (local.max - local.min) * 0.1);
    const direction = event.key === 'PageUp' ? 1 : -1;
    const value = Math.max(
      local.min,
      Math.min(
        local.max,
        event.currentTarget.valueAsNumber + direction * (local.largeStep ?? defaultStep),
      ),
    );
    event.currentTarget.value = String(value);
    local.onValueChange(event.currentTarget.valueAsNumber);
  };

  return (
    <div
      {...rest}
      data-spectral-component={local.component}
      data-spectral-part="root"
      data-spectral-native-slider=""
      data-disabled={local.disabled ? '' : undefined}
    >
      <div data-spectral-component={local.component} data-spectral-part="control">
        <div data-spectral-component={local.component} data-spectral-part="track">
          <div
            data-spectral-component={local.component}
            data-spectral-part="range"
            style={{ 'inline-size': percent() }}
          />
          <span
            data-spectral-component={local.component}
            data-spectral-part="thumb"
            aria-hidden="true"
            style={{ 'inset-inline-start': percent() }}
          />
        </div>
        <input
          type="range"
          min={local.min}
          max={local.max}
          step={local.step}
          value={local.value}
          disabled={local.disabled}
          aria-label={local['aria-label']}
          aria-labelledby={local['aria-labelledby']}
          aria-valuemin={String(local.min)}
          aria-valuemax={String(local.max)}
          aria-valuenow={String(local.value)}
          aria-valuetext={local.valueText}
          data-spectral-component={local.component}
          data-spectral-part="input"
          onInput={(event) => local.onValueChange(event.currentTarget.valueAsNumber)}
          onKeyDown={changeByLargeStep}
        />
      </div>
      <Show when={local.valueLabel !== undefined}>
        <span
          data-spectral-component={local.component}
          data-spectral-part="value"
          aria-hidden="true"
        >
          {local.valueLabel}
        </span>
      </Show>
    </div>
  );
}

/** Render a controlled, accessible single-value slider. */
export function RangeSlider(props: RangeSliderProps): JSX.Element {
  return <SliderParts {...props} component="range-slider" />;
}
