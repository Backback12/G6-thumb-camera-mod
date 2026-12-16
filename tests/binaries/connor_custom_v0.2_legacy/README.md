# Archived connor_custom_v0.2

Built UTC: 2026-12-06T17:36:30+00:00. Unix timestamp: **1796578590**.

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

All 18 channel tables (six RGB presets) are copied into a checked 4,608-byte heap allocation during a custom LUT change. The selected three tables are uploaded to the ISP, then the allocation is freed. No persistent RAM pointer or bank extension; allocation failure uses the stock LUT fallback. The matrix-only preset allocates no LUT memory.

The existing LUT switch at 0x5962C..0x5973B is replaced in place; parameter slots at 0x81614 are reused. LUT source data fits after the shortened 00001291.wav RIFF/PCM end, within its original 70,104-byte resource slot. Its playable bytes and source WAV are unchanged. No new code/data in the final FF area. Original LUT/tone libraries and loader are preserved.

Boot/SD-update bytes 0x200..0xA5FF are unchanged, as are other application routines outside the documented filter/cycle edits. Header timestamp changes at 0x14; output removes one final FF. Filter code is gated by the active ISP and custom effect ID, not inserted into boot/update entry points. Hardware validation after a full power cycle and during recording is still required.

SHA-256: `05e4466b57f252926e26f6a4960cabf1866b1be94204899891d9b5c3eb4f184a`.

The current profile holds the same source media and filter records under the filenames above. Its current Python build uses stock LUT slots and a 768-byte temporary allocation for filters that use overflow tables. The patch map below describes the archived binary. [Current profile](../../../firmware_profiles/connor_custom_v0.2/)

## Filter patch map

| Offset | Bytes | Change |
| --- | ---: | --- |
| 0x81614 | 28 | per-filter LUT offsets |
| 0x81630 | 24 | inverted-reality-glitch.json matrix |
| 0x81480 | 4 | matrix pointer |
| 0x81530 | 4 | saturation pointer |
| 0x815E0 | 4 | color pointer |
| 0x813F7 | 1 | baseline edge |
| 0x81484 | 4 | matrix pointer |
| 0x81534 | 4 | saturation pointer |
| 0x815E4 | 4 | color pointer |
| 0x813F8 | 1 | baseline edge |
| 0x81488 | 4 | matrix pointer |
| 0x81648 | 17 | lut-funky-darks.json saturation |
| 0x81538 | 4 | saturation pointer |
| 0x815E8 | 4 | color pointer |
| 0x813F9 | 1 | baseline edge |
| 0x8165C | 24 | neon-barf.json matrix |
| 0x8148C | 4 | matrix pointer |
| 0x8153C | 4 | saturation pointer |
| 0x815EC | 4 | color pointer |
| 0x813FA | 1 | baseline edge |
| 0x81674 | 24 | subtle-rainbow.json matrix |
| 0x81490 | 4 | matrix pointer |
| 0x8168C | 17 | subtle-rainbow.json saturation |
| 0x81540 | 4 | saturation pointer |
| 0x815F0 | 4 | color pointer |
| 0x813FB | 1 | baseline edge |
| 0x816A0 | 24 | temp.json matrix |
| 0x81494 | 4 | matrix pointer |
| 0x81544 | 4 | saturation pointer |
| 0x815F4 | 4 | color pointer |
| 0x813FC | 1 | baseline edge |
| 0x81498 | 4 | matrix pointer |
| 0x81548 | 4 | saturation pointer |
| 0x815F8 | 4 | color pointer |
| 0x813FD | 1 | baseline edge |
| 0xA83C0 | 4608 | LUT source bank after declared WAV end |
| 0x5962C | 272 | in-place checked allocation/LUT upload/free |
| 0x39940 | 4 | forward wrap |
| 0x39968 | 4 | reverse wrap |
| 0x7C504 | 26 | cycle IDs; inactive slots zeroed |

RAM ownership: original malloc 0x26760 / free 0x2695C. The allocator skips occupied blocks; returned spans must fit 0x02000000..0x02200000. No guessed fixed RAM address is used. The stock fixed bank 0x02008E40..0x0200953F and adjacent tone buffers are not expanded.
