# connor-custom-v0.1

Built UTC: 2026-11-25T05:24:28+00:00. Unix timestamp: **1795584268**.

Source: original backup1.bin. Output: hx330x_sdk.bin (1,048,575 bytes); full LE32 timestamp at 0x14 and exactly one final FF removed.

Position 0 is startup Normal; short Down advances, Up reverses. These custom combinations await hardware testing. Preview assumptions in JSON are not firmware parameters.

| Position | Effect ID | Filter file |
| ---: | --- | --- |
| 0 | 00 | Normal |
| 1 | 20 | filters/01_inverted-reality-glitch.json |
| 2 | 21 | filters/02_jagged-lut.json |
| 3 | 22 | filters/03_lut-funky-darks.json |
| 4 | 23 | filters/04_neon-barf.json |
| 5 | 24 | filters/05_subtle-rainbow.json |
| 6 | 25 | filters/06_temp.json |
| 7 | 26 | filters/07_warm-lut.json |

Media replacements: 00001565.jpg, 00001580.jpg, 00000989.wav, 00001264.wav, 00001291.wav, 00001548.wav.

Each filter has its own enabled records and channel LUTs. Disabled stages restore the factory baseline. This archived build uses FF padding at `0xF1200` for its LUT dispatch hook and records. It uses the baseline tone and edge stages.

SHA-256: `016109f811ca602ec4313cb984ba31531667f2a983d988f696e64e82cf971606`.

This README describes the archived v0.1 binary. Copy the profile before rebuilding its inputs with `python compile.py` to keep the historical export. The current compiler uses the stock LUT slots and shortened WAV space.

The original test run covered seven custom LUT dispatches, Normal fallback, 24 cycle transitions, all ten media slots and the changed-byte allowlist. The binary predates the current compiler's storage layout.
