# filters-09-convolution

Unix timestamp: **1795928531** (2026-11-29T05:02:11.000Z).
File: **hx330x_sdk.bin**, 1,048,575 bytes; SHA-256 `6a4fc273b72cc242b1a931f5c9ff99e1ab3c43d33ade7749f90badbaa8dd712d`.
Original backup: `278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184`. Hardware feedback: live view and saved photos agree; video is untested. 09/9 and 09/14 are bookmarked. Center-only and weighted-box recipes still give edges, and zero banks retain faint color; ordinary A+B convolution does not reproduce this ISP. T suppresses noise/weak lines. Exact scale, bank combination, U/V and physical order remain unresolved. Full feedback: [research](../../FILTERS_Plan.md#hardware-feedback-build-09).

Normal + 26 probes. Start at startup Normal (0); short Down advances, Up reverses; the 27th Down returns to Normal. The startup frame is not the explicit bypass control: Normal has its own sharpening path.

Use one fixed scene with text, vertical/horizontal lines, colored objects, flat gray and dark areas. Keep lighting/settings fixed and allow exposure to settle. A dark/flat image can be a valid kernel result. Rough descriptions by position are sufficient.

- **First:** 1/2/3/4 for bypass and factory controls; 23/24/25/26 for matched identity/posterized LUT + edge.
- **Spatial response:** 11/12 center gain; 13 zero signed-sum candidate; 16 weighted-box candidate; 17/18 directional Sobel candidates. Blur/identity/sign/normalization are hypotheses, not promises.
- **Two banks:** 2/14/15/19 (A only / B only / both / neither, stage requested on). They are not known to be two serial filters.
- **Other stages:** 5/6 matrix, 7/8 saturation, 9/10 primary-palette controls.
- **Unknown controls:** 20 versus 2 (U=0/4); 21 versus 24 (U=7/4); 22 versus 24 (V=0/15). The latter pairs use identical fixed identity LUT contents; do not compare them only with adaptive Normal.

Please note whether the effect follows edge orientation, changes flat regions or black/white, creates halos/noise, and agrees between live view and saved photos. If practical, try a short video at 2, 16 and 26, then switch photo/video modes and restart; report any changed behavior or slowdown. A comparison photo of the same scene at 23/24/25/26 would help distinguish stacking/order. Physical ISP order still cannot be inferred from CPU write order alone.

| Position | ID | Probe | Compare / question |
| ---: | --- | --- | --- |
| 0 | 00 | Normal | Original sensor/mode-dependent processing, including its normal edge path. |
| 1 | 19 | Requested edge bypass | Compare with Normal and 2: edge mode 0 / B004 bit 11 clear; baseline sharpening is NOT the bypass control. |
| 2 | 1A | Factory colored edges; T=0 | Reference for fixed kernels and controls: stock A, zero B, T/U/V = 0/4/15. |
| 3 | 1B | Factory colored edges; T=20 | Compare with 2/4: does weak detail/noise disappear, or does brightness/gain change? |
| 4 | 1C | Factory colored edges; T=40 | Compare with 2/3; reproduces the formerly unobserved factory 2C configuration. |
| 5 | 1D | Grayscale matrix + edge | Compare with 6/2: original factory-style matrix and edge coexist. |
| 6 | 1E | Grayscale matrix; edge bypass | Matched matrix-only control for 5. |
| 7 | 20 | Zero saturation; edge bypass | Matched saturation-only control for 8; compare brightness with matrix grayscale 6. |
| 8 | 21 | Zero saturation + edge | Compare with 7/2/5: combine the 17-byte stage with fixed edge. |
| 9 | 22 | Primary-palette color; edge bypass | Word 1 = 64; matched 88-byte-only control for 10 (06/11-like recipe). |
| 10 | 23 | Primary-palette color + edge | Compare with 9/2: do the primary bands remain with spatial outlines? |
| 11 | 24 | A center-only +1 | All other taps and bank B zero; tests direct contribution/normalization, NOT a proven identity. |
| 12 | 25 | A center-only +16 | Compare with 11: does center gain scale, clip, invert, or behave as a residual? |
| 13 | 26 | Perimeter kernel; center -16 | Only stock center EF -> F0 changes (low six bits 47 -> 48). Signed sum becomes 0 versus -1 in 2. |
| 14 | 27 | Stock kernel in B only | Compare with 2: zero A, stock B. Tests whether the two banks have the same role. |
| 15 | 28 | Stock kernel in both banks | Compare with 2/14: test combination versus replacement, without assuming serial convolution. |
| 16 | 29 | 3x3 weighted box in A; sum 16 | Blur candidate only: 1-2-1 / 2-4-2 / 1-2-1, zero B. ASIC normalization is unknown. |
| 17 | 2A | Sobel X in A | Look at vertical versus horizontal edges; signed -1/-2 encoding is a hypothesis about the ASIC. |
| 18 | 2B | Sobel Y in A | Compare with 17 using the same lines/text; kernel axes should swap if the spatial interpretation holds. |
| 19 | 2C | Both kernels zero; stage enabled | Compare with requested bypass 1 and stock 2: output may be blank, residual/pass-through, or something else. |
| 20 | 01 | Stock edge; U=0 | Compare with 2 (U=4): vary only the 3-bit B100[9:7] field. |
| 21 | 04 | Identity LUT + edge; U=7 | Compare with 24 (U=4), not adaptive Normal: same identity LUT contents, maximum 3-bit U. |
| 22 | 05 | Identity LUT + edge; V=0 | Compare with 24 (V=15): vary only B100[3:0], same identity LUT contents. |
| 23 | 02 | Identity LUT; edge bypass | Matched fixed-LUT control for 24/25; L0 and L2 are both identity in this build. |
| 24 | 03 | Identity LUT + stock edge | Matched edge control for 21/22/26; compare with 23 for requested edge on/off. |
| 25 | 06 | Four-level RGB LUT; edge bypass | Matched LUT-only control for 26; compare with identity 23. |
| 26 | 07 | Four-level RGB LUT + stock edge | Compare 23/24/25/26. Are outlines spatial while interiors remain posterized? |

## What changed

Only the existing nonzero-edge dispatch at **59A1C..59A93** is replaced: 96 bytes of instructions plus 24 bytes NOP padding, within its original 120 bytes. It selects per-position kernel/control descriptors, calls original **4E6AC**, then original stage gate **4ED54**. Original active-ISP/changed-ID guards, Normal path, frame synchronization and LUT dispatcher remain.

- 26 selectors/descriptors: **8DF20..8E0BF**, replacing part of unused special-ID-1F tone source; 1F is not selected.
- Six 25-byte kernels, 17-byte grayscale saturation, 88-byte color record: **8164C..8175F**. Original zero/stock edge kernels and grayscale matrix remain.
- **L0 (8E320)** becomes identity; **L1 (8E520)** becomes four-level 0/85/170/255. Original L2 identity, L3/L4 and the normal/adaptive templates remain. Uses the same five loaded + two generated RAM slots, no new heap or RAM bank.
- Selected pointer/edge entries and existing 26-entry cycle/wrap values are replaced. Current full LE timestamp at 14..17; exactly the final FF byte removed.

Original media/icons, Normal edge templates, boot/update code and trailing FF region remain intact. No WAV-gap storage and no executable appendage. This is a test-specific loader, not a change to the production/compiler UI's unsupported edge/tone export.

T/U/V mean B100 fields **[15:10]/[9:7]/[3:0]**; their image equations remain unknown. Fixed writer clears **[6:4]**. Requested bypass uses profile edge mode 0 and clears **B004[11]**; this hardware response is part of the test. A NULL kernel pointer restores a Normal template, so the test instead passes a real pointer to an all-zero kernel where needed. Signed 6-bit coefficients and all blur/edge names describe test intentions.

Rebuild: `node tests/tools/patch_g6.js --tests --round 6 --force --min-timestamp LAST_INSTALLED_UNIX`.
Validation: `node --test tests/tools/edge_probes.test.js`. Includes the original driver with all five stages together, all 26 configurations, cold starts, reverse cycling, guards, gate/bit packing, previous-binary reconstruction and independent byte allowlists. ROM-copy/flash-read/IRQ services are substituted; ISP pixels and real mode/recording behavior are not emulated.

[Findings](../../FILTERS.md) · [Research](../../FILTERS_Plan.md#convolution-and-stage-combinations-2026-11-29)
