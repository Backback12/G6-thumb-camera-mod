# Firmware test builds

Builds **01..09 and 11 have owner feedback**. Build 10 tests cartoon palettes and outlines. Build 11 reported broad whitening with bank A and white outlines with bank B. Bookmarks include 09/9 bold primaries, 09/14 white-edge overlay, 11/3 white outlines and 11/18 RGB split with white seams. Rebuild older files with a newer timestamp before switching back.

Source: original backup, SHA-256 `278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184`. New files are **1,048,575 bytes**: full little-endian Unix timestamp at `0x14..0x17`, then exactly one final `FF` removed. Asset bytes are original.

| Folder | Unix timestamp | UTC | Description |
| --- | ---: | --- | --- |
| [2A](2A/hx330x_sdk.bin) | 1778742570 | 2026-05-14T07:09:30.000Z | Existing custom audio/photo test; 1,048,575 bytes. |
| [2B](2B/hx330x_sdk.bin) | 1778742571 | 2026-05-14T07:09:31.000Z | Existing custom audio/photo test; 1,048,576 bytes. |
| [2C](2C/hx330x_sdk.bin) | 1778742572 | 2026-05-14T07:09:32.000Z | Existing custom audio/photo test; 1,048,576 bytes. |
| [filters-01-curve](filters-01-curve/hx330x_sdk.bin) | 1795244471 | 2026-11-21T07:01:11.000Z | 17-value curve; Normal + 7 test filters. |
| [filters-02-matrix](filters-02-matrix/hx330x_sdk.bin) | 1795244472 | 2026-11-21T07:01:12.000Z | Color matrix; Normal + 7 test filters. |
| [filters-03-lut-color](filters-03-lut-color/hx330x_sdk.bin) | 1795244473 | 2026-11-21T07:01:13.000Z | Posterization and 88-byte controls; Normal + 7 test filters. |
| [filters-04-matrix-fields](filters-04-matrix-fields/hx330x_sdk.bin) | 1795369668 | 2026-11-22T17:47:48.000Z | Matrix sign and offset fields; Normal + 7 test filters. |
| [filters-05-color-fields](filters-05-color-fields/hx330x_sdk.bin) | 1795369669 | 2026-11-22T17:47:49.000Z | Contrast and adjacent color fields; Normal + 7 test filters. |
| [filters-06-calibration](filters-06-calibration/hx330x_sdk.bin) | 1795378051 | 2026-11-22T20:07:31.000Z | Combined offset and color calibration; Normal + 14 test filters. |
| [filters-07-poster-bits](filters-07-poster-bits/hx330x_sdk.bin) | 1795388951 | 2026-11-22T23:09:11.000Z | LUT/primary posterization and bit masking; Normal + 20 test filters. |
| [filters-08-nine-controls](filters-08-nine-controls/hx330x_sdk.bin) | 1795496042 | 2026-11-24T04:54:02.000Z | Nine brightness-adapted color controls; Normal + 20 test filters. |
| [filters-09-convolution](filters-09-convolution/hx330x_sdk.bin) | 1795928531 | 2026-11-29T05:02:11.000Z | Convolution, controls and stage combinations; Normal + 26 test filters. |
| [filters-10-cartoon](filters-10-cartoon/hx330x_sdk.bin) | 1796010700 | 2026-11-30T03:51:40.000Z | Cartoon palettes, line art and highlight control; Normal + 24 test filters. |
| [filters-11-lut-edge-order](filters-11-lut-edge-order/hx330x_sdk.bin) | 1797350766 | 2026-12-15T16:06:06.000Z | LUT and convolution order controls; Normal + 20 test filters. |

Rebuild 11 with `node tests/tools/patch_g6.js --tests --round 8 --force`. Rounds 7/6/5/4 make builds 10/09/08/07 respectively. Earlier rounds 1/2/3 make 01..03, 04/05 and 06. Add `--min-timestamp NUMBER` when needed. Saved test and custom binaries supply the timestamp floor.

[Build 11 feedback](../FILTERS_Plan.md#hardware-feedback-build-11) includes the flat-LUT A/B comparison and ISP register trace. [07/08 feedback](../FILTERS_Plan.md#hardware-feedback-builds-07-and-08) includes the warm cartoon bookmark at 07/8, shadow noise and brightness-band observations.

**Position 0 = startup Normal.** Short Down advances and Up reverses. Build 11 has positions 0..20. [Build 11 test guide](filters-11-lut-edge-order/README.md) · [Build 10 test guide](filters-10-cartoon/README.md) · [Build 09 test guide](filters-09-convolution/README.md).

Keep scene, lighting and EV/WB fixed. In 08, compare every probe with position 1, noting which hues/brightness bands change, whether effects follow an object across the screen, and whether gray/white/black, detail or noise change. In 07, compare 1/2/10/11/3 for matched LUT/color effects; 18/19 should match and 20 should be grayscale.

## filters-01-curve

Large strength changes and broad index bands; other stages restore baseline.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | All 0 | Zero control. |
| 2 | `1A` | All 31 | Maximum 5-bit value; compare directly with position 1. |
| 3 | `1B` | All 8 | Low fixed strength. |
| 4 | `1C` | All 16 | Middle fixed strength; not assumed identical to Normal. |
| 5 | `1D` | Indices 0..5 only | Low index band at 31; everything else 0. |
| 6 | `20` | Indices 6..11 only | Middle index band at 31; everything else 0. |
| 7 | `21` | Indices 12..16 only | High index band at 31; everything else 0. |

SHA-256: `37d9d1cb5bd07e25292d904ff672cdac09ca93d9c529d4d1533c544878fcb5f5`.

## filters-02-matrix

Strong component isolation, swaps and offsets; fixed identity is the control.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | Identity | Compare subsequent positions with this fixed matrix. |
| 2 | `1A` | Component 0 only | Only the first diagonal component passes. |
| 3 | `1B` | Component 1 only | Only the middle diagonal component passes. |
| 4 | `1C` | Component 2 only | Only the last diagonal component passes. |
| 5 | `1D` | Swap 0 and 2 | Swap the outer components; identify their visible colors. |
| 6 | `20` | Copy component 0 | Repeat one record row; tests matrix orientation and component meaning. |
| 7 | `21` | Identity + offsets 32 | Large offset change; compare with position 1. |

SHA-256: `d80b13e4eff330fb755fd2969aa1b3e508e8e164c5a5029bebb421460667540d`.

## filters-03-lut-color

Four-level LUT and large word-0/word-2 changes, with original 1E as the fixed-record control.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `06` | Four-level posterization | Each channel maps to 0,85,170,255 instead of inversion. |
| 2 | `1E` | Original 1E control | Original words 0/2 = 255/200; other record fields remain original. |
| 3 | `19` | Word 2 = 0 | Only word 2 differs from position 2; brightness/EV-related. |
| 4 | `1A` | Word 2 = 255 | Only word 2 differs from position 2; brightness/EV-related. |
| 5 | `1B` | Word 0 = 0 | Only word 0 differs from position 2; contrast/gain hypothesis. |
| 6 | `1C` | Word 0 = 128 | Only word 0 differs from position 2; contrast/gain hypothesis. |
| 7 | `01` | Original grayscale | Original matrix at 0x8177E is retained. |

SHA-256: `2305795168b9c21d96cb48d9cafe5c6e236ac44c4e5e12ba9085261772b793b5`.

## filters-04-matrix-fields

Identity control, red-coefficient sign boundary, then large equal-channel offset changes.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | Identity | Fixed RGB identity; compare every probe with position 1. |
| 2 | `1A` | Red coefficient 511 | Largest positive signed-10-bit value, if signed; expect stronger red. |
| 3 | `1B` | Red coefficient 512 | Sign boundary: red loss/clipping supports signed encoding; brighter red supports unsigned. |
| 4 | `1C` | Red coefficient 1023 | Encoded -1 in signed two's complement, nearly 4x if unsigned. Green/blue stay at 256. |
| 5 | `1D` | All offsets 63 | Largest positive signed-7-bit value, if signed; compare with identity. |
| 6 | `20` | All offsets 64 | Offset sign boundary, if signed; compare directly with position 5. |
| 7 | `21` | All offsets 127 | Encoded -1 in signed two's complement; compare with identity and position 5. |

SHA-256: `b5693e09ec3cc29459b3a1b36b9b1a4e4f78ea802a2c12a7d13cf5c15644e2bb`.

## filters-05-color-fields

Fixed word-2 brightness of 128; isolate words 0, 1 and 3 with large changes.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | Fixed control | Words 0..3 all 128; not assumed identical to Normal. |
| 2 | `1A` | Word 0 = 0 | Compare black/white separation with position 1; brightness word 2 stays 128. |
| 3 | `1B` | Word 0 = 255 | Compare directly with positions 1 and 2 for contrast/gain behavior. |
| 4 | `1C` | Word 1 = 0 | Unknown field at B15C[15:8]; report any tint, brightness or unchanged image. |
| 5 | `1D` | Word 1 = 255 | Opposite endpoint of word 1; all other words match position 1. |
| 6 | `20` | Word 3 = 0 | Unknown field at B15C[7:0]; compare with position 1. |
| 7 | `21` | Word 3 = 255 | Opposite endpoint of word 3; all other words match position 1. |

SHA-256: `98f34d7b698a7f5807c5a7b9de937b5dd54c6ce0987a22897efd5df7e9743d8d`.

## filters-06-calibration

14 probes plus Normal: compare matrix offsets with position 1, color words with position 8.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | Identity control | Compare black/blue shadows with position 1; only listed offsets change. |
| 2 | `1A` | Offsets 64/0/0 | Compare black/blue shadows with position 1; only listed offsets change. |
| 3 | `1B` | Offsets 0/64/0 | Compare black/blue shadows with position 1; only listed offsets change. |
| 4 | `1C` | Offsets 0/0/64 | Compare black/blue shadows with position 1; only listed offsets change. |
| 5 | `1D` | Offsets 64/64/64 | Exact parameter reference for bookmarked 04/6 blue shadows. |
| 6 | `1E` | Offsets 63/63/63 | Compare black/blue shadows with position 1; only listed offsets change. |
| 7 | `20` | Offsets 127/127/127 | Retest the unreported 04/7. |
| 8 | `21` | Fixed color control | Words 0..3 all 128; compare color probes with this position 8. |
| 9 | `22` | Word 0 = 64 | Midrange contrast probe; word 2 stays 128. |
| 10 | `23` | Word 0 = 192 | Midrange contrast probe; word 2 stays 128. |
| 11 | `24` | Word 1 = 64 | Does this change whitepoint/brightness, primary bands, or both? |
| 12 | `25` | Word 1 = 192 | Does this change whitepoint/brightness, primary bands, or both? |
| 13 | `26` | Word 3 = 64 | Report the mapping of red/green/blue and any gray tint; intermediate remap value. |
| 14 | `27` | Word 3 = 192 | Report the mapping of red/green/blue and any gray tint; intermediate remap value. |

SHA-256: `1e71b411c1de140342d87d30a09eebce5929b413838cf59da5350e77057344a1`.

## filters-07-poster-bits

20 probes plus Normal. Separate LUT quantization from word-1 color effects, combine them, and check saturation high-bit masking.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `19` | Fixed control; no LUT | Words 0..3 all 128; same control as position 10. Reference for LUT probes. |
| 2 | `06` | RGB four levels | Same table values as 03/1, with fixed color control; compare with 1. |
| 3 | `07` | RGB four levels + word 1 = 64 | Only word 1 differs from position 2; only the LUT differs from position 11. |
| 4 | `08` | R/G four levels; B identity | Isolate quantization of red/green; blue remains continuous. |
| 5 | `0C` | B four levels; R/G identity | Isolate blue quantization. |
| 6 | `03` | R/G eight levels; B identity | Compare with position 4 for four versus eight levels on the same channels. |
| 7 | `09` | R/G four levels; B two levels | Blue becomes 0/255 at input 128. |
| 8 | `0A` | R/G four levels; B eight levels | Compare with positions 2 and 7 for blue quantization strength. |
| 9 | `0B` | B eight levels; R/G identity | Compare with position 5 for four versus eight levels on blue. |
| 10 | `1A` | Fixed color control | Words 0..3 all 128; reference for positions 11..17. |
| 11 | `1B` | Word 1 = 64 (bookmark) | Compare with position 10 and the word-1-only bookmark at 11; channel LUT stage restores baseline. |
| 12 | `1C` | Word 1 = 127 | Compare with 128 at position 10: a large discontinuity may indicate a sign/mode boundary; small changes are inconclusive. |
| 13 | `1D` | Word 1 = 129 | Compare with 128 at position 10: a large discontinuity may indicate a sign/mode boundary; small changes are inconclusive. |
| 14 | `1E` | Word 1 = 192 | Compare with position 10 and the word-1-only bookmark at 11; channel LUT stage restores baseline. |
| 15 | `20` | Word 1 = 64; brightness 96 | Compare with position 10 and the word-1-only bookmark at 11; channel LUT stage restores baseline. |
| 16 | `21` | Word 1 = 64; brightness 160 | Compare with position 10 and the word-1-only bookmark at 11; channel LUT stage restores baseline. |
| 17 | `22` | Word 1 = 64; contrast 192 | Compare with position 10 and the word-1-only bookmark at 11; channel LUT stage restores baseline. |
| 18 | `23` | Raw saturation 16 -> field 16 | All 17 low-five-bit fields are 16; compare with raw 48 at position 19. |
| 19 | `24` | Raw saturation 48 -> field 16 | Should match raw 16 at position 18: bit 5 is discarded by the writer. |
| 20 | `25` | Raw saturation 32 -> field 0 | Should produce grayscale: all low five bits are zero. |

SHA-256: `cb7ce05a85f7bbda2a8821fc16f5a5a9ca890eaecc9531cb66b0755edf0846e2`.

## filters-08-nine-controls

20 probes plus Normal: fixed control, isolated words 4..12 at 0/255, then all nine at 128. Compare with position 1.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original mode-dependent baseline. |
| 1 | `01` | Fixed color control | Words 0..3 = 128, words 4..12 = 64; other stages restore baseline. |
| 2 | `19` | Word 4 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 3 | `1A` | Word 4 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 4 | `1B` | Word 5 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 5 | `1C` | Word 5 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 6 | `1D` | Word 6 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 7 | `1E` | Word 6 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 8 | `20` | Word 7 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 9 | `21` | Word 7 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 10 | `22` | Word 8 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 11 | `23` | Word 8 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 12 | `24` | Word 9 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 13 | `25` | Word 9 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 14 | `26` | Word 10 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 15 | `27` | Word 10 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 16 | `28` | Word 11 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 17 | `29` | Word 11 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 18 | `2A` | Word 12 = 0 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 19 | `2B` | Word 12 = 255 | Only this word differs from 1. Report affected hue/brightness/position, noise/detail, and black/white behavior. |
| 20 | `2C` | Words 4..12 all 128 | Double all nine color-strength values; observed overall saturation increase, exact scale unresolved. |

SHA-256: `9355e680f73f43cd390a99e5099e8118b077318d593044a9931594415b65a313`.

## filters-09-convolution

Normal + 26 probes. Explicit requested bypass, factory edges, two-bank/center/spatial kernels, control fields and matched matrix/saturation/color/LUT combinations. Pixel arithmetic and stage order remain hardware questions.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original sensor/mode-dependent processing, including its normal edge path. |
| 1 | `19` | Requested edge bypass | Compare with Normal and 2: edge mode 0 / B004 bit 11 clear; baseline sharpening is NOT the bypass control. |
| 2 | `1A` | Factory colored edges; T=0 | Reference for fixed kernels and controls: stock A, zero B, T/U/V = 0/4/15. |
| 3 | `1B` | Factory colored edges; T=20 | Compare with 2/4: does weak detail/noise disappear, or does brightness/gain change? |
| 4 | `1C` | Factory colored edges; T=40 | Compare with 2/3; reproduces the formerly unobserved factory 2C configuration. |
| 5 | `1D` | Grayscale matrix + edge | Compare with 6/2: original factory-style matrix and edge coexist. |
| 6 | `1E` | Grayscale matrix; edge bypass | Matched matrix-only control for 5. |
| 7 | `20` | Zero saturation; edge bypass | Matched saturation-only control for 8; compare brightness with matrix grayscale 6. |
| 8 | `21` | Zero saturation + edge | Compare with 7/2/5: combine the 17-byte stage with fixed edge. |
| 9 | `22` | Primary-palette color; edge bypass | Word 1 = 64; matched 88-byte-only control for 10 (06/11-like recipe). |
| 10 | `23` | Primary-palette color + edge | Compare with 9/2: do the primary bands remain with spatial outlines? |
| 11 | `24` | A center-only +1 | All other taps and bank B zero; tests direct contribution/normalization, NOT a proven identity. |
| 12 | `25` | A center-only +16 | Compare with 11: does center gain scale, clip, invert, or behave as a residual? |
| 13 | `26` | Perimeter kernel; center -16 | Only stock center EF -> F0 changes (low six bits 47 -> 48). Signed sum becomes 0 versus -1 in 2. |
| 14 | `27` | Stock kernel in B only | Compare with 2: zero A, stock B. Tests whether the two banks have the same role. |
| 15 | `28` | Stock kernel in both banks | Compare with 2/14: test combination versus replacement, without assuming serial convolution. |
| 16 | `29` | 3x3 weighted box in A; sum 16 | Blur candidate only: 1-2-1 / 2-4-2 / 1-2-1, zero B. ASIC normalization is unknown. |
| 17 | `2A` | Sobel X in A | Look at vertical versus horizontal edges; signed -1/-2 encoding is a hypothesis about the ASIC. |
| 18 | `2B` | Sobel Y in A | Compare with 17 using the same lines/text; kernel axes should swap if the spatial interpretation holds. |
| 19 | `2C` | Both kernels zero; stage enabled | Compare with requested bypass 1 and stock 2: output may be blank, residual/pass-through, or something else. |
| 20 | `01` | Stock edge; U=0 | Compare with 2 (U=4): vary only the 3-bit B100[9:7] field. |
| 21 | `04` | Identity LUT + edge; U=7 | Compare with 24 (U=4), not adaptive Normal: same identity LUT contents, maximum 3-bit U. |
| 22 | `05` | Identity LUT + edge; V=0 | Compare with 24 (V=15): vary only B100[3:0], same identity LUT contents. |
| 23 | `02` | Identity LUT; edge bypass | Matched fixed-LUT control for 24/25; L0 and L2 are both identity in this build. |
| 24 | `03` | Identity LUT + stock edge | Matched edge control for 21/22/26; compare with 23 for requested edge on/off. |
| 25 | `06` | Four-level RGB LUT; edge bypass | Matched LUT-only control for 26; compare with identity 23. |
| 26 | `07` | Four-level RGB LUT + stock edge | Compare 23/24/25/26. Are outlines spatial while interiors remain posterized? |

SHA-256: `6a4fc273b72cc242b1a931f5c9ff99e1ab3c43d33ade7749f90badbaa8dd712d`.

## filters-10-cartoon

Normal + 24 looks. Matched posterized and capped palettes, sparse RGB and brightness-based duotones, stock and narrow line kernels, bank-B polarity and fixed brightness comparisons.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original adaptive color and edge behavior. |
| 1 | `19` | Identity / bypass | Fixed identity LUT and edge bypass. Use as the plain comparison. |
| 2 | `1A` | Identity / stock A | Compare with 1 to see white areas caused by enabling the stock edge stage. |
| 3 | `1B` | Full four-level / bypass | Each channel uses 0, 85, 170, 255. Compare with 10 to isolate the LUT cap. |
| 4 | `1C` | Full four-level / stock A, T=0 | Matches the posterized edge recipe from 09/26. Compare with 5 and 6 for noise and faint lines. |
| 5 | `1D` | Full four-level / stock A, T=20 | Dark outline candidate. Compare with 3 and 11 for white interiors and dark lines. |
| 6 | `1E` | Full four-level / stock A, T=40 | Same palette and kernel as 5. Look for cleaner flats and loss of weak lines. |
| 7 | `20` | Full four-level / stock B | White-outline overlay candidate. Compare with A in 5 and reversed B in 9. |
| 8 | `21` | Full four-level / narrow A | Compare with 5 for thinner outlines, less halo or lost detail. |
| 9 | `22` | Full four-level / reversed B | Compare with 7. Reversed coefficients try for dark lines over the fills. Polarity is unknown. |
| 10 | `23` | Capped four-level / bypass | Each channel uses 20, 78, 138, 200 at the same thresholds as 3. |
| 11 | `24` | Capped four-level / stock A | Compare with 5 and 10. If white flats return here, the edge stage contributes to the whiteness. |
| 12 | `25` | Capped four-level / stock B | Compare with 7 and 10 for preserved fills and white outlines. |
| 13 | `26` | Capped four-level / narrow A | Compare with 8 and 11 for a softer palette and thinner ink. |
| 14 | `27` | Capped four-level / fixed brightness 128 | Same LUT and edge kernel as 11. Fixed color record is the control for 15. |
| 15 | `28` | Capped four-level / fixed brightness 80 | Only color word 2 changes versus 14. Check whether white interiors darken while lines survive. |
| 16 | `29` | Blue shadows / yellow highlights | Shared brightness estimate feeds two swatches with a split at input 128. Edge bypass. |
| 17 | `2A` | Blue/yellow / stock A | Compare with 16. Look for dark outlines around objects and at the blue/yellow boundary. |
| 18 | `2B` | Blue/yellow / stock B | Compare with 16 and 17 for a white-outline overlay with the two fills. |
| 19 | `2C` | Blue/yellow / narrow A | Compare with 17 for thinner dark lines and cleaner flat areas. |
| 20 | `01` | Blue/yellow / reversed B | Compare with 18 for a dark overlay over the two fills. |
| 21 | `02` | Two levels per RGB channel / bypass | Independent RGB thresholds produce up to eight nominal colors. Each channel uses 26 or 222. |
| 22 | `03` | Two levels per RGB channel / narrow A | Compare with 21 for a limited full-color palette with lines. |
| 23 | `04` | Brick shadows / cyan highlights | Same brightness split as 16 with LUT channels swapped. Edge bypass. |
| 24 | `05` | Brick/cyan / narrow A | Compare with 23 and with blue/yellow ink in 19. |

SHA-256: `fb27b3138526403bc2f2fd14b1aeccfbd5e111db199f664d577c35ac920cb25b`.

## filters-11-lut-edge-order

Normal + 20 probes. Compare identity, movable and reversed LUT steps, flat output and independent channel steps with bypass, A, B or both banks.

| Position | Effect ID | Test | What to compare |
| ---: | --- | --- | --- |
| 0 | `00` | Normal | Original adaptive color and edge behavior. |
| 1 | `19` | Identity / bypass | Look for lines at scene edges and any response on the smooth ramp. |
| 2 | `1A` | Identity / A only | Look for lines at scene edges and any response on the smooth ramp. |
| 3 | `1B` | Identity / B only | Look for lines at scene edges and any response on the smooth ramp. |
| 4 | `1C` | Step at 96 / bypass | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 5 | `1D` | Step at 96 / A only | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 6 | `1E` | Step at 96 / B only | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 7 | `20` | Step at 160 / bypass | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 8 | `21` | Step at 160 / A only | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 9 | `22` | Step at 160 / B only | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 10 | `23` | Reverse step at 96 / bypass | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 11 | `24` | Reverse step at 96 / A only | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 12 | `25` | Reverse step at 96 / B only | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 13 | `26` | Flat 128 / bypass | All three channels map to 128. Check whether the physical line remains visible. |
| 14 | `27` | Flat 128 / A only | All three channels map to 128. Check whether the physical line remains visible. |
| 15 | `28` | Flat 128 / B only | All three channels map to 128. Check whether the physical line remains visible. |
| 16 | `29` | RGB split / bypass | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 17 | `2A` | RGB split / A only | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 18 | `2B` | RGB split / B only | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 19 | `2C` | Identity / A and B | Compare with 2 and 3 for the interaction between banks at physical lines. |
| 20 | `01` | Step at 96 / A and B | Compare with 5, 6 and 19 for seam and physical-line response with both banks. |

SHA-256: `897eb29043556b35aabe628dd186744e485c7e62faafa6d82e5ce4ded239d9a7`.

Build 03 repurposes inactive templates at `0x81614..0x81773`. Build 05 uses the same area for four 88-byte records and `0x8DF20..0x8E027` for three more, replacing part of the unused ID-1F-only tone table. Neither build selects edge/1F effects; grayscale matrix `0x8177E`, baseline tone table `0x8DD20`, and media remain intact. Those builds include no convolution tests.

Build 06 uses seven matrices at `0x81614..0x816BB`, two color records at `0x816BC..0x8176B`, and five at `0x8DF20..0x8E0D7`. These replace inactive edge/parameter and ID-1F tone data. All selected edge bytes are zero; ID 1F is absent. Baseline tone table, channel LUTs, grayscale matrix and media remain intact. The build is independent of earlier patches.

Build 07 uses four color records at `0x81614..0x81773`, five at `0x8DF20..0x8E0D7`, and three 17-byte curves at `0x8E0D8/8E0EC/8E100`. LUTs L0/L1/L3/L4 become 8/4/2/8-level tables; L2 identity and adaptive baseline tables are preserved. LUT probes and positions 1/10 share the same fixed color-control pointer; position 3 changes only word 1 versus 2. Selected LUT IDs have their grayscale matrix cleared. No 1F/edge effects, media changes or flash-tail allocation.

Build 08 stores full 88-byte records at `0x81614 + 88*i` (4), `0x8DF20 + 88*i` (14), and `0x8E520 + 88*i` (2). Inactive effect templates, ID-1F tone data and unused LUTs are repurposed; selected IDs are 01 and 19..2C excluding 1F, so all channel-LUT paths restore baseline. L2 identity, adaptive baseline data, normal edge kernels, original media and flash tail remain intact. No new processing-code hooks.

Build 09 replaces only the existing nonzero-edge dispatch `59A1C..59A93`. Original 4E6AC, Normal 4E2E0, LUT dispatcher and all boot/update code remain intact. Descriptors use `8DF20..8E0BF` (unused 1F tone); six kernels, one saturation and one color record use `8164C..8175F`. L0 becomes identity and L1 four-level; original L2 identity and other stock tables remain. No new RAM bank, heap request, media edits or FF-tail storage. Bypass requests clear profile edge mode and B004[11]. General editor edge compilation is unchanged.

Technical details: [filter findings](../FILTERS.md), [analysis and test plan](../FILTERS_Plan.md), [patch recipes](../analysis/MODDING.md).
