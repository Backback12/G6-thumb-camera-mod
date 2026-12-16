"""Exercise PNG validation and the project layout through the Python compiler."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from PIL import Image

from tools.g6_icons import TRANSPARENT, icon_bank

ROOT = Path(__file__).resolve().parents[2]
ORIGINAL = (ROOT / 'original_firmware_extracted/backup1.bin').read_bytes()


class IconProjectTests(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.project = Path(workspace.name) / 'project'
        self.icons = self.project / 'icons'
        self.icons.mkdir(parents=True)
        self.output = self.project / 'hx330x_sdk.bin'

    def compile(self, answers=''):
        return subprocess.run(
            [sys.executable, '-B', str(ROOT / 'compile.py'), str(self.project)],
            input=answers, capture_output=True, encoding='utf-8',
            env={**os.environ, 'PYTHONIOENCODING': 'utf-8'},
        )

    def test_original_project_rebuilds_byte_for_byte_outside_timestamp(self):
        shutil.copytree(ROOT / 'firmware_profiles/original', self.project, dirs_exist_ok=True)
        result = self.compile()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Applied (79):', result.stdout)
        self.assertIn('Skipped (0): none', result.stdout)
        output = self.output.read_bytes()
        self.assertEqual(output[:0x14] + output[0x18:], ORIGINAL[:0x14] + ORIGINAL[0x18:-1])

    def test_rgba_png_changes_only_its_sprite_pixels(self):
        slots, colors = icon_bank(ORIGINAL)
        width, height, offset = slots[0]
        ink = next(color for color in colors if color[3] == 255)
        with Image.new('RGBA', (width, height), (255, 0, 255, 0)) as replacement:
            replacement.putpixel((0, 0), ink)
            replacement.save(self.icons / '0.png')
        result = self.compile()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        output = self.output.read_bytes()
        end = offset + width * height
        self.assertEqual(colors[output[offset]], ink)
        self.assertEqual(output[offset + 1:end], bytes([TRANSPARENT]) * (width * height - 1))
        self.assertEqual(output[:0x14] + output[0x18:offset] + output[end:],
                         ORIGINAL[:0x14] + ORIGINAL[0x18:offset] + ORIGINAL[end:-1])

    def test_cancelling_at_invalid_icon_keeps_existing_firmware(self):
        saved = b'existing export'
        self.output.write_bytes(saved)
        wrong_size = self.icons / '0.png'
        with Image.new('RGBA', (1, 1)) as replacement:
            replacement.save(wrong_size)
        wrong_format = self.icons / '1.png'
        with Image.new('RGB', (24, 24)) as replacement:
            replacement.save(wrong_format, format='JPEG')
        broken = self.icons / '2.png'
        original = (ROOT / 'firmware_profiles/original/icons/2.png').read_bytes()
        broken.write_bytes(original[:-20])
        for path, message in [(wrong_size, 'expected 24×24'), (wrong_format, 'expected a valid PNG'),
                              (broken, 'expected a valid PNG')]:
            with self.subTest(path=path.name):
                result = self.compile('n\n')
                self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
                self.assertIn(f'Skip icons/{path.name} and continue compiling? [y/N]', result.stdout)
                self.assertIn(message, result.stderr)
                self.assertIn('Build cancelled. No firmware was written.', result.stderr)
                self.assertEqual(self.output.read_bytes(), saved)
                path.unlink()

    def test_skipping_an_invalid_icon_keeps_its_stock_pixels_and_applies_later_inputs(self):
        slots, _ = icon_bank(ORIGINAL)
        with Image.new('RGBA', (1, 1)) as wrong_size:
            wrong_size.save(self.icons / '0.png')
        width, height, offset = slots[1]
        with Image.new('RGBA', (width, height), (0, 0, 0, 0)) as replacement:
            replacement.save(self.icons / '1.png')

        result = self.compile('y\n')
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('Skip icons/0.png and continue compiling? [y/N]', result.stdout)
        self.assertIn('PNG dimensions 1×1, expected 24×24', result.stderr)
        self.assertIn('Skipped (1): icons/0.png', result.stdout)
        self.assertIn('Applied (1): icons/1.png', result.stdout)
        output = self.output.read_bytes()
        end = offset + width * height
        self.assertEqual(output[offset:end], bytes([TRANSPARENT]) * (width * height))
        self.assertEqual(output[:0x14] + output[0x18:offset] + output[end:],
                         ORIGINAL[:0x14] + ORIGINAL[0x18:offset] + ORIGINAL[end:-1])
