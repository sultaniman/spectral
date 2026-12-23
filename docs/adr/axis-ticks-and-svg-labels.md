# Axis ticks and SVG labels

**Status** Accepted.

## Decision

Generate labeled ticks in `@spectral/visualization` using the same coordinate scales as
the plot. Each tick exposes its numerical value, projected position, and label. Use
`drawAxis` from `@spectral/render-svg` to draw the baseline, tick marks, and labels inside
a caller-owned SVG group. Applications can use the same tick records for custom React,
Solid, Canvas, or other visuals.

## Context

Tick placement should follow a view's zoom, pan, and display scale without changing the
PCM samples, STFT frames, FFT bins, or Mel bands. Time ticks must align when waveform and
spectrogram share a time range and horizontal positions. Axes also need room for labels
outside the data plot and an independent redraw target.

## Consequences

- `createTimeTicks` projects seconds through a linear time scale. `createAmplitudeTicks`
  projects PCM values through a linear amplitude scale. For a waveform, use the displayed
  `[-amplitudeLimit, amplitudeLimit]` domain and position the high end at the top. Linear
  steps follow a zero-anchored 1–2–5 sequence.
  [D3 tick conventions](https://d3js.org/d3-array/ticks).
- `createFrequencyTicks` uses the viewport's frequency scale and its convention. Linear
  views use nice hertz steps and can include DC. Broad logarithmic views use powers of ten
  and add 2 and 5 within a decade when the available spacing permits. Zoomed views
  spanning less than a decade use nice hertz steps. HTK and Slaney views use nice steps in
  the selected Mel domain and convert the values back to hertz for projection and labels.
- Output follows ascending data values even when projected positions descend. Spacing is
  measured after projection. Defaults are 80 position units for time and 36 for frequency
  and amplitude. Callers can override `minSpacing` and supply a label formatter. Time
  labels default to seconds, frequency to Hz or kHz, and amplitude to plain numbers in the
  caller's PCM units. Spacing uses coordinate distances and does not measure rendered
  text.
- SVG axes draw on any side using an explicit baseline offset, tick length, and label gap.
  The caller sizes and positions the SVG, reserves label margins, and controls style
  through CSS. When using `drawWaveform`, put the axes in a separate SVG overlay or
  alongside the waveform SVG so both layers can redraw independently.
  [SVG text alignment](https://www.w3.org/TR/SVG2/text.html#TextAnchorProperty).

## Verification

Unit tests exercise decimal boundaries, cropped ranges, spacing on descending axes,
logarithmic zoom, both Mel conventions, and custom labels. The Chromium integration test
compares the rendered time tick positions for waveform and spectrogram and checks that
axis redraws preserve the waveform and sibling elements.
