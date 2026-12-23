"""Generate decibel references from committed quantized scalar fixtures."""

import hashlib
import json
from pathlib import Path

import numpy as np

if np.__version__ != "2.2.6":
    raise RuntimeError(f"Expected NumPy 2.2.6, got {np.__version__}")

root = Path(__file__).resolve().parents[1]
source = (root / "fixtures" / "spectrogram.json").read_bytes()
stft_source = (root / "fixtures" / "stft.json").read_bytes()
scalars = json.loads(source)
stft = json.loads(stft_source)
CONFIGS = [
    {"reference": 1, "floorDb": -80},
    {"reference": 0.125, "floorDb": -63.1},
]
fixtures = []

for fixture, metadata in zip(scalars["fixtures"], stft["fixtures"], strict=True):
    channels = []

    for channel in fixture["channels"]:
        outputs = {}

        for quantity, factor in [("magnitude", 20), ("power", 10)]:
            values = np.asarray(channel[quantity], dtype=np.float64)
            outputs[quantity] = []

            for config in CONFIGS:
                # Zero maps to negative infinity before applying the configured floor.
                with np.errstate(divide="ignore"):
                    db = factor * (np.log10(values) - np.log10(config["reference"]))

                outputs[quantity].append(np.maximum(db, config["floorDb"]).astype(metadata["outputPrecision"]).tolist())

        channels.append(outputs)

    fixtures.append({"channels": channels})

result = {
    "generatorVersion": 1,
    "numpyVersion": np.__version__,
    "sourceSha256": hashlib.sha256(source).hexdigest(),
    "stftSha256": hashlib.sha256(stft_source).hexdigest(),
    "configs": CONFIGS,
    "fixtures": fixtures,
}
(root / "fixtures" / "decibels.json").write_text(json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8")
