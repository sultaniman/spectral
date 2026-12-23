import { splitProps, type JSX } from 'solid-js';

export type ControlSize = 'sm' | 'md' | 'lg';

export type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'secondary' | 'primary' | 'ghost';
  controlSize?: ControlSize;
};

export function Button(props: ButtonProps): JSX.Element {
  const [local, rest] = splitProps(props, ['variant', 'controlSize', 'type']);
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

export type SelectProps = JSX.SelectHTMLAttributes<HTMLSelectElement> & { controlSize?: ControlSize };

export function Select(props: SelectProps): JSX.Element {
  const [local, rest] = splitProps(props, ['controlSize']);
  return (
    <select
      {...rest}
      data-spectral-component="select"
      data-spectral-part="root"
      data-spectral-size={local.controlSize ?? 'md'}
    />
  );
}

export type CheckboxProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'type'>;

export function Checkbox(props: CheckboxProps): JSX.Element {
  return <input {...props} type="checkbox" data-spectral-component="checkbox" data-spectral-part="root" />;
}
