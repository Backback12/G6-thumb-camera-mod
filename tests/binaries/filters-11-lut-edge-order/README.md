# filters-11-lut-edge-order

Unix timestamp **1797350766** (2026-12-15T16:06:06.000Z).
[hx330x_sdk.bin](hx330x_sdk.bin) is 1,048,575 bytes. SHA-256 `897eb29043556b35aabe628dd186744e485c7e62faafa6d82e5ce4ded239d9a7`.

The owner reported white outlines over near-normal color at **11/3** and clear white seams at **11/18**. Both use bank B with A zero and are starred in the filter editor. The flat LUT was gray in 13 and 15, and white in 14. The matched A/B trials use the same edge gate and T/U/V. [Full camera observations and register trace](../../FILTERS_Plan.md#hardware-feedback-build-11)

Start at Normal (0). Short Down advances, Up reverses, and the 21st Down returns to Normal. Use a smooth grayscale ramp that spans dark and bright values, a thin physical line on a flat neutral patch and a few colored patches. Keep the camera, lighting, EV/WB and capture size fixed. Check that the ramp in 1 is smooth and that 4 and 7 put their seams at visibly different positions. The filter editor has a grayscale ramp for setup.

- **Coexistence** Compare 1/2/3 and 4/5/6. In the stepped recipe, record the flat fill on both sides and the narrow response around the physical line and the LUT seam separately.
- **Processing order** Compare 4→5 with 7→8 for A and 4→6 with 7→9 for B. Subtract or visually compare each fixed-edge photo against its matched bypass photo. An additional narrow response that follows the seam as it moves supports edge processing on LUT-shaped data. A response fixed to physical edges while the LUT seam moves supports an earlier or separate spatial input. A broad brightness change can obscure either result.
- **Polarity and parallel paths** Compare 4/5/6 with 10/11/12 for the reversed step, and 13/14/15 for a flat RGB LUT. A physical line visible with the flat LUT supports a contribution that survives the LUT. Repeat with the RGB split at 16/17/18 and with both banks at 19/20.
- **Capture path** Save repeated photos for 1–9 and at least 13–15. In Video mode, select positions 4, 5 and 6 from Normal before starting each short clip. Check the live image just before and after Record starts and compare the saved clips. Re-select each position after any mode switch. Log lighting/settings, position, live appearance and saved output.

| Position | ID | Look | Comparison |
| ---: | --- | --- | --- |
| 0 | 00 | Normal | Original adaptive color and edge behavior. |
| 1 | 19 | Identity / bypass | Look for lines at scene edges and any response on the smooth ramp. |
| 2 | 1A | Identity / A only | Look for lines at scene edges and any response on the smooth ramp. |
| 3 | 1B | Identity / B only | Look for lines at scene edges and any response on the smooth ramp. |
| 4 | 1C | Step at 96 / bypass | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 5 | 1D | Step at 96 / A only | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 6 | 1E | Step at 96 / B only | The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills. |
| 7 | 20 | Step at 160 / bypass | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 8 | 21 | Step at 160 / A only | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 9 | 22 | Step at 160 / B only | Same output levels as the 96 step. Check whether any added outline moves with the seam. |
| 10 | 23 | Reverse step at 96 / bypass | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 11 | 24 | Reverse step at 96 / A only | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 12 | 25 | Reverse step at 96 / B only | Swaps the same two output levels. Compare outline polarity at the same seam. |
| 13 | 26 | Flat 128 / bypass | All three channels map to 128. Check whether the physical line remains visible. |
| 14 | 27 | Flat 128 / A only | All three channels map to 128. Check whether the physical line remains visible. |
| 15 | 28 | Flat 128 / B only | All three channels map to 128. Check whether the physical line remains visible. |
| 16 | 29 | RGB split / bypass | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 17 | 2A | RGB split / A only | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 18 | 2B | RGB split / B only | Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams. |
| 19 | 2C | Identity / A and B | Compare with 2 and 3 for the interaction between banks at physical lines. |
| 20 | 01 | Step at 96 / A and B | Compare with 5, 6 and 19 for seam and physical-line response with both banks. |

For a photo comparison, sample the same strip along the ramp and the same patch around the physical line. Find the seam in each bypass frame first. Compare the local difference around that seam with the difference several pixels into the flats. Preserve original JPEGs so exposure drift, registration and compression can be checked. A seam in a bypass frame by itself is the expected LUT step. Flat fills may change across banks, as seen in build 09.

The firmware sets RGB LUT and edge modes separately. It uses the two existing selector blocks and the stock writers, with four replaced stock LUT sources and L2 identity. The 20 descriptors occupy `8DF20..8E05F` and reuse the original zero and perimeter records. All probes keep matrix, saturation and color on the original baseline. Fixed-edge controls use T/U/V = 20/4/15. Instruction tests verify the uploaded tables and register state. Camera observations show lines at LUT seams. Paired saved photos and video results are still pending, and the ASIC order remains open.

Rebuild with `node tests/tools/patch_g6.js --tests --round 8 --force`. Add `--min-timestamp UNIX` for a newer installed build missing from the repository. [Research notes](../../FILTERS_Plan.md#build-11-lut-and-convolution-order)
