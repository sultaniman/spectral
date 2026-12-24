import { createEffect } from 'solid-js';
import { Button } from '@spectrals/solid';
import shell from '@spectrals/playground-shared/shell.module.css';

/** Prompt for a recording URL without expanding the header. */
export function OpenUrlControl(props: {
  opening?: boolean;
  onOpen?: (url: string) => void | Promise<void>;
}) {
  let dialog!: HTMLDialogElement;
  createEffect(
    () => props.onOpen,
    (onOpen) => {
      if (!onOpen && dialog.open) dialog.close();
    },
  );

  return (
    <>
      <Button
        disabled={!props.onOpen}
        aria-haspopup="dialog"
        aria-disabled={props.opening ? 'true' : undefined}
        data-disabled={props.opening ? '' : undefined}
        onClick={(event) => {
          if (props.opening || !props.onOpen) return;

          event.currentTarget.focus();
          dialog.showModal();
        }}
      >
        Open URL
      </Button>
      <dialog
        ref={(element) => {
          dialog = element;
        }}
        class={shell.openUrlDialog}
        aria-label="Open audio from URL"
        data-audio-url-dialog=""
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const url = new FormData(event.currentTarget).get('url');
            if (props.opening || !props.onOpen || typeof url !== 'string') return;

            dialog.close();
            void props.onOpen(url);
          }}
        >
          <label>
            Audio URL
            <input name="url" type="url" autocomplete="url" required />
          </label>
          <div class={shell.openUrlActions}>
            <Button onClick={() => dialog.close()}>Cancel</Button>
            <Button variant="primary" type="submit">
              Open
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
