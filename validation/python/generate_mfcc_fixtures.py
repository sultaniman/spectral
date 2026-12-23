"""Generate orthonormal DCT-II references from quantized Mel power."""

import hashlib
import json
from pathlib import Path

import numpy as np
import scipy
from scipy.fft import dct

GENERATOR_VERSION = 2
REFERENCE = 2.5
FLOOR_DB = -73.5
ROOT = Path(__file__).resolve().parents[1]


def log_mel_channel(channel, band_count, precision):
    """Convert quantized Mel power to floored decibels."""
    power = np.asarray(channel, dtype=np.float64).reshape(-1, band_count)
    with np.errstate(divide="ignore"):
        decibels = 10 * (np.log10(power) - np.log10(REFERENCE))

    return np.maximum(FLOOR_DB, decibels).astype(precision)


def coefficients(log_mel, count, precision):
    """Compute the requested leading orthonormal DCT-II coefficients."""
    # Use an orthonormal DCT-II across bands, then retain the leading coefficients.
    transformed = dct(
        log_mel.astype(np.float64),
        type=2,
        norm="ortho",
        orthogonalize=True,
        axis=-1,
    )
    return transformed[:, :count].astype(precision).ravel().tolist()


def generate():
    """Build log-Mel inputs and MFCC references for the committed Mel cases."""
    if np.__version__ != "2.2.6" or scipy.__version__ != "1.15.3":
        raise RuntimeError("Expected NumPy 2.2.6 and SciPy 1.15.3")

    mel_bytes = (ROOT / "fixtures/mel.json").read_bytes()
    mel = json.loads(mel_bytes)
    stft = json.loads((ROOT / "fixtures/stft.json").read_bytes())
    sources = stft["fixtures"] + mel["denseSources"]
    log_mel_inputs = []
    fixtures = []

    for mel_index, mel_fixture in enumerate(mel["fixtures"]):
        source = sources[mel_fixture["sourceIndex"]]
        precision = source["outputPrecision"]
        band_count = mel_fixture["options"]["bandCount"]
        log_channels = [log_mel_channel(channel, band_count, precision) for channel in mel_fixture["channels"]]
        log_mel_inputs.append([channel.ravel().tolist() for channel in log_channels])

        for count in sorted({1, band_count, min(13, band_count)}):
            fixtures.append(
                {
                    "melIndex": mel_index,
                    "coefficientCount": count,
                    "channels": [coefficients(channel, count, precision) for channel in log_channels],
                }
            )

    return {
        "generatorVersion": GENERATOR_VERSION,
        "numpyVersion": np.__version__,
        "scipyVersion": scipy.__version__,
        "sourceSha256": hashlib.sha256(mel_bytes).hexdigest(),
        "decibel": {"reference": REFERENCE, "floorDb": FLOOR_DB},
        "logMelInputs": log_mel_inputs,
        "fixtures": fixtures,
    }


if __name__ == "__main__":
    (ROOT / "fixtures/mfcc.json").write_text(json.dumps(generate(), indent=2, allow_nan=False) + "\n", encoding="utf-8")
