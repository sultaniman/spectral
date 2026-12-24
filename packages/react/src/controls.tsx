/** Native form controls with Spectral styling hooks. */
import type { ComponentPropsWithRef } from 'react';

/** Supported sizes for the shared controls. */
export type ControlSize = 'sm' | 'md' | 'lg';

/** Native button attributes and Spectral appearance options. */
export type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'secondary' | 'primary' | 'ghost';
  controlSize?: ControlSize;
};

/** Render a styled native button. */
export function Button({
  variant = 'secondary',
  controlSize = 'md',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      data-spectral-component="button"
      data-spectral-part="root"
      data-spectral-variant={variant}
      data-spectral-size={controlSize}
    />
  );
}

/** Native select attributes and Spectral size option. */
export type SelectProps = ComponentPropsWithRef<'select'> & {
  controlSize?: ControlSize;
};

/** Render a styled native select. */
export function Select({ controlSize = 'md', ...props }: SelectProps) {
  return (
    <select
      {...props}
      data-spectral-component="select"
      data-spectral-part="root"
      data-spectral-size={controlSize}
    />
  );
}

/** Native checkbox attributes. */
export type CheckboxProps = Omit<ComponentPropsWithRef<'input'>, 'type'>;

/** Render a styled native checkbox. */
export function Checkbox(props: CheckboxProps) {
  return (
    <input
      {...props}
      type="checkbox"
      data-spectral-component="checkbox"
      data-spectral-part="root"
    />
  );
}
