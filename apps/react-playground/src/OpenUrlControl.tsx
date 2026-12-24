import { useRef } from 'react';
import { Button } from '@spectrals/react';
import shell from '@spectrals/playground-shared/shell.module.css';

/** Prompt for a recording URL without expanding the header. */
export function OpenUrlControl({
  opening,
  onOpen,
}: {
  opening: boolean;
  onOpen?: (url: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <Button
        disabled={!onOpen}
        aria-haspopup="dialog"
        aria-disabled={opening || undefined}
        data-disabled={opening ? '' : undefined}
        onClick={(event) => {
          if (opening) return;

          event.currentTarget.focus();
          dialog.current?.showModal();
        }}
      >
        Open URL
      </Button>
      <dialog
        ref={dialog}
        className={shell.openUrlDialog}
        aria-label="Open audio from URL"
        data-audio-url-dialog=""
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const url = new FormData(event.currentTarget).get('url');
            if (!onOpen || opening || typeof url !== 'string') return;

            dialog.current?.close();
            void onOpen(url);
          }}
        >
          <label>
            Audio URL
            <input name="url" type="url" autoComplete="url" required />
          </label>
          <div className={shell.openUrlActions}>
            <Button onClick={() => dialog.current?.close()}>Cancel</Button>
            <Button variant="primary" type="submit">
              Open
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
