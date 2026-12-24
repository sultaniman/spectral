/** Own the resources for one mounted analysis or annotations page. */
import { createController } from '@spectrals/controller';
import { connectPlayer, createAnnotationPlayback, createPlayer } from '@spectrals/player';
import { createAnnotationAnchors } from './annotation-anchors.js';
import { createAnnotationWorkspace } from './annotation-workspace.js';
import { applyDemoAnnotations } from './demo-audio.js';
import { createSourceSession } from './source-session.js';

/** Create a session and let the framework choose when to load its sample. */
export function createAnalysisSession(annotatedSample: boolean) {
  const controller = createController();
  controller.setColorMap('grayscale');
  const player = createPlayer();
  const annotationPlayback = createAnnotationPlayback(player, controller);
  const disconnectPlayer = connectPlayer(player, controller, {
    followPlayback: true,
    followSelection: annotationPlayback.followSelection,
  });
  const sourceSession = createSourceSession({ controller, player, mode: 'spectrogram' });
  const annotationWorkspace = createAnnotationWorkspace(controller, {
    confirmDiscardDraft: () =>
      window.confirm('Discard unsaved annotation changes? Save or export them first.'),
  });
  const annotationAnchors = createAnnotationAnchors();
  let disposed = false;

  function loadSample() {
    if (disposed) return;

    sourceSession.loadSample();
    const { sourceId } = controller.getSnapshot();
    if (!annotatedSample || !sourceId || sourceSession.getSnapshot().error) return;

    applyDemoAnnotations(controller, sourceId);
    annotationWorkspace.acceptCurrentCollection();
  }

  function confirmDiscardAnnotations(message: string) {
    return !annotationWorkspace.hasUnsavedAnnotations() || window.confirm(message);
  }

  return {
    annotatedSample,
    controller,
    player,
    annotationPlayback,
    sourceSession,
    annotationWorkspace,
    annotationAnchors,
    loadSample,
    canReplaceSource: () =>
      confirmDiscardAnnotations(
        'Replace this recording? Current annotations and drafts will be discarded. Cancel to export them first.',
      ),
    canLeavePage: () =>
      confirmDiscardAnnotations(
        'Leave this page? Unsaved annotations and drafts will be discarded. Cancel to export them first.',
      ),
    dispose() {
      if (disposed) return;

      disposed = true;
      annotationPlayback.dispose();
      annotationWorkspace.dispose();
      sourceSession.dispose();
      disconnectPlayer();
      player.dispose();
      controller.dispose();
    },
  };
}

export type AnalysisSession = ReturnType<typeof createAnalysisSession>;
