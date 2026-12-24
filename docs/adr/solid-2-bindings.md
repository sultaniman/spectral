# Solid 2 bindings

`@spectrals/solid` and the Solid playground use Solid 2, `@solidjs/web` and
`@solidjs/vite-plugin`. The playground uses Router 2 with the existing routes. The adapter
keeps the controller, viewer and player boundaries documented in
[React and Solid bindings](react-and-solid-bindings.md). The playground's route contract
is recorded in [Solid playground file routes](solid-playground-file-routes.md).

The published Ark UI Solid packages targeted Solid 1 when this upgrade was made. Solid
sliders use the browser's range input and keep the Spectral styling parts. The Solid
playground positions its nonmodal annotation editor against the existing plot anchors.
This revises the Solid choices in
[component styling and Ark UI](component-styling-and-ark-ui.md).
