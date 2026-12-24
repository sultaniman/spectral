# @spectral/controller

Shared audio analysis, display, navigation, selection, annotation, cursor, and playback
state for headless and browser applications. `createController` exposes snapshots and
actions. Use `selectAnalysisResource` and `createAnalysisActions` for dense or tiled
analysis state and actions.

```ts
import { createController, selectAnalysisResource } from '@spectral/controller';

const controller = createController();
const unsubscribe = controller.subscribe(() => {
  console.log(selectAnalysisResource(controller.getSnapshot()).status);
});
// Set a source and call analyze(executor) or startTiledAnalysis(options).
unsubscribe();
controller.dispose();
```

The caller owns source and result buffers. Executors should honor their `AbortSignal`.
Source replacement, cancellation, and disposal invalidate active analysis. Tiled providers
load viewport detail and optional overviews within configured budgets.

`setAnnotations`, `addAnnotation`, `updateAnnotation`, and `removeAnnotation` manage the
committed collection. `setActiveAnnotation` focuses a record, and `setAnnotationPreview`
publishes a temporary record across linked views during an edit. Pass `undefined` to clear
the preview. Persist or export the committed collection. Source replacement clears
annotation state.

See [headless controller](../../docs/adr/headless-controller.md),
[shared timeline and selectors](../../docs/adr/shared-timeline-and-selectors.md), and
[viewport-driven tile cache](../../docs/adr/viewport-driven-tile-cache.md).
