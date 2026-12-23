import { Slider } from '@ark-ui/solid/slider';
import { Show, splitProps, type JSX } from 'solid-js';

export type RangeSliderProps = Omit<JSX.HTMLAttributes<HTMLDivElement>, 'children' | 'onChange'> & {
  value: number;
  min: number;
  max: number;
  step?: number;
  largeStep?: number;
  disabled?: boolean;
  valueText?: string;
  onValueChange: (value: number) => void;
};

export function SliderParts(
  props: RangeSliderProps & { component: 'range-slider' | 'seek-slider' | 'volume-slider'; valueLabel?: string },
): JSX.Element {
  const [local, rest] = splitProps(props, [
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
  ]);

  return (
    <Slider.Root
      {...rest}
      value={[local.value]}
      min={local.min}
      max={local.max}
      step={local.step}
      largeStep={local.largeStep}
      disabled={local.disabled}
      onValueChange={({ value }) => {
        if (value[0] !== undefined) local.onValueChange(value[0]);
      }}
      data-spectral-component={local.component}
      data-spectral-part="root"
    >
      <Slider.Control data-spectral-component={local.component} data-spectral-part="control">
        <Slider.Track data-spectral-component={local.component} data-spectral-part="track">
          <Slider.Range data-spectral-component={local.component} data-spectral-part="range" />
        </Slider.Track>
        <Slider.Thumb
          index={0}
          aria-label={local['aria-label']}
          aria-labelledby={local['aria-labelledby']}
          aria-valuetext={local.valueText}
          data-spectral-component={local.component}
          data-spectral-part="thumb"
        >
          <Slider.HiddenInput data-spectral-component={local.component} data-spectral-part="input" />
        </Slider.Thumb>
      </Slider.Control>
      <Show when={local.valueLabel !== undefined}>
        <span data-spectral-component={local.component} data-spectral-part="value" aria-hidden="true">
          {local.valueLabel}
        </span>
      </Show>
    </Slider.Root>
  );
}

export function RangeSlider(props: RangeSliderProps): JSX.Element {
  return <SliderParts {...props} component="range-slider" />;
}
