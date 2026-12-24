/** Coordinate the recording actions registered with a playground header. */
import type { SpectralController } from '@spectrals/controller';
import type { SourceSession } from './source-session.js';
import { sourceChannelCount } from './workspace.js';

export type RecordingActions = Pick<SourceSession, 'loadSample' | 'openFile' | 'openUrl'>;

/** Reset viewer errors and protect edits before replacing a route's recording. */
export function createRecordingActions({
  controller,
  sourceSession,
  loadSample = sourceSession.loadSample,
  canReplace,
  clearViewerError,
  onMonoSource,
}: {
  controller: SpectralController;
  sourceSession: SourceSession;
  loadSample?: () => void;
  canReplace?: () => boolean;
  clearViewerError: () => void;
  onMonoSource?: () => void;
}): RecordingActions {
  function prepareReplacement() {
    if (canReplace && !canReplace()) return false;

    clearViewerError();
    return true;
  }

  async function openRecording(open: () => Promise<void>) {
    if (!prepareReplacement()) return;

    const previousSource = controller.getSnapshot().source;
    await open();

    const next = controller.getSnapshot();
    if (!next.disposed && next.source !== previousSource && sourceChannelCount(next) < 2)
      onMonoSource?.();
  }

  return {
    loadSample() {
      if (prepareReplacement()) loadSample();
    },
    openFile: (file) => openRecording(() => sourceSession.openFile(file)),
    openUrl: (url) => openRecording(() => sourceSession.openUrl(url)),
  };
}
