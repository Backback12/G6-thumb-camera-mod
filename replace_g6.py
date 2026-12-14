#!/usr/bin/env python3
"""Legacy media compiler. Use compile.py for new projects."""
from pathlib import Path
import io
import struct
import wave
import argparse
import hashlib
import time
import re
from datetime import datetime, timezone

from compile import OFFSETS, ROOT, SOURCE, SOURCE_HASH, clean_jpg, original_length

CUSTOM = ROOT / "custom"
OUTPUT = ROOT / "custom.bin"

def clean_wav(data, original, capacity):
    """Strip non-PCM chunks, and frame-aligned crop if required."""
    with wave.open(io.BytesIO(original), "rb") as ref, wave.open(io.BytesIO(data), "rb") as src:
        fmt = lambda w: (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getcomptype())
        if fmt(src) != fmt(ref):
            raise ValueError(f"WAV format mismatch: {fmt(src)} != {fmt(ref)}")
        params = src.getparams()
        frames = src.readframes(src.getnframes())

    frame_bytes = params.nchannels * params.sampwidth
    # Standard PCM WAV uses a 44-byte header. Leave space for required padding.
    max_frames = max(0, (capacity - 44) // frame_bytes)
    total_frames = len(frames) // frame_bytes
    if total_frames > max_frames:
        print(f"  WARNING: cropping WAV from {total_frames} to {max_frames} frames")
        frames = frames[:max_frames * frame_bytes]
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setparams(params)
        wav.writeframes(frames)
    return out.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project', type=Path, help='Project folder containing replacement WAV and JPG files')
    parser.add_argument('--timestamp', type=int)
    parser.add_argument('--min-timestamp', type=int, default=0)
    args = parser.parse_args()
    if not args.project and not any((CUSTOM / name).is_file() for name in OFFSETS):
        parser.error('Use --project custom/<project-folder> for the project layout')
    project = args.project.resolve() if args.project else CUSTOM
    output = project / 'hx330x_sdk.bin' if args.project else OUTPUT
    original_image = SOURCE.read_bytes()
    firmware = bytearray(original_image)
    if hashlib.sha256(firmware).hexdigest() != SOURCE_HASH:
        raise ValueError('Source backup differs from the verified original')
    latest = max(struct.unpack_from('<I', firmware, 0x14)[0], args.min_timestamp)
    for folder in (ROOT / 'tests' / 'binaries', ROOT / 'custom'):
        for binary in folder.rglob('hx330x_sdk.bin'):
            with binary.open('rb') as stream:
                stream.seek(0x14)
                latest = max(latest, struct.unpack('<I', stream.read(4))[0])
    timestamp = args.timestamp if args.timestamp is not None else max(int(time.time()), latest + 1)
    if not latest < timestamp <= 0x7fffffff:
        raise ValueError('Timestamp must exceed all existing builds and the minimum')
    count = 0
    assets = []
    for name, offset in OFFSETS.items():
        path = project / name
        if not path.is_file():
            continue
        print(f"{name}:")
        try:
            capacity = original_length(firmware, name, offset)
            original = bytes(firmware[offset:offset + capacity])
            data = path.read_bytes()
            if name.endswith(".jpg"):
                data = clean_jpg(data)
            else:
                data = clean_wav(data, original, capacity)
            if len(data) > capacity:
                raise ValueError(f'{len(data)} bytes > {capacity} bytes')
            # Do not move neighboring assets; preserve unused original bytes.
            firmware[offset:offset + len(data)] = data
            print(f"  OK: {len(data)}/{capacity} bytes" + (" (original tail retained)" if len(data) < capacity else ""))
            count += 1
            assets.append(name)
        except (ValueError, EOFError, wave.Error) as err:
            raise ValueError(f'{name}: {err}') from err

    # Experimental filter stage is disabled for the legacy command.
    # if (project / 'filters').is_dir():
    #     from compile import apply_filters
    #     firmware = bytearray(apply_filters(project / 'filters', firmware, [], []))
    if firmware[:0xA600] != original_image[:0xA600]:
        raise ValueError('Boot/SD-update prefix was modified; refusing export')
    if firmware[0xF1200:] != original_image[0xF1200:]:
        raise ValueError('Trailing FF storage was modified; refusing export')
    struct.pack_into('<I', firmware, 0x14, timestamp)
    if len(firmware) != 0x100000 or firmware[-1] != 0xff:
        raise ValueError('Unexpected image size/tail')
    output.write_bytes(firmware[:-1])
    if args.project:
        built = datetime.fromtimestamp(timestamp, timezone.utc).isoformat()
        title = re.sub(r'^\d+[-_]', '', project.name)
        lines = ['# ' + title, '', f'Built UTC: {built}. Unix timestamp: **{timestamp}**.', '',
                 'Source: original backup1.bin. Output: hx330x_sdk.bin (1,048,575 bytes); full LE32 timestamp at 0x14 and exactly one final FF removed.', '',
                 'Media replacements: ' + (', '.join(assets) or 'none') + '.', '',
                 'SHA-256: `' + hashlib.sha256(firmware[:-1]).hexdigest() + '`.', '']
        (project / 'README.md').write_text('\n'.join(lines), encoding='utf8')
    print(f'Saved {output}: {count} media replacements, Unix {timestamp}')


if __name__ == "__main__":
    main()
