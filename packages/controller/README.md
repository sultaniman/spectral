# @spectral/controller

Headless shared state for audio sources, analysis, display, navigation, selections,
annotations, cursor and playback. `createController` exposes a snapshot store and actions;
views can subscribe to the same controller without depending on a framework or DOM.
`selectAnalysisResource` and `createAnalysisActions` provide a focused analysis projection
and actions, including tiled analysis.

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

Sources and result buffers are borrowed; callers retain their ownership. Replacing a
source, cancelling or disposing invalidates active analysis. Executors receive an
`AbortSignal` and should honor it; stale completions cannot replace current state. Tiled
providers load viewport-driven detail and optional overviews within configured budgets.
Unsubscribe listeners and dispose the controller when finished.

`setAnnotations`, `addAnnotation`, `updateAnnotation`, and `removeAnnotation` manage the
committed collection. `setActiveAnnotation` focuses a record, and `setAnnotationPreview`
publishes a temporary record across linked views during an edit. Pass `undefined` to clear
the preview. Persist or export the committed collection. Source replacement clears
annotation state.

See [headless controller](../../docs/adr/headless-controller.md),
[shared timeline and selectors](../../docs/adr/shared-timeline-and-selectors.md), and
[viewport-driven tile cache](../../docs/adr/viewport-driven-tile-cache.md). Package tests
live in `test/`.
