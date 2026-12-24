/** Renders waveform envelope geometry into an SVG surface. */

import type { WaveformEnvelopeResult } from '@spectrals/core';
import { drawWaveform } from '@spectrals/render-svg';
import type { WaveformStyle } from './index.js';
import type { PlotSnapshot } from './plot.js';

/** Draws borrowed waveform data into a caller-owned SVG surface. */
export function createWaveformSurface(svg: SVGSVGElement) {
  let previous: readonly unknown[] = [];
  let disposed = false;

  return {
    draw(
      view: PlotSnapshot,
      envelope: WaveformEnvelopeResult | undefined,
      style: WaveformStyle | undefined,
    ) {
      if (disposed) return { hasData: false, contentDrawn: false };
      const s = view.controller;
      const { width, height, channelIndex } = view;
      const hasData =
        !!envelope && !s.disposed && !!s.timeRange && channelIndex !== undefined;
      const key = [
        s.disposed,
        s.source,
        s.timeRange?.min,
        s.timeRange?.max,
        channelIndex,
        view.waveformAmplitudeLimit,
        style?.mode,
        style?.gapRatio,
        style?.minBarHeight,
        style?.borderRadius,
        envelope,
        width,
        height,
      ];
      if (
        key.length === previous.length &&
        key.every((value, i) => value === previous[i])
      ) {
        return { hasData, contentDrawn: false };
      }
      // Keep failed or partially applied SVG updates eligible for another draw.
      previous = [];

      if (
        !hasData ||
        !envelope ||
        !s.timeRange ||
        channelIndex === undefined ||
        width <= 0 ||
        height <= 0
      ) {
        svg.replaceChildren();
        previous = key;
        return { hasData, contentDrawn: false };
      }

      drawWaveform(svg, {
        ...style,
        borderRadius: style?.borderRadius ?? 0,
        envelope,
        timeSeconds: s.timeRange,
        width,
        height,
        channelIndex,
        amplitudeLimit: view.waveformAmplitudeLimit,
      });
      previous = key;
      return { hasData, contentDrawn: true };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      previous = [];
      svg.replaceChildren();
    },
  };
}
