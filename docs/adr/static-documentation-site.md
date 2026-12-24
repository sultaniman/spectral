# Static documentation site

## Decision

Build the documentation from the top-level `docs/` workspace with Fumadocs MDX, the Black
preset, and Next.js static export. Use `/` for the landing page and `/docs/` for the guide
routes. Keep the published guides in `docs/content/` alongside the repository guides,
specs, and ADRs. Link to the package READMEs for API reference. Ship the search index and
the demo recording with the HTML and assets so the host can serve static files.

Self-host the regular
[OpenMono 1.002](https://github.com/anomalyco/openmono/releases/tag/v1.002) face for code
and measurements. Ship its license and a WOFF2 subset for Latin, Greek, and technical
symbols. Use the self-hosted upright variable face from
[Source Sans 3.052](https://github.com/adobe-fonts/source-sans/releases/tag/3.052R) for
prose at weight 400 and headings and navigation at weight 600.

Mount the inline examples on demand. They use the browser session and React bindings for
playback and plots, and the shared annotation workspace for draft editing and export. Each
demo owns its session and disposes it when closed. The build toolchain is scoped to the
docs workspace. Audio decoding and annotation editing run in the browser.
