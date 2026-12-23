"""Generate Phase 1 STFT reference fixtures with NumPy 2.2.6."""

import json
import math
from pathlib import Path

import numpy as np

GENERATOR_VERSION = 1
if np.__version__ != "2.2.6":
    raise RuntimeError(f"Expected NumPy 2.2.6, got {np.__version__}")

# Explicit values and a fixed sinusoid make regeneration independent of random generators.
CASES = [
    ("empty", [[]], 8, 4, 4, 2, "rectangular"),
    ("silence", [[0.0] * 9], 16, 8, 8, 4, "hann-periodic"),
    ("impulse", [[1, 0, 0, 0, 0, 1, 0, 0]], 8, 4, 4, 4, "rectangular"),
    ("sinusoid", [[math.sin(2 * math.pi * 3 * i / 16) for i in range(23)]], 64, 16, 16, 5, "hann-periodic"),
    ("stereo-isolation", [[1, 0, -0.5, 0, 0, 0, 0], [0, 0, 0, 0, 0.25, 0, -1]], 32, 8, 5, 3, "rectangular"),
    ("short", [[0.25, -0.75]], 12, 8, 6, 2, "hann-periodic"),
    ("overlap-divisible", [[0.1, -0.2, 0.3, -0.4, 0.5, -0.6, 0.7, -0.8]], 10, 8, 6, 2, "rectangular"),
]

PRECISIONS = ("float32", "float64")


def window_weights(window, length):
    """Return the requested periodic Hann or rectangular window in Float64."""
    if window == "hann-periodic":
        sample_indices = np.arange(length, dtype=np.float64)
        return 0.5 - 0.5 * np.cos(2 * np.pi * sample_indices / length)

    return np.ones(length, dtype=np.float64)


def analyze_channel(channel, weights, fft_size, hop_size, output_precision):
    """Compute quantized one-sided FFT coefficients and frame scales."""
    real, imaginary, frame_sums = [], [], []
    window_length = len(weights)

    for start in range(0, len(channel), hop_size):
        frame = np.zeros(window_length, dtype=np.float64)
        window_samples = channel[start : start + window_length]
        frame[: len(window_samples)] = window_samples
        frame *= weights

        frame_sums.append(float(np.abs(frame).sum()))
        # Keep raw one-sided coefficients and round only when storing the result.
        coefficients = np.fft.rfft(frame, n=fft_size, norm="backward")
        real.extend(coefficients.real.astype(output_precision).tolist())
        imaginary.extend(coefficients.imag.astype(output_precision).tolist())

    return {"real": real, "imaginary": imaginary, "frameSums": frame_sums}


def generate_fixtures():
    """Generate all signal cases across input and output precisions."""
    fixtures = []

    for name, channels, sample_rate, fft_size, window_length, hop_size, window in CASES:
        weights = window_weights(window, window_length)
        frame_count = (len(channels[0]) + hop_size - 1) // hop_size
        options = {
            "fftSize": fft_size,
            "windowLength": window_length,
            "hopSize": hop_size,
            "window": window,
        }

        for input_precision in PRECISIONS:
            pcm = [np.asarray(channel, dtype=input_precision) for channel in channels]

            for output_precision in PRECISIONS:
                outputs = [analyze_channel(channel, weights, fft_size, hop_size, output_precision) for channel in pcm]
                fixtures.append(
                    {
                        "name": name,
                        "inputPrecision": input_precision,
                        "outputPrecision": output_precision,
                        "sampleRate": sample_rate,
                        "channels": [channel.tolist() for channel in pcm],
                        "options": options,
                        "frameCount": frame_count,
                        "binCount": fft_size // 2 + 1,
                        "outputs": outputs,
                    }
                )

    return fixtures


result = {
    "generatorVersion": GENERATOR_VERSION,
    "numpyVersion": np.__version__,
    "fixtures": generate_fixtures(),
}
path = Path(__file__).resolve().parents[1] / "fixtures" / "stft.json"
path.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
