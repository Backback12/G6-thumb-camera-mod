# Filter editor

The UI is also available as the static [firmware-editor/filter-editor](../../firmware-editor/filter-editor/) subpage. The server and Node imports remain compatible. Static catalogs refresh with `node tests/tools/export_filter_catalog.js`.

From the repository root:

```powershell
node tests/filter-emulator/server.js
```

Open **http://127.0.0.1:8787**. No npm install, packages or build step. Pass another port as the final argument if needed. Ctrl+C stops the server.

**Folder workflow:** Open a project's `custom/<project>/filters` folder, select a JSON filename to load/preview it, and use Find or the list's arrow keys to switch quickly. Refresh picks up external changes. The list includes JSON files directly inside that folder, not subfolders. Save updates the selected file; Save As uses New filename and creates a separate file, refusing existing names. A modified-file marker shows unsaved edits; switching away prompts before discarding. Save also checks for external edits before writing.

Direct folder saves use the browser's [File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access), available in supported desktop Chromium browsers such as Chrome/Edge on localhost. The browser asks for folder access. Without that API, folder loading is read only and Save JSON still downloads a file. Folder selection is session-only; reopen it after reloading. Restart an already-running Node server after updating these files so it serves `files.js`.

- Three simultaneous before/after pairs: camera, built-in RGB bars/ramps, and an uploaded image. All six previews stay visible while parameters scroll. Image/chart changes leave the camera running; Stop or leaving the page releases it. Frames stay in the browser.
- Bordered parameter sections and selected table indices survive preset/import/folder-file changes. Expand a stage and enable its checkbox; one configuration updates all three pairs. Italic labels mark unresolved meanings/models.
- The reference column shows raw value/delta against editor-neutral or original H63P/H63S static matrix/offset/color/saturation defaults. Factory matrices use canonical low-ten-bit coefficients. `?` means a field is not decoded; references do not capture adaptive runtime Normal or change the preview. Normal-edge arguments/center are shown as readonly reference metadata.
- Presets use records reconstructed by `patch_g6.js` and are named `build/position`. The editor shows build 09 and 11 hardware observations and marks when the entered firmware records differ. Starred 11/3 uses bank B for white outlines with an identity LUT. Starred 11/18 pairs the same bank with split RGB and white seams. `stock/1F` contains the original combined tone/grayscale parameters. [Saved looks](../FILTERS_Plan.md#bookmarked-looks)
- RGB LUTs and the tone table have draggable 1D curves, index/output sliders and bulk lists. X = input index; Y = output value. Dashed gray = reference where known. A LUT is a transfer curve: identity is diagonal and quantization produces stairs. Display lines connect discrete samples; the lookup remains discrete.
- Kernel banks have separate 5×5 grids, signed-display/raw-six-bit toggle, selected-tap hex/bits/register/reference, coefficient templates, bulk lists, copy and swap. Displayed rows are record order; ASIC/screen axis mapping is unresolved. Zero, perimeter, center-only, box and directional templates use the exact build-09 effective coefficients. Box did not blur in hardware, and a center-only bank was not identity.
- Edge requests distinguish Normal/baseline, explicit bypass and fixed kernels. `edgeBypass:true` is preserved in full/compact JSON; it cannot coexist with `enabled.edge:true`. Existing configs without it retain baseline behavior. Use `compile.py` to turn editor JSON with fixed or bypass requests into firmware. [Project compiler](../analysis/MODDING.md#custom-projects)
- With a LUT and fixed edge enabled, **Inspect LUT → edge** and **Inspect edge → LUT** change only the preview order. Presets 11/5 and 11/8 move the LUT seam along the chart's grayscale ramp. Using either preview order leaves the stored records and the hardware observation unchanged. Select **No kernel simulation** to inspect the LUT colors while keeping the fixed edge request in the JSON. [Build 11 comparisons](../binaries/filters-11-lut-edge-order/README.md)
- All fields remain editable. Saturation retains raw bytes `0..255`, while the writer/preview uses `value & 31`. Raw 16/48 therefore match; raw 32 becomes 0. Matrix/kernel controls use canonical masked fields; first 13 color controls edit low bytes while preserving other imported raw bits. Exact image meanings are separate from storage widths.
- Show bits displays raw hex, effective binary, signed interpretation and register slice; hover for storage/source masks and full raw bits. It can be hidden for compact editing. These are individual parameter fields, not RGB565 pixels. Tone input preserves full u16 values; its curve starts at the observed 0..1023 range and expands for larger entries.
- The color section labels words 4..12 as nine color-strength bands ordered dark to bright, based on build 08. They remain raw-only in the pixel preview because exact knots/domain/scaling are unresolved. The separate baseline calculator shows exact histogram-bucket/Q4-gain/wrap math; fixed custom effects ignore those adaptive gains/divisor.
- Save JSON includes raw values, `record_hex`, derived `register_bits`, a separate `adaptive_color` calculation and preview assumptions. Register bits describe the entered records, **not** live hardware when a stage restores its adaptive baseline. Copy config creates a compact `g6-filter-delta-v1` object against `editor-neutral-v1` for chat; both formats and older exports can be loaded. Group names are editor labels, not recovered firmware structs; neither format is flashable. Clipboard failure selects the text for manual Copy.

This is a filter sketchpad, not a firmware emulator. It processes already-rendered RGB input at up to 480 pixels / 15 fps. It does not simulate the sensor, auto exposure/WB, demosaic, ISP noise, precision, or JPEG. Large kernels can reduce frame rate.

| Preview stage | Assumption / limit |
| --- | --- |
| Matrix | Signed Q8 is strongly supported by factory negatives/row sums and hardware. Exact clipping/rounding remains unknown. Offsets default to ignored; additive hypotheses do **not** reproduce blue-shadow noise. |
| Saturation | Low-five-bit values, reverse BT.601 luminance axis, linear interpolation, assumed unity 16. Only broad ordering and saturation behavior are established. |
| Color | Word 0 scales luminance around a pivot, word 2 adds bias around 128; equations unmeasured. Words 1/3 default to raw-only; optional luma-gain/hue models remain speculative. Direction fits build 06, angular scale unknown. Sparse-primary effects are not reproduced. Words 4..12 are not simulated; 13..21 only feed the separate calculator. |
| LUT / tone | Channel LUT values are exact; pipeline order adjustable. Tone domain (RGB or luma) and 1023 output scaling are hypotheses; the CPU copies all 16 bits, with no software 10-bit mask. |
| Kernels | Ordinary signed convolution of A or B, with a divisor, bias and optional transposed axes. The tested A kernel whitened flat RGB-128 in 11/14, while the same taps in B kept it gray in 11/15. White outlines, flat-field whitening, T/U/V and the way the hardware combines the banks remain unresolved. The seams in builds 09 and 11 motivate the LUT-first preview. The matched camera outputs leave the physical order open. |

[FILTERS.md](../FILTERS.md) records confidence; [FILTERS_Plan.md](../FILTERS_Plan.md) holds hardware logs and calibration plans. Unknown effects remain unknown even when the UI offers an illustrative model.

Checks: `node --test tests/filter-emulator/model.test.js tests/filter-emulator/kernels.test.js tests/filter-emulator/files.test.js`; original-instruction checks: `node tests/tools/verify_isp.js`. Kernel tests compare the actual build-09 descriptors, gate requests and template coefficients. Browser checks use private fixtures; they do not edit the user's saved filters.
