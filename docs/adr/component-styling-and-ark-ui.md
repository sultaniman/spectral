# Component styling and Ark UI

**Status** Accepted. [Solid 2 bindings](solid-2-bindings.md) supersedes the Solid-specific
implementation choices below. See the
[current framework baseline](framework-version-baseline.md) for supported versions.

## Context

The [React and Solid bindings](react-and-solid-bindings.md) expose the same headless
controller and custom visualization capabilities. The
[component building blocks plan](../plans/component-building-blocks.md) extends these
bindings with independent playback controls, plot surfaces, tracking, selection and
annotation components. Applications need control over layout, appearance and individual
component parts while preserving interaction behavior across frameworks.

Base UI and Ariakit both provide unstyled React controls. Base UI includes a multipart
slider with multiple thumbs, which fits Spectral's transport and range controls. Ark UI
provides comparable headless controls through official React and Solid packages built on
common Zag.js interaction logic. It also exposes named parts and state attributes that can
support shared styling recipes.

## Decision

Use `@ark-ui/react` and `@ark-ui/solid` within the corresponding framework binding
packages for complex controls, including sliders, multi-thumb ranges, custom selects,
menus and popovers. Use native HTML elements for buttons, inputs, and readouts. Select
headless control versions that support the framework baseline.

The Spectral controller and player remain the authoritative sources of playback, analysis,
display and interaction values. Bind controlled Ark UI components to their actions and
snapshots. Keep the plot geometry, data surfaces, numerical readouts and overlays in the
existing visualization, renderer and viewer layers. Headless packages remain independent
of UI libraries.

Publish equivalent Spectral styling contracts for both adapters, including native
class/style props, documented `data-spectral-component`, `data-spectral-part` and state
attributes, and composable parts and custom content. Preserve Ark UI's own functional
attributes. Ship one opt-in plain-CSS baseline from `@spectrals/viewer/styles.css`, with
equivalent `@spectrals/react/styles.css` and `@spectrals/solid/styles.css` entry points.
The baseline uses low-specificity, layered selectors, namespaced custom properties, and
optional `data-spectral-theme="light"` or `"dark"` scopes. Applications can override
tokens per instance, use local component styles, or omit the baseline entirely. Consumers
import the stylesheet explicitly.

Both adapters export standalone controlled `AnnotationPanel` and `AnnotationEditor`
components with explicit collection, draft, and action props. Applications supply file I/O
and persistence. The playgrounds mount the panel in the inspector and the editor in an Ark
UI nonmodal popover, using projected source coordinates as a virtual anchor. The shared
renderer and `AnnotationLayer` own annotation geometry and appearance, and the form owns
only its controlled draft inputs and validation feedback.

Plot roots can opt into annotation selection and resizing through `annotationInteraction`.
The playgrounds use one draft for plot gestures and numeric inputs. The annotation layer
draws the controller's preview and active resize handles. Selection gestures and playback
stay independent of the draft.

Use CSS for HTML and SVG presentation. Use typed rendering/display options for raster
pixel appearance and shared geometry. Resolve any theme-derived raster settings at the
browser integration boundary, with changes invalidating only the affected render
resources. Preserve the existing
[intensity and color mapping](intensity-and-color-mapping.md) and
[axis](axis-ticks-and-svg-labels.md) contracts.

## Consequences

- The adapters share styling conventions and accessible interactive behavior while
  retaining framework-native lifecycles and public Spectral contracts.
- Ark UI is a dependency of the framework bindings. Its supported versions, bundle impact
  and interaction compatibility must be verified when the component implementations are
  introduced.
- The component anatomy and named style hooks become part of the public interface and need
  compatibility checks. Applications can use the native player and controller APIs for
  their own components.
- The React and Solid playgrounds will demonstrate the same component gallery and opt-in
  recipes, including themes, local overrides and application-defined content.

## Initial implementation

Both binding packages pin Ark UI 5.40.3 and externalize their framework dependency in
library builds. They export `PlayPauseButton`, `StopButton`, `SeekSlider`, `CurrentTime`,
`Duration`, `VolumeSlider`, `MuteButton`, `PlaybackRateSelect`, `LoopToggle` and
`PlayerStatus`. Each control accepts an explicit player or uses `PlayerProvider`.
`CurrentTime` and `Duration` accept a formatter, and `PlaybackRateSelect` accepts a list
of playback rates. Static controls and frequently updated time values subscribe
independently through the selector APIs.

The root styling parts use the kebab-case component name and `data-spectral-part="root"`.
Sliders also expose `control`, `track`, `range`, `thumb` and `input` parts. Play/pause,
mute and player status expose their current `data-spectral-state`. The seek slider uses a
0.01-second step and a larger keyboard step based on the source duration. The volume
slider uses a 0.01 step and a 0.1 large step.

The baseline supports `--spectral-accent`, `--spectral-control-radius`,
`--spectral-slider-track-height`, `--spectral-slider-track` and
`--spectral-slider-thumb-size` overrides alongside plot and typography tokens. Both
playgrounds import the shared recipe, start with the monochrome dark theme and offer a
monochrome light alternative. The playgrounds choose the grayscale spectrogram palette at
startup independently of the CSS theme. Browser tests verify transport behavior, keyboard
seeking and volume, independent theme scopes and style overrides, and synchronized
rendering.

The shared recipe defines text sizes, font weights, line heights, spacing, control heights
and slider geometry. React and Solid both expose `Button`, `Select`, `Checkbox` and
controlled `RangeSlider` with the same styling parts and tokens. Player and inspector
sliders expose matching styling hooks. The shared waveform viewer accepts `waveformStyle`
geometry options, and both bindings forward them to the existing renderer without
remounting or re-extracting the envelope.

The monochrome themes use square corners by default. `--spectral-radius` supplies the
common radius, with individual overrides for controls, checkboxes, slider tracks and
thumbs, panels, plots, charts, tabs and tab groups, badges, legends, status indicators,
brand marks, errors and selection handles. These use `--spectral-<part>-radius` tokens,
including `--spectral-control-radius`, `--spectral-slider-track-radius` and
`--spectral-slider-thumb-radius`. Native and Ark UI controls share the radius tokens.

Waveform viewer bars are square by default. Explicit waveform geometry presets can set
rounded bars, and `--spectral-waveform-bar-radius` can override their rendered corner
radius through CSS. Selection handles also expose `--spectral-selection-handle-radius`.

Waveform and spectrogram trackers expose `--spectral-playhead` and `--spectral-cursor` for
color. Set `--spectral-playhead-stroke-width`, `--spectral-playhead-dasharray`,
`--spectral-playhead-opacity` and the corresponding `--spectral-cursor-*` properties to
customize the line weight, pattern and opacity. `--spectral-raster-playhead` and
`--spectral-raster-cursor` optionally override the colors on spectrograms. These variables
can be scoped to one viewer or inherited across a synchronized workspace.

The playgrounds use Vite CSS Modules for shell, workspace, inspector, navigation, player
and standalone layouts. Shared layouts are owned by `apps/shared`. The application
stylesheet establishes explicit cascade layers for theme aliases, base rules and shared
primitives. Modules use native CSS nesting, logical properties, intrinsic sizing and
container queries for responsive composition. The optional public stylesheet retains
stable data-part selectors and inheritable theme variables.

Viewers expose `data-spectral-busy` and `aria-busy` during spectrogram analysis or
waveform extraction. Their `loading` part reports work in an empty plot, while loaded data
remains visible during refinement. The baseline uses a pulsing edge indicator,
configurable with `--spectral-loading-color`, `--spectral-loading-indicator-height`,
`--spectral-loading-pulse-duration`, `--spectral-loading-pulse-min-opacity` and
`--spectral-loading-label-color`. The playgrounds show the same pulse during file decoding
and report analysis progress when available. Reduced-motion preferences disable the
animation and retain the steady indicator.

Icon-only buttons opt into the shared square-button recipe with `data-spectral-icon-only`,
and their icon can use `data-spectral-part="icon"`. Both use the standard control size and
the `--spectral-icon-size` token. The same recipe applies to the playback and navigation
buttons in both playgrounds.

`VolumeSlider` can display its current percentage using `showValue` and exposes the
readout as `data-spectral-part="value"`. The player retains its volume while muted. The
slider exposes the muted state, announces it alongside the percentage, and unmutes on a
positive user adjustment. `MuteButton` exposes the zero, low or high volume level through
`data-spectral-volume-level` for speaker icon styling. The baseline offers muted slider
color tokens, and the playgrounds set their volume group width with
`--spectral-volume-control-width`.

Viewers release the gutter of a hidden axis by default. Set `axes.reserveSpace` for linked
plots that must preserve matching plot rectangles when their axes are toggled
independently. The default symmetric plot padding is controlled by
`--spectral-plot-padding-inline` and `--spectral-plot-padding-block`. The axis gutters use
`--spectral-vertical-axis-gutter` and `--spectral-time-axis-gutter`.

## References

- [Ark UI](https://ark-ui.com/)
- [Ark UI styling](https://ark-ui.com/docs/guides/styling)
- [Ark UI Slider](https://ark-ui.com/docs/components/slider)
- [Base UI components](https://base-ui.com/react/overview/about)
- [Ariakit components](https://ariakit.com/components)
