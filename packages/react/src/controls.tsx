/** Native form controls with Spectral styling hooks. */
import { forwardRef, type ComponentPropsWithoutRef } from 'react';

/** Supported sizes for the shared controls. */
export type ControlSize = 'sm' | 'md' | 'lg';

/** Native button attributes and Spectral appearance options. */
export type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: 'secondary' | 'primary' | 'ghost';
  controlSize?: ControlSize;
};

/** Render a styled native button. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', controlSize = 'md', type = 'button', ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      data-spectral-component="button"
      data-spectral-part="root"
      data-spectral-variant={variant}
      data-spectral-size={controlSize}
    />
  );
});

/** Native select attributes and Spectral size option. */
export type SelectProps = ComponentPropsWithoutRef<'select'> & {
  controlSize?: ControlSize;
};

/** Render a styled native select. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { controlSize = 'md', ...props },
  ref,
) {
  return (
    <select
      {...props}
      ref={ref}
      data-spectral-component="select"
      data-spectral-part="root"
      data-spectral-size={controlSize}
    />
  );
});

/** Native checkbox attributes. */
export type CheckboxProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'>;

/** Render a styled native checkbox. */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox(props, ref) {
    return (
      <input
        {...props}
        ref={ref}
        type="checkbox"
        data-spectral-component="checkbox"
        data-spectral-part="root"
      />
    );
  },
);
