"""Generate dense Mel projections from quantized NumPy STFT references."""

import hashlib
import json
from pathlib import Path

import numpy as np

GENERATOR_VERSION = 1
SAMPLE_RATE = 16000
SCALES = ("htk", "slaney")
NORMALIZATIONS = ("none", "slaney")
SLANEY_STEP_HZ = 200 / 3
SLANEY_LOG_STEP = np.log(6.4) / 27

if np.__version__ != "2.2.6":
    raise RuntimeError(f"Expected NumPy 2.2.6, got {np.__version__}")


def dense_stereo_fixture(precision):
    """Provide populated Mel bands on both sides of the Slaney breakpoint."""
    fft_size = 512
    samples = np.arange(fft_size, dtype=np.float64)
    time = samples / SAMPLE_RATE
    pcm = [
        np.sin(2 * np.pi * 440 * time) + 0.3 * np.sin(2 * np.pi * 2400 * time),
        np.sin(2 * np.pi * 1300 * time),
    ]
    pcm = [channel.astype(precision) for channel in pcm]

    outputs = []

    for channel in pcm:
        samples64 = channel.astype(np.float64)
        coefficients = np.fft.rfft(samples64, n=fft_size)
        outputs.append(
            {
                "real": coefficients.real.astype(precision).tolist(),
                "imaginary": coefficients.imag.astype(precision).tolist(),
                "frameSums": [float(np.abs(samples64).sum())],
            }
        )

    return {
        "name": "dense-stereo",
        "inputPrecision": precision,
        "outputPrecision": precision,
        "sampleRate": SAMPLE_RATE,
        "channels": [channel.tolist() for channel in pcm],
        "options": {
            "fftSize": fft_size,
            "windowLength": fft_size,
            "hopSize": fft_size,
            "window": "rectangular",
        },
        "frameCount": 1,
        "binCount": fft_size // 2 + 1,
        "outputs": outputs,
    }


def hz_to_mel(hz, scale):
    """Convert a frequency in Hz to the selected Mel scale."""
    if scale == "htk":
        return 2595 * np.log10(1 + hz / 700)

    if hz < 1000:
        return hz / SLANEY_STEP_HZ

    return 15 + np.log(hz / 1000) / SLANEY_LOG_STEP


def mel_to_hz(mel, scale):
    """Convert Mel coordinates back to Hz."""
    if scale == "htk":
        return 700 * (10 ** (mel / 2595) - 1)

    return np.where(
        mel < 15,
        mel * SLANEY_STEP_HZ,
        1000 * np.exp((mel - 15) * SLANEY_LOG_STEP),
    )


def dense_filter_bank(frequencies, options):
    """Evaluate triangular Mel filters at the supplied FFT bin frequencies."""
    low = options["minFrequency"]
    high = options["maxFrequency"]
    scale = options["scale"]
    band_count = options["bandCount"]
    mel_points = np.linspace(hz_to_mel(low, scale), hz_to_mel(high, scale), band_count + 2)
    points = mel_to_hz(mel_points, scale)
    # Preserve the requested endpoints exactly after the inverse scale conversion.
    points[0], points[-1] = low, high

    left = points[:-2]
    centers = points[1:-1]
    right = points[2:]
    rising = (frequencies[None, :] - left[:, None]) / (centers - left)[:, None]
    falling = (right[:, None] - frequencies[None, :]) / (right - centers)[:, None]
    # The intersection of the rising and falling slopes defines each triangular band.
    weights = np.maximum(0, np.minimum(rising, falling))

    if options["normalization"] == "slaney":
        weights *= (2 / (right - left))[:, None]

    return points, weights


def project_power(source, frequencies, weights):
    """Project quantized STFT power through the dense filter bank."""
    precision = source["outputPrecision"]
    channels = []

    for channel in source["outputs"]:
        real = np.asarray(channel["real"], dtype=np.float64)
        imaginary = np.asarray(channel["imaginary"], dtype=np.float64)
        power = (real * real + imaginary * imaginary).astype(precision)
        # Accumulate from quantized power in Float64 before rounding each Mel output.
        frames = power.astype(np.float64).reshape((-1, len(frequencies)))
        values = frames @ weights.T
        channels.append(values.astype(precision).ravel().tolist())

    return channels


def generate_fixtures(sources, dense_count):
    """Build reference cases across frequency ranges, scales, and normalizations."""
    fixtures = []

    for source_index, source in enumerate(sources):
        fft_size = source["options"]["fftSize"]
        frequencies = np.arange(fft_size // 2 + 1) * SAMPLE_RATE / fft_size
        is_dense_source = source_index >= len(sources) - dense_count
        band_count = 16 if is_dense_source else 4

        if is_dense_source:
            frequency_ranges = [(100.0, 7600.0), (2000.0, 2100.0)]
        elif source["inputPrecision"] == "float64" and source["outputPrecision"] == "float32":
            frequency_ranges = [(2000.0, 2100.0)]
        else:
            frequency_ranges = [(100.0, 7600.0)]

        for low, high in frequency_ranges:
            for scale in SCALES:
                for normalization in NORMALIZATIONS:
                    options = {
                        "bandCount": band_count,
                        "minFrequency": low,
                        "maxFrequency": high,
                        "scale": scale,
                        "normalization": normalization,
                    }
                    points, weights = dense_filter_bank(frequencies, options)
                    fixtures.append(
                        {
                            "sourceIndex": source_index,
                            "sampleRate": SAMPLE_RATE,
                            "options": options,
                            "points": points.tolist(),
                            "channels": project_power(source, frequencies, weights),
                        }
                    )

    return fixtures


root = Path(__file__).resolve().parents[1]
source = (root / "fixtures/stft.json").read_bytes()
stft = json.loads(source)
dense_sources = [dense_stereo_fixture(precision) for precision in ("float32", "float64")]
sources = [*stft["fixtures"], *dense_sources]
result = {
    "generatorVersion": GENERATOR_VERSION,
    "numpyVersion": np.__version__,
    "sourceSha256": hashlib.sha256(source).hexdigest(),
    "fixtures": generate_fixtures(sources, len(dense_sources)),
    "denseSources": dense_sources,
}
(root / "fixtures/mel.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
