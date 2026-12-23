/** Accessible single-value slider parts backed by Ark UI. */
import { Slider } from '@ark-ui/react/slider';
import { forwardRef, type ComponentPropsWithoutRef } from 'react';

/** Controlled slider value, bounds, accessibility text, and change handler. */
export type RangeSliderProps = Omit<
  ComponentPropsWithoutRef<'div'>,
  'children' | 'defaultValue' | 'onChange'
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

/** Render a controlled, accessible single-value slider. */
export const RangeSlider = forwardRef<HTMLDivElement, RangeSliderProps>(
  function RangeSlider(
    {
      value,
      min,
      max,
      step,
      largeStep,
      disabled,
      valueText,
      onValueChange,
      'aria-label': label,
      'aria-labelledby': labelledBy,
      ...props
    },
    ref,
  ) {
    return (
      <Slider.Root
        {...props}
        ref={ref}
        value={[value]}
        min={min}
        max={max}
        step={step}
        largeStep={largeStep}
        disabled={disabled}
        onValueChange={({ value: next }) => {
          if (next[0] !== undefined) onValueChange(next[0]);
        }}
        data-spectral-component="range-slider"
        data-spectral-part="root"
      >
        <Slider.Control
          data-spectral-component="range-slider"
          data-spectral-part="control"
        >
          <Slider.Track data-spectral-component="range-slider" data-spectral-part="track">
            <Slider.Range
              data-spectral-component="range-slider"
              data-spectral-part="range"
            />
          </Slider.Track>
          <Slider.Thumb
            index={0}
            aria-label={label}
            aria-labelledby={labelledBy}
            aria-valuetext={valueText}
            data-spectral-component="range-slider"
            data-spectral-part="thumb"
          >
            <Slider.HiddenInput
              data-spectral-component="range-slider"
              data-spectral-part="input"
            />
          </Slider.Thumb>
        </Slider.Control>
      </Slider.Root>
    );
  },
);
