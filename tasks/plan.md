# Spectral core package plan

**Status** Proposed.

[Product specification](../docs/specs/spectral-product-and-technical-spec.md) · [Phase 1 design](../docs/superpowers/specs/2026-11-19-phase-1-contracts-and-stft-design.md)

## Package boundary

Start with one private workspace package at `packages/core`, using `@spectral/core` as the proposed name. It exposes the complete batch PCM-to-STFT path. Keep the shared contracts, numerical primitives, and STFT implementation in separate modules so the single package preserves the logical layers in the product specification.

| Area           | Responsibilities                                                                    | Phase 1 public surface                                                                        |
| -------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/pcm.ts`   | Planar PCM, source and chunk contracts, input validation                            | `PcmSamples`, `Precision`, `PcmSignal`, `AudioSource`, `AudioChunk`                           |
| `src/dsp/`     | Rectangular and periodic Hann windows, forward real FFT, reusable FFT workspace     | Internal                                                                                      |
| `src/stft/`    | Frame extraction, tail padding, axis and result assembly, checked allocation sizing | `stft`, `StftOptions`, `StftExecutionOptions`, `StftResult`, `StftChannelData`, `UniformAxis` |
| `src/index.ts` | Curated package entry                                                               | Named exports for the types and function above                                                |

The STFT implementation imports the PCM contracts and DSP primitives. DSP operates on arrays and numeric settings. Future source and decoding adapters depend on the PCM contracts. Renderers consume the result through their visualization layer. Python tooling and generated fixtures live under `validation/`.

The first package owns forward FFT and windowing because the batch transform uses them directly. Public access to stand-alone FFT, custom windows, or a pluggable backend becomes a separate API decision when a consumer needs it. Parsing, browser decoding, chunked processing, viewer behavior, and framework integration belong to later packages or phases.

## Packaging options

| Option                                                     | Trade-off                                                                                                                                                     |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One private package with internal layers                   | One browser-safe entry point for the first usable slice. Internal module boundaries retain the option to split later. Recommended for Phase 1.                |
| Contracts in core, with separate DSP and analysis packages | Useful when consumers need to install or version these layers independently. Requires two more workspace boundaries and their build and export configuration. |

## Implementation decisions

- Keep the batch API synchronous as drafted. A worker can wrap it when off-thread execution is introduced.
- Give the package a public `src/index.ts`, strict TypeScript configuration, browser-compatible ESM output, and declaration output. Use the existing pnpm scripts and tooling.
- Choose a Float64 browser-compatible FFT backend before broadening the initial slice. Record its implementation identity, license, supported sizes, and workspace requirements. Keep backend selection internal.
- Use the Phase 1 draft as the numerical contract, including output precision, one-sided raw coefficients, frame coordinates, and the proposed output budget.
- Keep the initial public API small enough to demonstrate with one PCM input and an inspectable result.

## Work order

1. Establish the entry point and PCM contracts.
2. Deliver a mono rectangular-window batch STFT through the public entry point.
3. Complete the Phase 1 windows, precision modes, channel handling, and boundary cases.
4. Check numerical results against versioned Python fixtures and record measured error.

See the [implementation checklist](todo.md) for dependencies and acceptance criteria.
