# Develop in the Spectral workspace

Use Node.js 24 and the pnpm version pinned in [package.json](../package.json). Run
commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
```

The libraries in `packages/` export JavaScript and types from `dist/`. Build before
opening a playground, running the headless example, or running browser tests. Rebuild a
package after editing its source. Playground app files reload through Vite's dev server.

## Build and run one target

The trailing `...` in a pnpm filter includes workspace dependencies.

```sh
pnpm --filter '@spectral/solid-playground...' build
pnpm --filter @spectral/solid-playground dev
```

Use the equivalent `@spectral/react-playground` or `@spectral/browser-example` filter for
those apps. For DSP only, run `pnpm --filter @spectral/core build` and
`node --import tsx packages/core/examples/headless.ts`.

## Where to make changes

| Change                                            | Location                                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PCM, STFT, features, envelopes                    | [`packages/core`](../packages/core/)                                                                                                                        |
| Audio file parsing and decoding                   | [`packages/audio-file`](../packages/audio-file/)                                                                                                            |
| Viewports, scales, renderers, and DOM interaction | [`packages/visualization`](../packages/visualization/), [Canvas](../packages/render-canvas/), [SVG](../packages/render-svg/), [viewer](../packages/viewer/) |
| Shared analysis state, work queues, playback      | [controller](../packages/controller/), [workers](../packages/workers/), [player](../packages/player/)                                                       |
| Native annotation model and JSON-LD               | [`packages/annotations`](../packages/annotations/)                                                                                                          |
| App integrations and public example code          | [browser](../packages/browser/), [React](../packages/react/), [Solid](../packages/solid/), [apps](../apps/)                                                 |
| Reference fixtures and integration tests          | [validation](../validation/), [tests](../tests/)                                                                                                            |

Import packages through their public entry points. Keep production packages compatible
with browsers and keep DSP independent of the DOM and frameworks. Change shared behavior
in the controller or viewer so the framework adapters can reuse it.

Declare third-party dependencies in the packages that use them. Put their versions in
[pnpm-workspace.yaml](../pnpm-workspace.yaml) and use `catalog:` in package manifests. Use
`workspace:*` for Spectral dependencies. Keep workspace-wide tools in the root
`package.json` and regenerate `pnpm-lock.yaml` after changing dependencies.

## Check a change

Run package-local tests and type checking while editing. For example:

```sh
pnpm exec vitest run packages/controller/test
pnpm --filter @spectral/controller typecheck
```

Run workspace checks before submitting a change.

```sh
pnpm format:check
pnpm lint
pnpm knip
pnpm test
pnpm typecheck
pnpm build
```

Vitest runs unit and numerical tests against source. Playwright runs browser tests against
built apps and packages. After building, install Chromium's headless shell for the
workspace's Playwright version.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:browser
```

Pass a spec path to run one browser scenario, for example
`pnpm test:browser tests/browser/browser-embed.spec.ts`. On Linux, CI adds `--with-deps`
to install required system libraries. See [browser test setup](../tests/browser/README.md)
for fixture compilation and spec type checking.

## Reproduce numerical results

The normal test run uses committed fixtures. To regenerate STFT fixtures, use Python 3.12
and the dependencies pinned in
[validation/python/requirements.txt](../validation/python/requirements.txt).

```sh
venv_dir=$(mktemp -d)
python3.12 -m venv "$venv_dir"
"$venv_dir/bin/python" -m pip install -r validation/python/requirements.txt
"$venv_dir/bin/python" validation/python/generate_stft_fixtures.py
pnpm exec oxfmt validation/fixtures/stft.json
pnpm validation:stft:report
```

Review the fixture and report diff. For other transforms, see the
[numerical recipes](../packages/README.md#reproduce-numerical-validation). Run benchmarks
with [the browser benchmark runner](../apps/benchmarks/README.md).

## Troubleshooting

| Symptom                                                     | Check                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Vite cannot resolve an `@spectral/*` import                 | Run `pnpm build` and confirm the consumer declares the dependency.                              |
| A package edit has no effect in a playground                | Rebuild that package. Restart the dev server if it still serves a cached dependency.            |
| Playwright cannot find its Chromium executable              | Run `pnpm exec playwright install --only-shell chromium` after installing the current lockfile. |
| A `--frozen-lockfile` install fails after a dependency edit | Run `pnpm install` and include the updated lockfile with the manifest changes.                  |
