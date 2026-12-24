import type { JSX } from '@solidjs/web';
/** Native form controls with Spectral styling hooks. */
import { omit } from 'solid-js';

/** Supported sizes for the shared controls. */
export type ControlSize = 'sm' | 'md' | 'lg';

/** Native button attributes and Spectral appearance options. */
export type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'secondary' | 'primary' | 'ghost';
  controlSize?: ControlSize;
};

/** Render a styled native button. */
export function Button(props: ButtonProps): JSX.Element {
  const local = props;
  const rest = omit(props, 'variant', 'controlSize', 'type');
  return (
    <button
      {...rest}
      type={local.type ?? 'button'}
      data-spectral-component="button"
      data-spectral-part="root"
      data-spectral-variant={local.variant ?? 'secondary'}
      data-spectral-size={local.controlSize ?? 'md'}
    />
  );
}

/** Native select attributes and Spectral size option. */
export type SelectProps = JSX.SelectHTMLAttributes<HTMLSelectElement> & {
  controlSize?: ControlSize;
};

/** Render a styled native select. */
export function Select(props: SelectProps): JSX.Element {
  const local = props;
  const rest = omit(props, 'controlSize');
  return (
    <select
      {...rest}
      data-spectral-component="select"
      data-spectral-part="root"
      data-spectral-size={local.controlSize ?? 'md'}
    />
  );
}

/** Native checkbox attributes. */
export type CheckboxProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'type'>;

/** Render a styled native checkbox. */
export function Checkbox(props: CheckboxProps): JSX.Element {
  return (
    <input
      {...props}
      type="checkbox"
      data-spectral-component="checkbox"
      data-spectral-part="root"
    />
  );
}
