"""Generate framewise acoustic feature references from stored PCM and spectra."""

import hashlib
import json
from pathlib import Path

import numpy as np

GENERATOR_VERSION = 1
ROLLOFF_FRACTION = 0.85
ROOT = Path(__file__).resolve().parents[1]


def dense_spectrogram(source):
    """Convert dense STFT coefficients to magnitude and power at output precision."""
    precision = source["outputPrecision"]
    channels = []

    for channel in source["outputs"]:
        real = np.asarray(channel["real"], dtype=np.float64)
        imaginary = np.asarray(channel["imaginary"], dtype=np.float64)
        channels.append(
            {
                "magnitude": np.hypot(real, imaginary).astype(precision).tolist(),
                "power": (np.square(real) + np.square(imaginary)).astype(precision).tolist(),
            }
        )

    return {"channels": channels}


def spectral_features(channel, source):
    """Compute framewise features from quantized magnitude and power spectra."""
    bin_count = source["binCount"]
    precision = source["outputPrecision"]
    frequencies = np.arange(bin_count, dtype=np.float64) * (source["sampleRate"] / source["options"]["fftSize"])
    magnitudes = np.asarray(channel["magnitude"], dtype=np.float64).reshape(-1, bin_count)
    powers = np.asarray(channel["power"], dtype=np.float64).reshape(-1, bin_count)

    # Silence has zero centroid and bandwidth. Mask division to avoid nonfinite values.
    total = magnitudes.sum(axis=1)
    centroid = np.divide(magnitudes @ frequencies, total, out=np.zeros_like(total), where=total > 0)
    deviations = frequencies[None, :] - centroid[:, None]
    variance = np.divide(
        (magnitudes * np.square(deviations)).sum(axis=1),
        total,
        out=np.zeros_like(total),
        where=total > 0,
    )
    bandwidth = np.sqrt(variance)

    # Select the first bin reaching the threshold, including bin zero for silence.
    cumulative = powers.cumsum(axis=1)
    thresholds = ROLLOFF_FRACTION * cumulative[:, -1]
    rolloff = frequencies[np.argmax(cumulative >= thresholds[:, None], axis=1)]

    # The first frame has no predecessor and therefore contributes zero flux.
    flux = np.zeros(len(magnitudes), dtype=np.float64)
    flux[1:] = np.linalg.norm(np.diff(magnitudes, axis=0), axis=1)

    return {
        "centroid": centroid.astype(precision).tolist(),
        "bandwidth": bandwidth.astype(precision).tolist(),
        "rolloff": rolloff.astype(precision).tolist(),
        "flux": flux.astype(precision).tolist(),
    }


def rms_energy(channel, source):
    """Compute RMS over left-aligned frames with zero-padded tails."""
    pcm = np.asarray(channel, dtype=source["inputPrecision"]).astype(np.float64)
    window_length = source["options"]["windowLength"]
    hop_size = source["options"]["hopSize"]
    # Padding is included in the RMS denominator for each partial trailing frame.
    frames = np.zeros((source["frameCount"], window_length), dtype=np.float64)

    for frame_index, start in enumerate(range(0, len(pcm), hop_size)):
        samples = pcm[start : start + window_length]
        frames[frame_index, : len(samples)] = samples

    rms = np.sqrt(np.mean(np.square(frames), axis=1))
    return rms.astype(source["outputPrecision"]).tolist()


def generate():
    """Build feature references and record the hashes of their source fixtures."""
    if np.__version__ != "2.2.6":
        raise RuntimeError(f"Expected NumPy 2.2.6, got {np.__version__}")

    files = ("stft.json", "spectrogram.json", "mel.json")
    source_bytes = {name: (ROOT / "fixtures" / name).read_bytes() for name in files}
    stft = json.loads(source_bytes["stft.json"])
    spectrogram = json.loads(source_bytes["spectrogram.json"])
    mel = json.loads(source_bytes["mel.json"])
    sources = stft["fixtures"] + mel["denseSources"]
    dense_inputs = [dense_spectrogram(source) for source in mel["denseSources"]]
    spectra = spectrogram["fixtures"] + dense_inputs
    fixtures = []

    for source_index, (source, spectrum) in enumerate(zip(sources, spectra, strict=True)):
        channels = []

        for pcm, spectral_channel in zip(source["channels"], spectrum["channels"], strict=True):
            channels.append(
                {
                    **spectral_features(spectral_channel, source),
                    "rms": rms_energy(pcm, source),
                }
            )

        fixtures.append({"sourceIndex": source_index, "channels": channels})

    return {
        "generatorVersion": GENERATOR_VERSION,
        "numpyVersion": np.__version__,
        "sourceSha256": {name: hashlib.sha256(data).hexdigest() for name, data in source_bytes.items()},
        "rolloffFraction": ROLLOFF_FRACTION,
        "denseInputs": dense_inputs,
        "fixtures": fixtures,
    }


if __name__ == "__main__":
    (ROOT / "fixtures/acoustic-features.json").write_text(
        json.dumps(generate(), indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
