"""Generate scalar references from the committed, quantized NumPy STFT fixtures."""

import hashlib
import json
from pathlib import Path

import numpy as np

if np.__version__ != "2.2.6":
    raise RuntimeError(f"Expected NumPy 2.2.6, got {np.__version__}")

root = Path(__file__).resolve().parents[1]
source = (root / "fixtures" / "stft.json").read_bytes()
stft = json.loads(source)
fixtures = []

for fixture in stft["fixtures"]:
    channels = []

    for channel in fixture["outputs"]:
        real = np.asarray(channel["real"], dtype=np.float64)
        imaginary = np.asarray(channel["imaginary"], dtype=np.float64)
        precision = fixture["outputPrecision"]
        # Compute in Float64 from stored coefficients and round at the output boundary.
        channels.append(
            {
                "magnitude": np.hypot(real, imaginary).astype(precision).tolist(),
                "power": (real * real + imaginary * imaginary).astype(precision).tolist(),
            }
        )

    fixtures.append({"channels": channels})

result = {
    "generatorVersion": 1,
    "numpyVersion": np.__version__,
    "sourceGeneratorVersion": stft["generatorVersion"],
    "sourceSha256": hashlib.sha256(source).hexdigest(),
    "fixtures": fixtures,
}
(root / "fixtures" / "spectrogram.json").write_text(
    json.dumps(result, indent=2, allow_nan=False) + "\n", encoding="utf-8"
)
