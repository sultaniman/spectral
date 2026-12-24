# @spectrals/controller

Install with `pnpm add @spectrals/controller`.

Share analysis, timeline position, selections, and annotations across plots and playback
controls. Use one controller per recording.

## Read and update the recording state

```ts
import {
  createController,
  selectAnalysisResource,
  type AnalysisExecutor,
  type ControllerSource,
} from '@spectrals/controller';

export function startAnalysis(source: ControllerSource, executor: AnalysisExecutor) {
  const controller = createController();
  controller.setSource(source);
  const unsubscribe = controller.subscribe(() => {
    console.log(selectAnalysisResource(controller.getSnapshot()).status);
  });
  const result = controller.analyze(executor);

  return {
    result,
    dispose() {
      unsubscribe();
      controller.dispose();
    },
  };
}
```

Pass decoded PCM or an `AudioSource` and an executor, such as a
[worker executor](https://github.com/sultaniman/spectral/blob/main/packages/workers/README.md#analyze-decoded-samples).
Await `result` and call `dispose()` when finished. To identify a recording for
annotations, pass its source IRI as the second argument to `setSource`. Use
`setResult(result, sourceId)` if you already have a scalar spectrogram. For long seekable
sources, start
[tiled analysis](https://github.com/sultaniman/spectral/blob/main/packages/workers/README.md#compute-spectrogram-tiles-as-the-view-moves).

`getSnapshot()` reads the current state. `subscribe(listener)` calls your listener on
changes and returns a cleanup function. Both can be passed directly as callbacks.
`selectAnalysisResource` reads progress, errors, and data coverage from a snapshot.
`createAnalysisActions` provides run, retry, and cancel functions.

The controller borrows the source and result arrays. Keep those arrays stable while
attached. Replacing the source or disposing the controller cancels work and clears
source-specific state. Executors receive an `AbortSignal` and should honor it.

## Link plots and playback

Use `setTimeRange`, `zoomTime`, `panTime`, or `fitTime` for shared time navigation. A
spectrogram can also use `setViewport`, `zoom`, `pan`, and `resetViewport` to navigate
time and frequency. `fitSelection` uses the committed selection by default.

Read `spectrogram` or `tiled.model` and the current viewport from the snapshot to build a
custom plot. Derive scales from `viewportModel.scales(viewport, positions)` using your
plot's own dimensions. Use
[the player connection](https://github.com/sultaniman/spectral/blob/main/packages/player/README.md)
to follow the media clock and selections.

## Commit or preview annotations

Call `setAnnotations` to replace a collection or use `addAnnotation`, `updateAnnotation`,
and `removeAnnotation` for changes by ID. `setActiveAnnotation` changes focus across
plots. To preview a draft across linked plots, pass it to `setAnnotationPreview`. Pass
`undefined` on Save or Cancel to clear the preview. Persist the committed collection from
`snapshot.annotations`.
[Headless controller design](https://github.com/sultaniman/spectral/blob/main/docs/adr/headless-controller.md)
