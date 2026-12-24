# Develop in the Spectral workspace

Use Node.js 24 and the pnpm version pinned in [package.json](../package.json). Run
commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm build
```

Build before opening a playground, running the headless example, or running browser tests.
Those commands use the built package files in `dist/`. Rebuild packages after editing
their source.

## Run a playground

```sh
pnpm --filter @spectrals/solid-playground dev
```

Open the address printed by the command. Swap in `@spectrals/react-playground` or
`@spectrals/browser-example` to run a different app. For audio analysis without a UI, run
the [core example](../packages/core/README.md).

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
pnpm --filter @spectrals/controller typecheck
```

Run workspace checks before submitting a change.

```sh
pnpm format:check
pnpm lint
pnpm build
pnpm knip
pnpm test
pnpm typecheck
```

Vitest runs unit and numerical tests against source. Playwright runs browser tests against
built apps and packages. After building, install Chromium's headless shell for the
workspace's Playwright version.

```sh
pnpm exec playwright install --only-shell chromium
pnpm test:browser
```

After building and installing Chromium, validate the package tarballs in isolated consumer
projects:

```sh
pnpm validation:packages
```

This checks packed exports and dependency versions, type-checks and bundles each package,
executes an STFT from the packed core package, and runs an analysis in the packed browser
worker. It uses the pnpm store and registry and removes its temporary consumer projects
afterward. Run `pnpm install` first to populate the store and update workspace links after
dependency changes. Pass a package name to check one consumer, such as
`pnpm validation:packages @spectrals/solid`. All packages are packed in either case so
workspace dependencies can be resolved locally.

The Solid package declares core and visualization because its generated declarations
reference their types.

Pass a spec path to run one browser scenario, for example
`pnpm test:browser tests/browser/browser-embed.spec.ts`. On Linux, CI adds `--with-deps`
to install required system libraries. See [browser test setup](../tests/browser/README.md)
for fixture compilation and spec type checking.

## Reproduce numerical results

`pnpm test` uses the committed reference data and needs no Python environment. To rerun a
comparison and write its Markdown report under `validation/reports/`, use the matching
command.

| Comparison          | Report command                             | Reference data used when regenerating                      |
| ------------------- | ------------------------------------------ | ---------------------------------------------------------- |
| STFT                | `pnpm validation:stft:report`              | Deterministic input signals                                |
| Magnitude and power | `pnpm validation:spectrogram:report`       | STFT fixture                                               |
| Decibels            | `pnpm validation:decibels:report`          | STFT and spectrogram fixtures                              |
| Mel                 | `pnpm validation:mel:report`               | STFT fixture                                               |
| MFCC                | `pnpm validation:mfcc:report`              | STFT and Mel fixtures                                      |
| Acoustic features   | `pnpm validation:acoustic-features:report` | STFT, spectrogram, and Mel fixtures                        |
| Cross-library       | `pnpm validation:cross-library:report`     | Deterministic inputs and recordings in `validation/audio/` |

Reports are generated files ignored by Git. To update the reference data, use Python 3.12
and the pinned dependencies. For example, regenerate the STFT fixture as follows.

```sh
venv_dir=$(mktemp -d)
python3.12 -m venv "$venv_dir"
"$venv_dir/bin/python" -m pip install -r validation/python/requirements.txt
"$venv_dir/bin/python" validation/python/generate_stft_fixtures.py
pnpm exec oxfmt validation/fixtures/stft.json
pnpm validation:stft:report
```

If the STFT file changes, regenerate and format `spectrogram.json` and `mel.json` before
regenerating their dependents. Generators read and sometimes hash the exact bytes of their
input fixtures. Run `pnpm test` afterward and review the fixture diff and report values.
Follow the [fixture generators](../validation/python/) and
[recording provenance](../validation/audio/README.md) for the other comparisons.

For performance measurements, use the
[browser benchmark runner](../apps/benchmarks/README.md).

## Prepare an npm release

The initial release is prepared as version `0.0.1` of all libraries under `@spectrals`.
The library manifests in `packages/` set `"private": false`. The workspace root, apps, and
docs are private. Ensure the publisher has access to that npm organization. The release
script discovers packages in `packages/` and orders them from their runtime, optional, and
peer dependency edges. Development-only dependencies do not affect publication order.

```sh
pnpm release:order
```

Currently, annotations and core come first; audio-file and visualization follow.
Controller, player, the Canvas and SVG renderers, and workers precede viewer. Browser,
React, and Solid come last. Packages without a dependency between them may be published in
either order. The command above prints the exact order computed from the current manifests
and rejects missing internal dependencies or cycles.

Run the release checks and inspect the packed files and resolved dependency versions:

```sh
pnpm release:check
pnpm release:preview
```

The check runs formatting, lint, dependency analysis, release-script and workspace tests,
build, type checking, package validation, browser tests, and `pnpm audit --prod`. It uses
the npm registry for dependency installation and the audit. Install Chromium as described
above first. The preview only packs locally; it does not check npm authentication or name
availability.

Once npm access is configured and the working tree is clean, run a complete simulation:

```sh
pnpm release:dry-run
```

This repeats the checks and local preview, then runs `pnpm publish --dry-run` in
dependency order. Use `pnpm release:npm-preview` to run only the npm dry runs. Review
dependency licenses and notices and regenerate the numerical reports as described above
before release. A dry run does not publish or prove that a later upload will succeed.

From a clean working tree, publish when ready:

```sh
pnpm release:publish
```

This repeats the complete simulation, then publishes each package in the computed order
with public access. It stops on the first failure and reports completed packages. Since an
upload can succeed even if its response fails, verify every package's version on npm
before continuing. For a partial release, publish remaining packages individually in the
order shown by `pnpm release:order`; do not rerun the full command blindly. Verify the
published dependency ranges and install the packages into a fresh consumer. npm versions
cannot be overwritten; correct a bad release with a new version and deprecate affected
versions as appropriate. Configure Changesets before the next release to manage versions
and changelogs.

## Troubleshooting

| Symptom                                                     | Check                                                                                           |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| An `@spectrals/*` import cannot be found                    | Confirm the app declares the dependency, then run `pnpm install` and `pnpm build`.              |
| A package edit has no effect in a playground                | Rebuild the package. If the old behavior persists, restart the dev command.                     |
| Playwright cannot find its Chromium executable              | Run `pnpm exec playwright install --only-shell chromium` after installing the current lockfile. |
| A `--frozen-lockfile` install fails after a dependency edit | Run `pnpm install` and include the updated lockfile with the manifest changes.                  |
