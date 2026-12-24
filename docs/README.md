# Spectral documentation

From the repository root, use Node.js 24 and run:

```sh
pnpm install --frozen-lockfile
pnpm --filter '@spectrals/docs^...' --if-present build
pnpm --filter @spectrals/docs dev
```

The dev command prints the site address. Edit the published pages in
[`content/`](content/). The integration pages include the corresponding Markdown guides.
The [package reference pages](content/reference/) include their package READMEs at build
time. Edit the package README to update its published reference.

To build the static site after building the workspace dependencies, run
`pnpm --filter @spectrals/docs build`. Serve `docs/out/` at the root of a static host over
HTTPS. To preview that exact output locally, run
`python3 -m http.server 3000 --directory docs/out` and open
[localhost:3000](http://localhost:3000/).

## Publish on GitHub Pages

In the repository's **Settings → Pages**, choose **GitHub Actions** as the publishing
source. GitHub Pages can expose the published site publicly even when the source
repository is private.

Run [**Publish docs**](../.github/workflows/docs.yml) from the **Actions** tab on `main`.
The workflow builds the docs with the base path supplied by GitHub Pages and publishes
`docs/out/`. GitHub shows the site URL in the `github-pages` deployment environment.
