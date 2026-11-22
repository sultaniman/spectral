# Spectral

Spectral is a browser-first TypeScript toolkit for parsing audio, running validated analysis, extracting spectral data, and building interactive visualizations.

The product and technical specification is in [docs/specs/spectral-product-and-technical-spec.md](docs/specs/spectral-product-and-technical-spec.md).

## Workspace

- `packages/` — reusable library packages
- `apps/` — playground, documentation, and benchmark applications
- `validation/` — Python reference generation and numerical reports
- `tests/` — numerical, integration, and browser-level test suites

## Development

Requires pnpm 10.28.2 or a compatible pnpm 10 release.

```sh
pnpm install
pnpm test
pnpm typecheck
pnpm build
pnpm format:check
```

Workspace packages are added as their layer is implemented. Production code targets browser JavaScript; DOM-free packages avoid browser globals.
