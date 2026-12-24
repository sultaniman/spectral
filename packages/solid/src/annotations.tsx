/** Standalone controlled annotation list and editor for Solid applications. */
import type { JSX } from '@solidjs/web';
import { createMemo, createRenderEffect, createSignal, For, Show, omit } from 'solid-js';
import {
  annotationChannelOptions,
  annotationEditorError,
  annotationNumberField,
  annotationPalette,
  annotationPlaybackAction,
  annotationRegionOptions,
  annotationRow,
  type AnnotationDraft,
  type AnnotationEditorOptions,
  type AnnotationNumberFieldKey,
  type AnnotationPanelOptions,
} from '@spectrals/viewer';
import { Button, Select } from './controls.js';

/** Host-controlled annotation actions and native section attributes. */
export type AnnotationPanelProps = AnnotationPanelOptions &
  Omit<JSX.HTMLAttributes<HTMLElement>, keyof AnnotationPanelOptions>;

/** Present a controlled collection without requiring a controller or plot context. */
export function AnnotationPanel(props: AnnotationPanelProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'annotations',
    'activeAnnotationId',
    'disabled',
    'playingAnnotationId',
    'playbackDisabled',
    'onSelect',
    'onAdd',
    'onEdit',
    'onImport',
    'onExport',
    'onPlay',
    'onStop',
    'onJump',
    'aria-label',
  );
  const selected = () =>
    local.annotations.find(({ id }) => id === local.activeAnnotationId);

  return (
    <section
      {...rest}
      aria-label={local['aria-label'] ?? 'Annotations'}
      data-spectral-component="annotation-panel"
      data-spectral-part="root"
    >
      <header data-spectral-part="heading">
        <h2>Annotations ({local.annotations.length})</h2>
      </header>
      <div data-spectral-part="actions">
        <Button variant="primary" disabled={local.disabled} onClick={() => local.onAdd()}>
          Add
        </Button>
        <Show when={local.onImport}>
          <Button disabled={local.disabled} onClick={() => local.onImport?.()}>
            Import
          </Button>
        </Show>
        <Show when={local.onExport}>
          <Button disabled={!local.annotations.length} onClick={() => local.onExport?.()}>
            Export
          </Button>
        </Show>
      </div>
      <Show
        when={local.annotations.length}
        fallback={<p data-spectral-part="empty">No annotations yet.</p>}
      >
        <ul
          data-spectral-part="list"
          data-spectral-playback={
            local.onPlay || local.onStop || local.onJump ? '' : undefined
          }
        >
          <For each={local.annotations}>
            {(annotation) => {
              const { label, detail, color } = annotationRow(annotation);
              const action = () => annotationPlaybackAction(annotation, label, local);
              return (
                <li>
                  <button
                    type="button"
                    data-spectral-part="item"
                    aria-pressed={
                      annotation.id === local.activeAnnotationId ? 'true' : 'false'
                    }
                    disabled={local.disabled}
                    onClick={() => local.onSelect(annotation.id)}
                    style={{ '--spectral-annotation-color': color }}
                  >
                    <span data-spectral-part="swatch" aria-hidden="true" />
                    <span data-spectral-part="item-text">
                      <span data-spectral-part="item-label">{label}</span>
                      <span data-spectral-part="item-detail">{detail}</span>
                    </span>
                  </button>
                  <Show when={action()}>
                    {(current) => (
                      <button
                        type="button"
                        data-spectral-part="playback-action"
                        data-spectral-action={current().kind}
                        aria-label={current().label}
                        title={current().label}
                        disabled={local.disabled || local.playbackDisabled}
                        onClick={() => current().invoke()}
                      >
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 16 16"
                          width="16"
                          height="16"
                        >
                          <path d={current().iconPath} fill="currentColor" />
                        </svg>
                      </button>
                    )}
                  </Show>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
      <Button
        disabled={local.disabled || !selected()}
        onClick={() => {
          const item = selected();
          if (item) local.onEdit(item.id);
        }}
      >
        Edit selected
      </Button>
    </section>
  );
}

/** Host-controlled draft editing and native form attributes. */
export type AnnotationEditorProps = AnnotationEditorOptions &
  Omit<
    JSX.FormHTMLAttributes<HTMLFormElement>,
    keyof AnnotationEditorOptions | 'onSubmit'
  >;

/** Render the same controlled form inline or within a host popover. */
export function AnnotationEditor(props: AnnotationEditorProps): JSX.Element {
  const local = props;
  const rest = omit(
    props,
    'draft',
    'bounds',
    'disabled',
    'error',
    'warning',
    'onChange',
    'onSave',
    'onCancel',
    'onDelete',
    'onReveal',
    'onUseSelection',
    'aria-label',
  );
  const [validationError, setValidationError] = createSignal<string>();
  const hasTime = () => local.draft.kind !== 'frequency-range';
  const hasFrequency = () =>
    local.draft.kind === 'frequency-range' || local.draft.kind === 'time-frequency';
  const change = <K extends keyof AnnotationDraft>(key: K, value: AnnotationDraft[K]) => {
    setValidationError(undefined);
    local.onChange({ ...local.draft, [key]: value });
  };

  function NumberField(props: { field: AnnotationNumberFieldKey }): JSX.Element {
    const [input, setInput] = createSignal<HTMLInputElement>();
    const field = createMemo(() => annotationNumberField(props.field, local.draft.kind));
    createRenderEffect(
      () => ({ element: input(), value: local.draft[props.field] }),
      ({ element, value }) => {
        // Preserve intermediate native input such as a trailing decimal point.
        if (element && element.value !== value) element.value = value;
      },
    );
    return (
      <label data-spectral-part="field">
        <span data-spectral-part="label">{field().label}</span>
        <input
          type="number"
          inputmode={field().inputMode}
          step={field().step}
          min="0"
          ref={setInput}
          onInput={(event) => change(props.field, event.currentTarget.value)}
        />
      </label>
    );
  }

  return (
    <form
      {...rest}
      aria-label={local['aria-label'] ?? 'Annotation editor'}
      data-spectral-component="annotation-editor"
      data-spectral-part="root"
      novalidate
      onSubmit={(event) => {
        event.preventDefault();
        const issue = annotationEditorError(local.draft, local.bounds);
        setValidationError(issue);
        if (!issue && !local.disabled) local.onSave(local.draft);
      }}
    >
      <header data-spectral-part="heading">
        <h3>{local.onDelete ? 'Edit annotation' : 'New annotation'}</h3>
        <Show when={local.onReveal}>
          <Button controlSize="sm" onClick={() => local.onReveal?.()}>
            Reveal
          </Button>
        </Show>
      </header>
      <fieldset data-spectral-part="fields" disabled={local.disabled}>
        <label data-spectral-part="field">
          <span data-spectral-part="label">Label</span>
          <input
            data-spectral-part="label-input"
            value={local.draft.label}
            onInput={(event) => change('label', event.currentTarget.value)}
          />
        </label>
        <label data-spectral-part="field">
          <span data-spectral-part="label">Type</span>
          <Select
            controlSize="sm"
            aria-label="Type"
            value={local.draft.kind}
            onChange={(event) =>
              change('kind', event.currentTarget.value as AnnotationDraft['kind'])
            }
          >
            <For each={annotationRegionOptions}>
              {({ value, label }) => <option value={value}>{label}</option>}
            </For>
          </Select>
        </label>
        <Show when={hasTime()}>
          <div data-spectral-part="field-row">
            <NumberField field="startSeconds" />
            <Show when={local.draft.kind !== 'time-point'}>
              <NumberField field="endSeconds" />
            </Show>
          </div>
        </Show>
        <Show when={hasFrequency()}>
          <div data-spectral-part="field-row">
            <NumberField field="minFrequencyHz" />
            <NumberField field="maxFrequencyHz" />
          </div>
          <Show
            when={local.bounds?.channelCount !== undefined}
            fallback={<NumberField field="channelIndex" />}
          >
            <label data-spectral-part="field">
              <span data-spectral-part="label">Channel</span>
              <Select
                controlSize="sm"
                aria-label="Channel"
                value={local.draft.channelIndex}
                onChange={(event) => change('channelIndex', event.currentTarget.value)}
              >
                <For
                  each={annotationChannelOptions(local.bounds?.channelCount ?? 0)}
                  keyed={false}
                >
                  {(option) => <option value={option().value}>{option().label}</option>}
                </For>
              </Select>
            </label>
          </Show>
        </Show>
        <Show when={local.onUseSelection}>
          <Button controlSize="sm" onClick={() => local.onUseSelection?.()}>
            Use current selection
          </Button>
        </Show>
        <div data-spectral-part="field">
          <span data-spectral-part="label">Color</span>
          <div role="group" aria-label="Annotation color" data-spectral-part="palette">
            <For each={annotationPalette}>
              {({ label, color }) => (
                <button
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={
                    local.draft.color?.toUpperCase() === color ? 'true' : 'false'
                  }
                  data-spectral-part="color-option"
                  style={{ '--spectral-annotation-color': color }}
                  onClick={() => change('color', color)}
                />
              )}
            </For>
            <input
              aria-label="Custom color"
              type="color"
              data-spectral-part="custom-color"
              value={local.draft.color ?? '#A3A3A3'}
              onInput={(event) =>
                change('color', event.currentTarget.value.toUpperCase())
              }
            />
          </div>
          <div data-spectral-part="color-details">
            <span>{local.draft.color ?? 'Theme'}</span>
            <Button
              variant="ghost"
              controlSize="sm"
              onClick={() => change('color', undefined)}
            >
              Theme default
            </Button>
          </div>
        </div>
      </fieldset>
      <Show when={validationError() || local.error}>
        <p role="alert" data-spectral-part="feedback">
          {validationError() || local.error}
        </p>
      </Show>
      <Show when={local.warning}>
        <p data-spectral-part="feedback">{local.warning}</p>
      </Show>
      <footer data-spectral-part="actions">
        <Show when={local.onDelete}>
          <span data-spectral-part="delete">
            <Button disabled={local.disabled} onClick={() => local.onDelete?.()}>
              Delete
            </Button>
          </span>
        </Show>
        <Button onClick={() => local.onCancel()}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={local.disabled}>
          {local.onDelete ? 'Save' : 'Create'}
        </Button>
      </footer>
    </form>
  );
}
