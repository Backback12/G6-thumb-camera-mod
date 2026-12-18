#!/usr/bin/env python3
"""Compile a G6 firmware profile into hx330x_sdk.bin."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import struct
import sys
import tempfile
import time
import wave

from tools.g6_filters import compile_filters, read_filter
from tools.g6_icons import icon_bank, read_icon

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / 'original_firmware_extracted' / 'backup1.bin'
SOURCE_HASH = '278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184'

# Foremost audit: filename -> byte offset in the original firmware.
OFFSETS = {
    '00001552.jpg': 794626,
    '00001565.jpg': 801743,
    '00001580.jpg': 809196,
    '00001595.jpg': 816693,
    '00001609.jpg': 824308,
    '00000989.wav': 506556,
    '00001264.wav': 647280,
    '00001291.wav': 661198,
    '00001428.wav': 731302,
    '00001548.wav': 792744,
}

# Force the photo/fill-light driver and the video recording indicator to request off.
FLASH_LED_PATCHES = (
    (0x14E30, bytes.fromhex('00 00 C4 A9'), bytes.fromhex('00 00 C0 A9')),  # ir request -> 0
    (0x48350, bytes.fromhex('01 00 A3 A4'), bytes.fromhex('00 00 A3 A4')),  # blink phase & 0
)


def original_length(firmware, name, offset):
    if name.endswith('.wav'):
        if firmware[offset:offset + 4] != b'RIFF':
            raise ValueError('original WAV header not found')
        return struct.unpack_from('<I', firmware, offset + 4)[0] + 8
    if firmware[offset:offset + 2] != b'\xff\xd8':
        raise ValueError('original JPEG header not found')
    end = firmware.find(b'\xff\xd9', offset)
    if end < 0:
        raise ValueError('original JPEG end not found')
    return end + 2 - offset


def clean_jpg(data):
    """Remove APP1 and comment segments without re-encoding pixels."""
    if not data.startswith(b'\xff\xd8') or not data.endswith(b'\xff\xd9'):
        raise ValueError('not a complete JPEG')
    result = bytearray(data[:2])
    pos = 2
    while pos < len(data):
        if data[pos] != 0xff:
            raise ValueError('invalid JPEG marker')
        start = pos
        while data[pos] == 0xff:
            pos += 1
        marker = data[pos]
        pos += 1
        if marker == 0xda:  # SOS begins the compressed image data.
            return bytes(result) + data[start:]
        if marker == 0xd9:
            return bytes(result) + data[start:pos]
        if marker == 0x01 or 0xd0 <= marker <= 0xd7:
            result += data[start:pos]
            continue
        length = int.from_bytes(data[pos:pos + 2], 'big')
        if length < 2 or pos + length > len(data):
            raise ValueError('invalid JPEG segment')
        if marker not in (0xe1, 0xfe):
            result += data[start:pos + length]
        pos += length
    raise ValueError('JPEG has no image scan')


class BuildCancelled(Exception):
    pass


def reject(name, reason, skipped):
    print(f'  FAILED {name}: {reason}', file=sys.stderr, flush=True)
    while True:
        try:
            answer = input(f'Skip {name} and continue compiling? [y/N] ').strip().lower()
        except (EOFError, KeyboardInterrupt):
            raise BuildCancelled from None
        if answer in ('y', 'yes'):
            skipped.append(name)
            print(f'  SKIPPED {name}', flush=True)
            return
        if answer in ('', 'n', 'no'):
            raise BuildCancelled
        print('Enter Y to skip this input or N to cancel.', flush=True)


def prepare_wav(data, original, capacity):
    # Foremost used the RIFF size field as the total length. Recover its
    # exact original extracts using the verified slot, including any samples.
    extracted_original = data == original[:-8]
    if extracted_original:
        data = original
    if not data.startswith(b'RIFF') or data[8:12] != b'WAVE':
        raise ValueError('expected a RIFF/WAVE file')
    if int.from_bytes(data[4:8], 'little') + 8 > len(data):
        raise ValueError('truncated RIFF data')
    with wave.open(io.BytesIO(original), 'rb') as ref, wave.open(io.BytesIO(data), 'rb') as replacement:
        expected = ref.getparams()
        params = replacement.getparams()
        if params[:3] != expected[:3] or params.comptype != expected.comptype:
            raise ValueError(f'expected {expected.nchannels} channel(s), {expected.framerate} Hz, '
                             f'{expected.sampwidth * 8}-bit PCM')
        frames = replacement.readframes(params.nframes + 1)
    frame_bytes = params.nchannels * params.sampwidth
    if len(frames) != params.nframes * frame_bytes:
        raise ValueError('WAV sample data is truncated or has an incomplete frame')
    if not frames:
        raise ValueError('WAV has no audio samples')
    duration = params.nframes / params.framerate
    max_duration = ((capacity - 44) // frame_bytes) / params.framerate
    details = f'{duration:.3f} s / {max_duration:.3f} s max at {params.framerate} Hz'
    if extracted_original:
        return original, f'{details}, restored 8 missing bytes from backup1.bin'
    if data == original:
        return original, f'{details}, original bytes retained'
    if 44 + len(frames) > capacity:
        raise ValueError(f'WAV is too large after stripping metadata '
                         f'({44 + len(frames):,} bytes / {capacity:,} bytes max, '
                         f'{duration:.3f} s / {max_duration:.3f} s max)')
    output = io.BytesIO()
    with wave.open(output, 'wb') as wav:
        wav.setparams(params)
        wav.writeframes(frames)
    return output.getvalue(), details


def jpeg_dimensions(data):
    """Validate the baseline frame header and locate its compressed scan."""
    pos = 2
    dimensions = None
    while pos < len(data) - 2:
        if data[pos] != 255:
            raise ValueError('invalid JPEG marker')
        while pos < len(data) and data[pos] == 255:
            pos += 1
        if pos + 2 >= len(data):
            break
        marker = data[pos]
        pos += 1
        length = int.from_bytes(data[pos:pos + 2], 'big')
        if length < 2 or pos + length > len(data) - 2:
            raise ValueError('invalid JPEG segment length')
        if marker in (0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCC, 0xCD, 0xCE, 0xCF):
            raise ValueError('expected baseline JPEG with progressive and arithmetic coding disabled')
        if marker == 0xC0:
            if dimensions or length != 17 or data[pos + 2] != 8 or data[pos + 7] != 3:
                raise ValueError('expected an 8-bit, three-component JPEG')
            if data[pos + 9:pos + 16:3] != bytes((0x22, 0x11, 0x11)):
                raise ValueError('expected 4:2:0 JPEG subsampling')
            height, width = struct.unpack_from('>HH', data, pos + 3)
            dimensions = (width, height)
        if marker == 0xDA:
            if dimensions and pos + length < len(data) - 2:
                return dimensions
            break
        pos += length
    raise ValueError('JPEG is missing its baseline frame or image scan')


def apply_media(project, original, firmware, applied, skipped):
    wav_gaps = []
    directory = struct.unpack_from('<I', original, 0x18)[0] << 9
    wav_entries = dict(struct.iter_unpack('<II', original[directory:directory + 4 * 8]))
    paths = []
    for folder, suffixes in [('audio', ('.wav',)), ('images', ('.jpg', '.jpeg'))]:
        source = project / folder
        if source.exists():
            if not source.is_dir():
                raise ValueError(f'{folder} must be a directory')
            paths.extend(sorted((path for path in source.iterdir() if path.suffix.lower() in suffixes),
                                key=lambda path: path.name.casefold()))
    # Match stock filenames for legacy flat projects so project previews stay out of the build.
    paths.extend(sorted((path for path in project.iterdir() if path.name.lower() in OFFSETS),
                        key=lambda path: path.name.casefold()))

    replaced = set()
    for path in paths:
        label = path.relative_to(project).as_posix()
        print(f'Attempting {label}', flush=True)
        name = path.name.lower()
        try:
            if name not in OFFSETS:
                raise ValueError('filename does not match a supported firmware asset')
            if name in replaced:
                raise ValueError('the firmware slot already has a replacement in this build')
            offset = OFFSETS[name]
            capacity = original_length(original, name, offset)
            slot = original[offset:offset + capacity]
            data = path.read_bytes()
            if name.endswith('.wav'):
                data, details = prepare_wav(data, slot, capacity)
            else:
                unchanged = data == slot
                if not unchanged:
                    data = clean_jpg(data)
                width, height = jpeg_dimensions(data)
                expected_width, expected_height = jpeg_dimensions(slot)
                if (width, height) != (expected_width, expected_height):
                    raise ValueError(f'JPEG dimensions {width}×{height}, expected {expected_width}×{expected_height}')
                details = f'{width}×{height} pixels'
                if unchanged:
                    details += ', original bytes retained'
            if len(data) > capacity:
                raise ValueError(f'JPEG is too large after stripping metadata ({len(data):,} bytes / {capacity:,} bytes max)')
        except (OSError, ValueError, EOFError, wave.Error, struct.error, IndexError) as error:
            reject(label, error, skipped)
            continue
        firmware[offset:offset + len(data)] = data
        if name.endswith('.wav') and len(data) < capacity:
            # The four directory-backed WAVs have explicit original extents.
            # Keep the full prepared RIFF and allocate only inside that extent.
            if wav_entries.get(offset - directory) == capacity:
                wav_gaps.append((name, offset + len(data), offset + capacity))
        replaced.add(name)
        applied.append(label)
        print(f'  ACCEPTED {label} ({len(data):,}/{capacity:,} bytes, {details})', flush=True)
    # Prefer the same donor used in v0.2 before using other directory WAVs.
    return sorted(wav_gaps, key=lambda gap: gap[0] != '00001291.wav')


def apply_icons(directory, original, firmware, applied, skipped):
    if not directory.exists():
        return
    if not directory.is_dir():
        reject('icons', 'expected a directory', skipped)
        return

    slots, colors = icon_bank(original)
    by_name = {str(index): slot for index, slot in enumerate(slots)}
    seen = set()
    for path in sorted(directory.iterdir(), key=lambda path: path.name.casefold()):
        if path.is_dir():
            continue
        label = f'icons/{path.name}'
        print(f'Attempting {label}', flush=True)
        try:
            if path.suffix.lower() != '.png' or path.stem not in by_name:
                raise ValueError(f'expected an icon filename from 0.png to {len(slots) - 1}.png')
            if path.stem in seen:
                raise ValueError('duplicate icon ID')
            width, height, offset = by_name[path.stem]
            end = offset + width * height
            pixels, mapped = read_icon(path, (width, height), colors, original[offset:end])
        except (OSError, ValueError) as error:
            reject(label, error, skipped)
            continue
        firmware[offset:end] = pixels
        seen.add(path.stem)
        applied.append(label)
        print(f'  ACCEPTED {label} ({width}×{height} pixels, {mapped} mapped to the shared palette)', flush=True)


def apply_filters(directory, firmware, wav_gaps, applied, skipped):
    if not directory.exists():
        return firmware
    if not directory.is_dir():
        reject('filters', 'expected a directory', skipped)
        return firmware
    paths = sorted((path for path in directory.iterdir() if path.is_file() and path.suffix.lower() == '.json'),
                   key=lambda path: (path.name.casefold(), path.name))
    if not paths:
        return firmware
    print('Compiling filters in filename order.', flush=True)
    selected, states = set(), []
    result = firmware
    spill_counts = {}
    for path in paths:
        label = f'filters/{path.name}'
        print(f'Attempting {label}', flush=True)
        try:
            if path.name.casefold() in selected:
                raise ValueError('duplicate filter filename')
            state = read_filter(path)
            candidate, storage = compile_filters(firmware, [*states, state], wav_gaps)
        except (OSError, ValueError) as error:
            reject(label, error, skipped)
            continue
        result, spill_counts = candidate, storage
        selected.add(path.name.casefold())
        states.append(state)
        applied.append(label)
        print(f'  ACCEPTED {label} (filter {len(selected)})', flush=True)
    for name, count in spill_counts.items():
        print(f'  EXTRA LUTs: {count} channel table(s), {count * 256:,} bytes after {name}', flush=True)
    return result


def apply_settings(path, firmware, applied, skipped):
    if not path.exists():
        return
    label = path.name
    try:
        settings = json.loads(path.read_text(encoding='utf-8-sig'))
        if not isinstance(settings, dict):
            raise ValueError('expected a JSON object')
        if settings.keys() - {'disableFlashLed'}:
            raise ValueError('unknown firmware setting')
        disable_flash = settings.get('disableFlashLed', False)
        if type(disable_flash) is not bool:
            raise ValueError('disableFlashLed must be a JSON boolean')
        if not disable_flash:
            return
        for offset, expected, _ in FLASH_LED_PATCHES:
            if firmware[offset:offset + len(expected)] != expected:
                raise ValueError(f'expected stock LED instruction at 0x{offset:X}')
    except (OSError, ValueError) as error:
        reject(label, error, skipped)
        return

    for offset, _, replacement in FLASH_LED_PATCHES:
        firmware[offset:offset + len(replacement)] = replacement
    applied.append(label)
    print(f'  ACCEPTED {label} (photo/fill light and video recording blink disabled)', flush=True)


def compile_project(project, timestamp, applied, skipped):
    original = SOURCE.read_bytes()
    if hashlib.sha256(original).hexdigest() != SOURCE_HASH:
        raise ValueError('backup1.bin differs from the verified G6 original')
    if not struct.unpack_from('<I', original, 0x14)[0] < timestamp <= 0x7FFFFFFF:
        raise ValueError('current UTC time is outside the supported firmware timestamp range')
    firmware = bytearray(original)
    print(f'Compiling {project}', flush=True)
    wav_gaps = apply_media(project, original, firmware, applied, skipped)
    apply_icons(project / 'icons', original, firmware, applied, skipped)
    firmware = apply_filters(project / 'filters', firmware, wav_gaps, applied, skipped)
    apply_settings(project / 'settings.json', firmware, applied, skipped)
    if firmware[:0xA600] != original[:0xA600] or firmware[0xF1200:] != original[0xF1200:]:
        raise ValueError('the boot/update or trailing region changed unexpectedly')
    struct.pack_into('<I', firmware, 0x14, timestamp)

    output = project / 'hx330x_sdk.bin'
    with tempfile.NamedTemporaryFile(dir=project, suffix='.tmp', delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(firmware[:-1])
            stream.close()
            temporary.replace(output)
        finally:
            stream.close()
            temporary.unlink(missing_ok=True)
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project', type=Path,
                        help='Profile folder with optional audio/, images/, icons/, filters/ and settings.json')
    parser.add_argument('--min-timestamp', type=int, default=0, help='Timestamp already installed on the camera')
    args = parser.parse_args()
    project = args.project.resolve()
    if not project.is_dir():
        parser.error(f'project folder does not exist: {project}')
    applied, skipped = [], []
    try:
        latest = args.min_timestamp
        installed = project / 'hx330x_sdk.bin'
        if installed.is_file():
            with installed.open('rb') as stream:
                header = stream.read(24)
            if len(header) == 24 and header[4:8] == b'BLDR':
                latest = max(latest, struct.unpack_from('<I', header, 0x14)[0])
        timestamp = max(int(time.time()), latest + 1)
        output = compile_project(project, timestamp, applied, skipped)
    except (BuildCancelled, KeyboardInterrupt):
        print('Build cancelled. No firmware was written.', file=sys.stderr)
        return 1
    except (OSError, ValueError) as error:
        print(f'Build failed: {error}. No firmware was written.', file=sys.stderr)
        return 1
    print(f'\nWrote {output} (1,048,575 bytes, UTC Unix timestamp {timestamp}).')
    print(f'Applied ({len(applied)}): {", ".join(applied) or "none"}')
    print(f'Skipped ({len(skipped)}): {", ".join(skipped) or "none"}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
