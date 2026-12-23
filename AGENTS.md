# Spectral Agent Instructions

## Quick reference

- **Scope:** Spectral TypeScript monorepo
- **Package manager:** pnpm workspaces
- **Runtime:** Browser JavaScript; production packages must not require Node.js APIs
- **Spec:** `docs/specs/spectral-product-and-technical-spec.md`
- **Decisions:** `docs/adr/README.md`
- **Tests:** Vitest for unit and numerical tests; Playwright for browser tests

## Layout

```text
spectral/
  packages/       # Reusable layers and adapters
  apps/           # Playground, docs, and benchmarks
  validation/     # Python references, fixtures, and reports
  tests/          # Numerical, integration, and browser suites
  docs/specs/     # Product, technical, and feature specifications
  docs/plans/     # Implementation plans and checklists
  docs/adr/       # Architecture decision records
```

Each implemented package should have a `src/index.ts` public entry, `package.json`,
`tsconfig.json`, and package-local tests when appropriate.

## Architecture rules

- Read the product specification before changing package boundaries or public contracts.
- Keep DSP and analysis independent of DOM and framework APIs.
- Keep parsing and decoding providers independent of transforms.
- Treat Canvas2D as the reference renderer; accelerated renderers implement shared
  visualization semantics.
- Keep framework adapters thin and reuse the shared controller.
- Record transform conventions and metadata with numerical results.
- Keep Python in development validation, not production packages.
- Make source and result buffer ownership explicit.
- Keep imports acyclic and avoid publishing every logical layer before independent
  adoption requires it.

## Conventions

- Put specifications in `docs/specs/`, plans and checklists in `docs/plans/`, and
  architecture decision records in `docs/adr/`.
- Record accepted implementation decisions in ADRs and retire completed implementation
  plans after preserving their decisions and verification.
- Use descriptive kebab-case filenames without dates for specifications, plans, and ADRs.
- Use pnpm for workspace commands.
- Use strict TypeScript and avoid `any` in public APIs.
- Use a blank line between independent logical steps, including completed guards, separate
  loops, and calculation stages. Keep related declarations, immediate value checks, and
  assignments together. Use `packages/core/src/mel/filter-bank.ts` as the vertical-spacing
  reference.
- Keep production code browser-compatible.
- Run relevant package tests and type checks after implementation changes.
- Do not commit unless explicitly asked.
