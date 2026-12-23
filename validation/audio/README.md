# Real audio validation fixtures

These short excerpts represent spoken narration and stereo instrumental music. Both
recordings are distributed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The excerpts retain the sample
rate and channel order of the high-quality librosa source files. Each is cropped to 400 ms
and converted from Ogg Vorbis to signed 16-bit PCM WAV. No gain, normalization, mixing, or
resampling is applied.

| Fixture             | Native format    | Attribution                                                                                                          |
| ------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| `speech-libri1.wav` | 16 kHz, mono     | Marion Bryce (author), Garth Comira (reader), _The Ashiel Mystery_. [LibriSpeech SLR12](https://www.openslr.org/12/) |
| `solo-trumpet.wav`  | 44.1 kHz, stereo | Mihai Sorohan, _solo trumpet 06_. [Freesound 77711](https://freesound.org/s/77711/)                                  |

The [manifest](manifest.json) records the exact upstream
[librosa data revision](https://github.com/librosa/data/tree/d151e0470d92f6bd3c8822e0f255e4376bdf6184),
per-recording attribution and license metadata, source and fixture SHA-256 digests, native
source length, and the half-open sample range retained from each recording. The checked-in
WAV bytes are the stable validation inputs. Tests require no downloads or Vorbis decoder.

## Reproduce the excerpts

For source restoration, run the following from the repository root with SoundFile and
libsndfile versions recorded in the manifest. The script downloads the pinned source audio
and attribution metadata to memory, verifies their hashes, then reconstructs and verifies
the WAV bytes before writing them.

```python
import hashlib
import io
import json
from pathlib import Path
from urllib.request import urlopen
import wave

import soundfile as sf


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def download(url, expected_hash):
    with urlopen(url) as response:
        data = response.read()

    if sha256(data) != expected_hash:
        raise ValueError(f"Source hash mismatch for {url}")

    return data


directory = Path("validation/audio")
manifest = json.loads((directory / "manifest.json").read_text())
extraction = manifest["extraction"]

assert sf.__version__ == extraction["soundfileVersion"]
assert sf.__libsndfile_version__ == extraction["libsndfileVersion"]

for recording in manifest["recordings"]:
    download(recording["sourceMetadataUrl"], recording["sourceMetadataSha256"])
    source = download(recording["sourceUrl"], recording["sourceSha256"])
    samples, sample_rate = sf.read(
        io.BytesIO(source),
        start=recording["sourceStartFrame"],
        frames=recording["frameCount"],
        dtype="int16",
        always_2d=True,
    )

    assert sample_rate == recording["sampleRate"]
    assert samples.shape == (recording["frameCount"], recording["channelCount"])

    wav = io.BytesIO()
    with wave.open(wav, "wb") as writer:
        writer.setnchannels(samples.shape[1])
        writer.setsampwidth(2)
        writer.setframerate(sample_rate)
        writer.writeframes(samples.astype("<i2", copy=False).tobytes())

    data = wav.getvalue()
    if sha256(data) != recording["sha256"]:
        raise ValueError(f"Fixture hash mismatch for {recording['id']}")

    (directory / recording["file"]).write_bytes(data)
```
