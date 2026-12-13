# filters-10-cartoon

Unix timestamp **1796010700** (2026-11-30T03:51:40.000Z).
[hx330x_sdk.bin](hx330x_sdk.bin) is 1,048,575 bytes. SHA-256 `fb27b3138526403bc2f2fd14b1aeccfbd5e111db199f664d577c35ac920cb25b`.

Start at Normal (0). Short Down advances, Up reverses, and the 25th Down returns to Normal. Use a fixed scene with a bright flat area, dark objects, color patches and a few thin lines. Keep exposure settings and capture size the same for comparisons.

- **Cartoon candidates** 5 and 8 use full-range posterization with stock or narrow A. 13 uses the narrower kernel and a softer palette. 19 and 22 use the narrower kernel with fewer colors.
- **Blue shadows and yellow highlights** 16 is the plain two-swatch test. Compare with 17–20 for the four line treatments. 23–24 substitute brick and cyan.
- **Whiteness** Compare 1/2 for edge only, 3/10 for full versus capped palette with edge bypass, and 5/11 for the same LUT comparison with stock A. If 10 loses the white flats and 11 brings them back, the spatial path contributes. Compare 14/15 for a separate brightness-word test. Compare 7/12 for bank B.
- **Lines and noise** Compare 4/5/6 for T=0/20/40, 5/8 for stock versus narrow A, and 7/9 or 18/20 for bank-B coefficient reversal. Note whether outlines darken, disappear or pick up noise. The sign change is an experiment.

| Position | ID | Look | Comparison |
| ---: | --- | --- | --- |
| 0 | 00 | Normal | Original adaptive color and edge behavior. |
| 1 | 19 | Identity / bypass | Fixed identity LUT and edge bypass. Use as the plain comparison. |
| 2 | 1A | Identity / stock A | Compare with 1 to see white areas caused by enabling the stock edge stage. |
| 3 | 1B | Full four-level / bypass | Each channel uses 0, 85, 170, 255. Compare with 10 to isolate the LUT cap. |
| 4 | 1C | Full four-level / stock A, T=0 | Matches the posterized edge recipe from 09/26. Compare with 5 and 6 for noise and faint lines. |
| 5 | 1D | Full four-level / stock A, T=20 | Dark outline candidate. Compare with 3 and 11 for white interiors and dark lines. |
| 6 | 1E | Full four-level / stock A, T=40 | Same palette and kernel as 5. Look for cleaner flats and loss of weak lines. |
| 7 | 20 | Full four-level / stock B | White-outline overlay candidate. Compare with A in 5 and reversed B in 9. |
| 8 | 21 | Full four-level / narrow A | Compare with 5 for thinner outlines, less halo or lost detail. |
| 9 | 22 | Full four-level / reversed B | Compare with 7. Reversed coefficients try for dark lines over the fills. Polarity is unknown. |
| 10 | 23 | Capped four-level / bypass | Each channel uses 20, 78, 138, 200 at the same thresholds as 3. |
| 11 | 24 | Capped four-level / stock A | Compare with 5 and 10. If white flats return here, the edge stage contributes to the whiteness. |
| 12 | 25 | Capped four-level / stock B | Compare with 7 and 10 for preserved fills and white outlines. |
| 13 | 26 | Capped four-level / narrow A | Compare with 8 and 11 for a softer palette and thinner ink. |
| 14 | 27 | Capped four-level / fixed brightness 128 | Same LUT and edge kernel as 11. Fixed color record is the control for 15. |
| 15 | 28 | Capped four-level / fixed brightness 80 | Only color word 2 changes versus 14. Check whether white interiors darken while lines survive. |
| 16 | 29 | Blue shadows / yellow highlights | Shared brightness estimate feeds two swatches with a split at input 128. Edge bypass. |
| 17 | 2A | Blue/yellow / stock A | Compare with 16. Look for dark outlines around objects and at the blue/yellow boundary. |
| 18 | 2B | Blue/yellow / stock B | Compare with 16 and 17 for a white-outline overlay with the two fills. |
| 19 | 2C | Blue/yellow / narrow A | Compare with 17 for thinner dark lines and cleaner flat areas. |
| 20 | 01 | Blue/yellow / reversed B | Compare with 18 for a dark overlay over the two fills. |
| 21 | 02 | Two levels per RGB channel / bypass | Independent RGB thresholds produce up to eight nominal colors. Each channel uses 26 or 222. |
| 22 | 03 | Two levels per RGB channel / narrow A | Compare with 21 for a limited full-color palette with lines. |
| 23 | 04 | Brick shadows / cyan highlights | Same brightness split as 16 with LUT channels swapped. Edge bypass. |
| 24 | 05 | Brick/cyan / narrow A | Compare with 23 and with blue/yellow ink in 19. |

The full and capped LUTs share thresholds 64, 128 and 192. The full table outputs `0,85,170,255`, and capped outputs `20,78,138,200`. Both allow up to 64 independent RGB tuples at the LUT. Positions 21–22 allow up to eight. Positions 16–20 and 23–24 use matrix rows `[77,150,29]/256` to give the three LUTs a shared brightness estimate. With a shared input, the threshold at 128 selects target swatches `#1A1A7C / #DEDE44` (blue/yellow) or `#7C1A1A / #44DEDE` (brick/cyan). The swatches describe LUT outputs. Camera output depends on the ISP stage order and subsequent processing.

The edge tests use stock A, a narrow A with +1 on a 3×3 perimeter and center −9, stock B, or sign-reversed stock B. Build 09 saw dark edges with stock A and white overlay edges with stock B. T=20 reduced noise and T=40 dropped weak lines in that build. Bank polarity, final brightness and hardware stacking order remain open.

Built from the verified original backup. Two existing dispatch blocks at `5962C..5973B` and `59A1C..59A93` hold 76 and 96 instruction bytes respectively, with NOP padding. The original upload/writer and Normal fallbacks are reused. Twenty-four 16-byte descriptors occupy `8DF20..8E09F` in the unselected ID-1F tone source. Inactive records `8164C..8174B` hold matrix, kernels and the two color records. L0/L1/L3/L4 replace four stock palette sources. L2 identity and the five existing RAM slots provide the LUT storage. Boot and update code, media, WAV slots and trailing storage are preserved. Export writes the timestamp and removes the single last FF byte.

Rebuild with `node tests/tools/patch_g6.js --tests --round 7 --force`. Add `--min-timestamp UNIX` for a newer installed build that is missing from the repository. The instruction tests verify register and LUT writes. The looks await hardware results. [Research notes](../../FILTERS_Plan.md#build-10-cartoon-palettes-and-highlight-control)
