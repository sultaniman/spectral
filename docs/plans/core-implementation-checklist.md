# Spectral core implementation checklist

- [x] **1. Package and PCM contracts** (no dependencies). Add the package manifest, TypeScript configuration, and public entry. Export the PCM, chunk, and source types. Verify the workspace resolves the package and its TypeScript declaration output.
- [x] **2. First batch path** (after 1). Select the FFT backend and add a mono, rectangular-window path through the public entry. Confirm the draft's two-frame example matches in shape, axes, and coefficients. Include checked allocation sizing on this path.
- [x] **3. Complete Phase 1 behavior** (after 2). Add periodic Hann, padded tails, empty input, independent stereo channels, and both output precisions. Check invalid inputs and over-budget requests.
- [x] **4. Numerical acceptance** (after 3). Generate versioned NumPy fixtures under `validation/`, compare coefficients and coordinates, and publish the measured errors and backend information. Run the relevant package tests, type checks, and build.

The first checkpoint is the working public batch path after task 2. The Phase 1 checkpoint is a browser-safe build and a passing numerical comparison after task 4.

[Measured numerical results](../../validation/reports/stft.md)
