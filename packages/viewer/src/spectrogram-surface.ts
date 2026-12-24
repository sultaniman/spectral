/** Renders spectrogram content and manages its raster cache. */

import {
  createSpectrogramRasterCache,
  drawSpectrogram,
  resizeCanvas,
} from '@spectrals/render-canvas';
import { createTiledSpectrogramModel } from '@spectrals/visualization';
import type { PlotSnapshot } from './plot.js';

const wheelOverviewSettleMs = 100;

/** Owns the canvas raster cache and temporary overview used while navigation settles. */
export function createSpectrogramSurface(
  canvas: HTMLCanvasElement,
  requestDraw: () => void,
) {
  const win = canvas.ownerDocument.defaultView!;
  const rasterCache = createSpectrogramRasterCache();
  let source: unknown;
  let analysis: unknown;
  let viewport: PlotSnapshot['controller']['viewport'];
  let previewTimer: number | undefined;
  let overviewPreview = false;
  let previous: readonly unknown[] = [];
  let disposed = false;

  const cancelPreview = () => {
    if (previewTimer !== undefined) win.clearTimeout(previewTimer);
    previewTimer = undefined;
    overviewPreview = false;
  };

  return {
    draw(view: PlotSnapshot, wheelZoom: boolean) {
      if (disposed) return { hasData: false, contentDrawn: false };
      const s = view.controller;
      if (!wheelZoom) cancelPreview();
      const tiledModel = s.tiled?.model;
      const spectrogram = tiledModel ?? s.spectrogram;
      const currentAnalysis = tiledModel?.metadata ?? s.spectrogram;
      if (source !== s.source || analysis !== currentAnalysis) {
        rasterCache.clear();
        source = s.source;
        analysis = currentAnalysis;
        viewport = undefined;
        cancelPreview();
      }
      // Use the overview during rapid wheel navigation, then redraw detail after it settles.
      if (wheelZoom && tiledModel?.overview && viewport && s.viewport !== viewport) {
        cancelPreview();
        overviewPreview = true;
        previewTimer = win.setTimeout(() => {
          cancelPreview();
          if (!disposed) requestDraw();
        }, wheelOverviewSettleMs);
      }

      viewport = s.viewport;
      const useOverviewPreview =
        overviewPreview && !!tiledModel?.overview && !tiledModel.overviewActive;
      const displayOverview = tiledModel?.overviewActive || useOverviewPreview;
      const hasData =
        !s.disposed &&
        (s.tiled
          ? s.tiled.model.tiles.length > 0 || !!s.tiled.model.overview
          : !!s.spectrogram);
      // Interaction-only updates keep the same content key and avoid rerasterizing the canvas.
      const key = [
        s.disposed,
        s.source,
        currentAnalysis,
        displayOverview,
        tiledModel?.overview?.framesPerBucket,
        ...(tiledModel?.overview?.channels ?? []),
        ...(tiledModel && !displayOverview
          ? tiledModel.tiles.flatMap((tile) => [tile.startFrame, tile.result])
          : []),
        s.viewportModel,
        s.viewport,
        view.channelIndex,
        view.intensity,
        view.colorMap,
        view.width,
        view.height,
        view.devicePixelRatio,
      ];
      if (
        key.length === previous.length &&
        key.every((value, i) => value === previous[i])
      ) {
        return { hasData, contentDrawn: false };
      }
      // Resizing or drawing can mutate the canvas before a failure; publish the key only on success.
      previous = [];
      resizeCanvas(canvas, {
        cssWidth: view.width,
        cssHeight: view.height,
        devicePixelRatio: view.devicePixelRatio,
      });
      const context = canvas.getContext('2d');
      if (!context) return { hasData, contentDrawn: false };
      if (
        !hasData ||
        !spectrogram ||
        !view.intensity ||
        view.channelIndex === undefined
      ) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        previous = key;
        return { hasData, contentDrawn: false };
      }

      const model =
        useOverviewPreview && tiledModel
          ? createTiledSpectrogramModel(tiledModel.metadata, tiledModel.time.count, [], {
              overview: tiledModel.overview,
              preferOverview: true,
            })
          : spectrogram;
      drawSpectrogram(context, {
        model,
        viewportModel: s.viewportModel,
        viewport: s.viewport,
        channelIndex: view.channelIndex,
        intensity: view.intensity,
        colorMap: view.colorMap,
        rasterCache,
      });
      previous = key;
      return { hasData, contentDrawn: true };
    },
    getRasterCacheSnapshot: () => rasterCache.getSnapshot(),
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelPreview();
      rasterCache.clear();
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
