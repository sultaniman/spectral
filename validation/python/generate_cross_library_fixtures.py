"""Generate independent, versioned librosa/SciPy references for Spectral's conventions."""

import hashlib
import json
import wave
from pathlib import Path

import librosa
import numpy as np
import scipy
from scipy import linalg, signal

ROOT = Path(__file__).resolve().parents[1]
AUDIO_ROOT = ROOT / "audio"
GENERATOR_VERSION = 1
REFERENCE = 2.5
FLOOR_DB = -73.5
ROLLOFF_FRACTION = 0.85
EXCERPT_FRAME_COUNT = 2049
VERSIONS = {"numpy": "2.2.6", "scipy": "1.15.3", "librosa": "0.11.0"}
PRECISIONS = ("float32", "float64")


def digest(data):
    """Return the hexadecimal SHA-256 digest of the supplied bytes."""
    return hashlib.sha256(data).hexdigest()


def check_versions():
    """Require the library versions used to generate the committed references."""
    actual = {"numpy": np.__version__, "scipy": scipy.__version__, "librosa": librosa.__version__}
    if actual != VERSIONS:
        raise RuntimeError(f"Expected {VERSIONS}, got {actual}")


def flatten(values):
    """librosa matrices are frequency-major; Spectral stores frame-major vectors."""
    return values.T.ravel().tolist()


def stft_reference(pcm, options):
    """Compute a one-sided STFT with Spectral framing and return the padded PCM."""
    fft_size = options["fftSize"]
    window_length = options["windowLength"]
    hop_size = options["hopSize"]
    frame_count = (len(pcm) + hop_size - 1) // hop_size
    padded_length = (frame_count - 1) * hop_size + window_length
    padded = np.pad(pcm, (0, padded_length - len(pcm)))
    window = signal.get_window("hann" if options["window"] == "hann-periodic" else "boxcar", window_length)

    if window_length == fft_size:
        # Disable the default centered framing. The explicit right padding supplies every Spectral frame.
        coefficients = librosa.stft(
            padded,
            n_fft=fft_size,
            hop_length=hop_size,
            win_length=window_length,
            window=window,
            center=False,
            dtype=np.complex128,
        )
    else:
        # librosa centers short windows inside the FFT frame. SciPy's STFT right-pads instead.
        # Undo its "spectrum" normalization to compare unnormalized complex DFT coefficients.
        # https://docs.scipy.org/doc/scipy-1.15.3/reference/generated/scipy.signal.stft.html
        _, _, coefficients = signal.stft(
            padded,
            fs=1,
            window=window,
            nperseg=window_length,
            noverlap=window_length - hop_size,
            nfft=fft_size,
            detrend=False,
            return_onesided=True,
            boundary=None,
            padded=False,
            scaling="spectrum",
        )
        coefficients *= window.sum()

    return coefficients, padded


def power_to_db(values):
    """Convert power to decibels with the configured reference and absolute floor."""
    # The amin corresponds to an absolute power floor relative to the explicit reference value.
    # Disable librosa's peak-relative top_db clipping.
    return librosa.power_to_db(values, ref=REFERENCE, amin=REFERENCE * 10 ** (FLOOR_DB / 10), top_db=None)


def magnitude_to_db(values):
    """Convert magnitude to decibels with the configured reference and absolute floor."""
    return librosa.amplitude_to_db(values, ref=REFERENCE, amin=REFERENCE * 10 ** (FLOOR_DB / 20), top_db=None)


def reference_channel(pcm, precision, options, frequencies, mel_weights, coefficient_count):
    """Evaluate one channel, rounding at each public transform boundary."""
    # Reproduce the precision boundary between each public operation while retaining Float64 arithmetic.
    pcm = np.asarray(pcm, dtype=precision).astype(np.float64)
    coefficients, padded = stft_reference(pcm, options)
    real = coefficients.real.astype(precision)
    imaginary = coefficients.imag.astype(precision)
    real64 = real.astype(np.float64)
    imaginary64 = imaginary.astype(np.float64)

    magnitude = np.hypot(real64, imaginary64).astype(precision)
    power = (np.square(real64) + np.square(imaginary64)).astype(precision)
    magnitude64 = magnitude.astype(np.float64)
    power64 = power.astype(np.float64)
    magnitude_db = magnitude_to_db(magnitude64).astype(precision)
    power_db = power_to_db(power64).astype(precision)

    mel = (mel_weights @ power64).astype(precision)
    mel_db = power_to_db(mel.astype(np.float64)).astype(precision)
    mfcc = librosa.feature.mfcc(
        S=mel_db.astype(np.float64),
        n_mfcc=coefficient_count,
        dct_type=2,
        norm="ortho",
        lifter=0,
    ).astype(precision)

    centroid = librosa.feature.spectral_centroid(S=magnitude64, freq=frequencies)
    bandwidth = librosa.feature.spectral_bandwidth(S=magnitude64, freq=frequencies, centroid=centroid, p=2, norm=True)
    rolloff = librosa.feature.spectral_rolloff(S=power64, freq=frequencies, roll_percent=ROLLOFF_FRACTION)
    rms = librosa.feature.rms(
        y=padded,
        frame_length=options["windowLength"],
        hop_length=options["hopSize"],
        center=False,
        dtype=np.float64,
    )

    # Spectral flux is the unrectified Euclidean distance over magnitude frames (Essentia's L2 Flux convention).
    # https://essentia.upf.edu/reference/std_Flux.html
    flux = np.zeros(magnitude.shape[1], dtype=np.float64)
    flux[1:] = linalg.norm(np.diff(magnitude64, axis=1), axis=0)

    return {
        "real": flatten(real),
        "imaginary": flatten(imaginary),
        "magnitude": flatten(magnitude),
        "power": flatten(power),
        "magnitudeDb": flatten(magnitude_db),
        "powerDb": flatten(power_db),
        "mel": flatten(mel),
        "melDb": flatten(mel_db),
        "mfcc": flatten(mfcc),
        "centroid": flatten(centroid.astype(precision)),
        "bandwidth": flatten(bandwidth.astype(precision)),
        "rolloff": flatten(rolloff.astype(precision)),
        "flux": flux.astype(precision).tolist(),
        "rms": flatten(rms.astype(precision)),
    }


def generate_fixture(name, precision, sample_rate, source, pcm, options, band_count):
    """Assemble analysis settings, provenance, and reference values for one case."""
    fft_size = options["fftSize"]
    frequencies = librosa.fft_frequencies(sr=sample_rate, n_fft=fft_size)
    min_frequency = 80.0
    max_frequency = sample_rate * 0.45
    htk = precision == "float32"
    normalization = None if htk else "slaney"
    mel_points = librosa.mel_frequencies(n_mels=band_count + 2, fmin=min_frequency, fmax=max_frequency, htk=htk)
    mel_points[0], mel_points[-1] = min_frequency, max_frequency
    mel_weights = librosa.filters.mel(
        sr=sample_rate,
        n_fft=fft_size,
        n_mels=band_count,
        fmin=min_frequency,
        fmax=max_frequency,
        htk=htk,
        norm=normalization,
        dtype=np.float64,
    )
    coefficient_count = min(6, band_count)
    result = [
        reference_channel(channel, precision, options, frequencies, mel_weights, coefficient_count) for channel in pcm
    ]

    return {
        "name": name,
        "precision": precision,
        "sampleRate": sample_rate,
        "frameCount": (len(pcm[0]) + options["hopSize"] - 1) // options["hopSize"],
        "binCount": fft_size // 2 + 1,
        "source": source,
        "options": options,
        "stftReference": "librosa.stft" if options["windowLength"] == fft_size else "scipy.signal.stft",
        "melOptions": {
            "bandCount": band_count,
            "minFrequency": min_frequency,
            "maxFrequency": max_frequency,
            "scale": "htk" if htk else "slaney",
            "normalization": "none" if htk else "slaney",
        },
        "melPointsHz": mel_points.tolist(),
        "decibel": {"reference": REFERENCE, "floorDb": FLOOR_DB},
        "coefficientCount": coefficient_count,
        "rolloffFraction": ROLLOFF_FRACTION,
        "channels": result,
    }


def synthetic_sources():
    """Yield deterministic signals that exercise tones, silence, and transients."""
    sample_rate = 16000
    time = np.arange(513, dtype=np.float64) / sample_rate

    # A two-tone signal and a chirp, with an off-grid partial final frame.
    stereo = [
        (0.55 * np.sin(2 * np.pi * 440 * time) + 0.15 * np.sin(2 * np.pi * 2400 * time)).tolist(),
        (0.25 * signal.chirp(time, 200, time[-1], 3400)).tolist(),
    ]
    yield (
        "synthetic-tones",
        sample_rate,
        stereo,
        {
            "fftSize": 256,
            "windowLength": 256,
            "hopSize": 160,
            "window": "hann-periodic",
        },
        8,
    )

    # Exercise silence, a shorter right-padded FFT window, and discontinuous broadband transients.
    impulse = np.zeros(129, dtype=np.float64)
    impulse[9], impulse[70], impulse[126] = 0.8, -0.3, 0.2
    yield (
        "synthetic-silence-impulse",
        sample_rate,
        [np.zeros(129).tolist(), impulse.tolist()],
        {
            "fftSize": 128,
            "windowLength": 64,
            "hopSize": 40,
            "window": "rectangular",
        },
        6,
    )


def read_audio(recording):
    """Verify a licensed WAV and decode a centered PCM16 excerpt."""
    path = AUDIO_ROOT / recording["file"]
    if digest(path.read_bytes()) != recording["sha256"]:
        raise RuntimeError(f"Audio fixture SHA-256 mismatch: {path}")

    with wave.open(str(path), "rb") as wav:
        if wav.getsampwidth() != 2 or wav.getcomptype() != "NONE":
            raise RuntimeError(f"Expected a PCM16 WAV: {path}")

        if (wav.getframerate(), wav.getnchannels(), wav.getnframes()) != (
            recording["sampleRate"],
            recording["channelCount"],
            recording["frameCount"],
        ):
            raise RuntimeError(f"Audio fixture metadata mismatch: {path}")

        # Center a short reference slice in the licensed fixture, keeping the complete excerpt available for integration tests.
        frame_count = min(EXCERPT_FRAME_COUNT, wav.getnframes())
        start_frame = (wav.getnframes() - frame_count) // 2
        wav.setpos(start_frame)
        pcm = np.frombuffer(wav.readframes(frame_count), dtype="<i2").reshape(-1, wav.getnchannels()).T
        if pcm.shape[1] != frame_count:
            raise RuntimeError(f"Truncated audio fixture: {path}")

    pcm = pcm.astype(np.float64) / 32768
    source = {
        "kind": "wav",
        "file": recording["file"],
        "sha256": recording["sha256"],
        "startFrame": start_frame,
        "frameCount": frame_count,
        "channelCount": recording["channelCount"],
    }
    return source, pcm


def generate():
    """Generate synthetic and licensed-audio cases in both output precisions."""
    check_versions()
    manifest_bytes = (AUDIO_ROOT / "manifest.json").read_bytes()
    manifest = json.loads(manifest_bytes)
    if manifest["version"] != 1 or not manifest["recordings"]:
        raise RuntimeError("Invalid real audio manifest")

    fixtures = []
    for name, sample_rate, pcm, options, band_count in synthetic_sources():
        source = {"kind": "synthetic", "channels": pcm}
        for precision in PRECISIONS:
            fixtures.append(generate_fixture(name, precision, sample_rate, source, pcm, options, band_count))

    real_audio_options = {"fftSize": 512, "windowLength": 512, "hopSize": 384, "window": "hann-periodic"}
    for recording in manifest["recordings"]:
        source, pcm = read_audio(recording)
        for precision in PRECISIONS:
            fixtures.append(
                generate_fixture(
                    recording["id"],
                    precision,
                    recording["sampleRate"],
                    source,
                    pcm,
                    real_audio_options,
                    10,
                )
            )

    return {
        "generatorVersion": GENERATOR_VERSION,
        "numpyVersion": np.__version__,
        "scipyVersion": scipy.__version__,
        "librosaVersion": librosa.__version__,
        "audioManifestSha256": digest(manifest_bytes),
        "fixtures": fixtures,
    }


if __name__ == "__main__":
    fixture_path = ROOT / "fixtures/cross-library.json"
    fixture_path.write_text(json.dumps(generate(), indent=2, allow_nan=False) + "\n", encoding="utf-8")
