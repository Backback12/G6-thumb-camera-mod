# G6 firmware findings

All analysis uses `original/backup1.bin`, 1,048,576 bytes with SHA-256 `278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184`. Offsets below are **file offsets**. The image is little-endian OpenRISC; flash is addressed as `0x06000000 + file offset`.

## Firmware analysis audit (2026-11-28)

**The original firmware is partially understood.** The saved Ghidra export covers **32 selected routines**. The broader OpenRISC listing spans file offsets `0x200` through `0x6BFFF` and includes data decoded as instructions. The repository has no complete function inventory or code/data map from which to calculate a whole-firmware completion percentage. [Ghidra export](analysis/ghidra_focus.txt) · [Assembly ranges](tools/disassemble.py) · [Selected instruction listings](analysis/key_routines.txt)

### Completed inventories

| Area | What the existing work accounts for |
| --- | --- |
| Embedded media and artwork | All 5 recovered WAVs and 5 JPEGs have offsets and lengths. All 69 sprites have dimensions, pixel offsets and a shared palette. The icon index records a UI use for 29 sprites and leaves that field blank for 40. [Media inventory](analysis/assets.tsv) · [Icon inventory](analysis/icons.tsv) |
| Menus and settings | All 18 settings definitions are mapped. All 160 English-block text records are indexed, including 13 language-name records that still contain placeholder glyphs. [Settings layout](analysis/MODDING.md#settings-are-data-driven) · [English text index](analysis/ui_text.tsv) |
| Stock filter selection | The cycle table and both wrap points are mapped. Normal plus 26 table entries gives 27 positions and 25 distinct parameter combinations. The selector tables and parameter writers are identified. Builds 01..09 and 11 have owner feedback. [Stock filter map](FILTERS.md) · [Build catalog](binaries/README.md) |

### Partial coverage and open questions

| Area | Established | Still open and where to start |
| --- | --- | --- |
| Boot, update and memory | Boot copies, the SD update worker, allocator and stock filter buffers are identified. | Full startup sequence, remaining header meanings, displayed version formatting, recording-time heap headroom and whether the final `0xFF` region can be reused. [Header survey](analysis/manifest.json) · [Boot stub](analysis/header_stub_00004c_000120.txt) · [RAM evidence](FILTERS_Plan.md#lut-ram-and-expansion-evidence-2026-11-26) |
| Buttons, lights and rotation | Photo/video key dispatch and separate LCD, status LED and photo-light paths are traced. LCD on/off uses a GPIO bit. | LCD pin wiring and PWM capability, physical Up-hold to event `1E`, LED timing and saved photo/video orientation. [LCD pin and PWM](#lcd-pin-and-pwm) · [Button findings](#buttons-and-event-dispatch) |
| UI and app modes | Six mode descriptors, the normal mode cycle, HUD layouts and 18 language blocks are located. | Other languages, remaining sprite uses and panel colors, plus entry/exit behavior of the omitted Play Audio mode. [UI resources](#bitmap-icons-and-ui-text) · [Mode descriptors](analysis/MODDING.md#mode-descriptors-and-cycling) |
| Sensor and image processing | Two factory sensor profiles, ISP register packing and broad filter effects are documented. | Exact color and edge equations, tone domain, stage order, shadow noise and video behavior. Stock ID `2C` still lacks a separate camera observation. [Sensor profiles](analysis/MODDING.md#sensor-profiles-explain-baseline-differences) · [Open ISP questions](FILTERS_Plan.md#remaining-uncertainty-and-priorities) |
| Recording, playback, storage and USB | Photo capture, video start/stop, file read/seek and app descriptors provide entry points. The string index identifies FAT, AVI and USB leads. | End-to-end recording, playback, filesystem and USB behavior lack comparable write-ups. Start with video start/stop at `0x47E14`/`0x47EB0` and the indexed driver labels. [Button handlers](#buttons-and-event-dispatch) · [String index](analysis/strings.tsv) |

### What the Ghidra export missed

**All 32 requested addresses produced a function body.** The export script has a fixed address list. The original Ghidra project was kept under `/tmp`, and the repository has no project-wide function list or cross-reference export. Which additional routines Ghidra discovered in that session remains unknown. [Export script](tools/AnalyzeG6.java) · [Saved output](analysis/ghidra_focus.txt)

| Gap | Evidence and consequence |
| --- | --- |
| Known routines omitted from the export | The input dispatcher (`0x3F900`), mode manager (`0x3FB34`), video start/stop (`0x47E14` / `0x47EB0`) and settings resolver (`0x49854`) already have write-ups. The saved C omits their bodies, leaving out how button events reach app actions and how settings acquire values. [Button findings](#buttons-and-event-dispatch) · [Mode and settings map](analysis/MODDING.md) |
| Pseudocode requiring an instruction check | Seven of the 32 bodies contain warning comments. Examples include overlapping globals in driver dispatch and a restarted register analysis in the filter edge writer. The project also records inaccurate special-purpose register (SPR) expressions. Use the saved instruction excerpts when interpreting GPIO or ISP register writes. [Saved C](analysis/ghidra_focus.txt) · [Instruction excerpts](analysis/key_routines.txt) · [Prior ISP checks](FILTERS_Plan.md#further-instruction-tracing) |
| Limits of the companion surveys | The pointer index scans aligned literal flash addresses, omitting addresses assembled by instructions and pointers into RAM. The string index requires at least five printable ASCII bytes, so it omits glyph-encoded labels. The resource directory at `0x9E000` also lies beyond the broad assembly listing. Each index answers a different coverage question. [Survey script](tools/survey.py) · [Assembly ranges](tools/disassemble.py) · [UI resources](#bitmap-icons-and-ui-text) |

### Plan for whole-image coverage

1. **Account for every file offset.** Partition `0x00000–0xFFFFF` into non-overlapping ranges for confirmed code, tables/resources, padding and unknown bytes. Link each classification to evidence, record RAM aliases against the same file range, and reconcile the total to 1,048,576 bytes. The manifest, 16 KiB entropy survey and resource inventories give this pass a starting point. [Manifest](analysis/manifest.json) · [Entropy survey](analysis/entropy_16k.tsv)
2. **Make function coverage reproducible.** Preserve the Ghidra version, language-module revision and import settings with exports of functions, memory blocks and cross-references. Compare the function list with documented entries and callback tables, including mode, key, timer and interrupt handlers. Track reviewed functions, unresolved indirect calls and outstanding decompiler warnings.
3. **Trace complete camera workflows.** Start with one video from Record through file creation to gallery playback. Extend the same check to still capture, audio, settings persistence, power transitions and USB. For each, record the entry point, driver, observable result and any missing link. Record evidence that optional drivers such as the touch panel or G-sensor are active before counting them as camera features. [App descriptors](analysis/MODDING.md#mode-descriptors-and-cycling) · [Driver labels](analysis/strings.tsv)
4. **Verify behavior the image alone cannot settle.** On stock hardware, record the full filter cycle, Up-hold behavior, saved-file orientation and LED timing. For image-processing claims, distinguish register writes from measured pixel output. Keep custom v0.2 cold-start and recording results with that build. [Stock observations](FILTERS_Plan.md#observed-appearance-and-likely-id) · [v0.2 validation record](FILTERS_Plan.md#v02-transient-heap-build-2026-11-26)

For each subsequent audit, report **classified bytes / image bytes**, **reviewed functions / currently identified functions**, and **observed workflows / listed workflows** separately. Publish the remaining unknown ranges, indirect targets and hardware-only questions alongside those totals. A complete byte inventory can still contain functions whose behavior needs verification.

## Reproduce

- The static [firmware editor](../firmware-editor/README.md) supports media/icon replacement, project folders, filter imports, WAV allocation and heap estimates. Uses existing code/data/WAV slots; exports stop at the original 26-custom-filter cycle limit or when no clean WAV space remains. Boot/update and trailing regions stay unchanged except the timestamp header. Icon replacement retains the shared palette and original dimensions.
- `node --test firmware-editor/core.test.js tests/tools/compile_filters.test.js tests/filter-emulator/model.test.js tests/filter-emulator/files.test.js` verifies the editor, including allocator and ISP instructions, all 26 selections and wrap directions, exhausted or out-of-range heap, media preservation, icon bounds and protected regions.
- `node tests/tools/export_filter_catalog.js` refreshes the embedded filter catalog and firmware editor icon labels after changes to research recipes or icon labels.

- `node tests/tools/patch_g6.js --tests --round 8 --force` repeats build 11 with a newer timestamp. It compares the spatial response as a single LUT boundary moves along a smooth ramp. [Build 11 test guide](binaries/filters-11-lut-edge-order/README.md)
- `python compile.py "firmware_profiles/<profile>"` compiles project media, icon PNGs and filter JSON, including fixed edge and bypass. Extra LUT tables fit only after the declared audio end of shortened WAVs with original directory extents. [Project format and storage](analysis/MODDING.md#custom-projects)
- `node tests/filter-emulator/server.js` opens the dependency-free [filter editor](filter-emulator/README.md) at `http://127.0.0.1:8787`: six previews, bordered parameter sections, folder browsing/Save/Save As, comparisons, bit fields, curves and JSON copy/download. Unknown meanings are italicized; ISP equations remain approximate.
- `node tests/tools/verify_isp.js` executes focused original OpenRISC instructions to check color adaptation/packing, factory matrices, edge controls and shared ISP setup registers, EV and unmasked tone copying.
- `node --test tests/tools/flash_led.test.js` checks the compiler's `settings.json` handling and executes the stock and patched LED paths with the instruction runner.

- `python3 tests/tools/survey.py` produces the header, string, entropy, pointer, media and filter tables in `analysis/` (requires Pillow).
- `powershell -NoProfile -ExecutionPolicy Bypass -File tests/tools/extract_ui.ps1` produces `analysis/icons.png`, `icons.tsv` and `ui_text.tsv` from the original (Windows/System.Drawing; no firmware writes).
- `python3 tests/tools/disassemble.py` produces the compressed candidate assembly and `key_routines.txt` (requires `or1k-elf-objdump`). Data in the broad assembly listing also decodes as instructions.
- `tools/AnalyzeG6.java` produces `analysis/ghidra_focus.txt`. Import the copied image in Ghidra at `0x06000000` with the [OpenRISC LE language](https://github.com/aleph-void/ghidra-or1k-le-hack), then run the script. It maps the boot copy at file `0x200` to RAM `0x0` and the update copy at file `0x2E00` to RAM `0x02000000`. Ghidra's SPR decompile is imperfect; check `key_routines.txt` for the actual register operations.

The Ghidra project, Java 25, downloaded tools and scratch scripts were kept under `/tmp`, not this repository. These temporary files may disappear after a reboot.

## Confirmed from this image

| Feature | Evidence |
| --- | --- |
| Update gate | `hx330x_sdk.bin` is at `0x7E484`. The worker at `0x47A0` checks `BLDR` and reads header words `0x10` and `0x14` from installed flash and the SD file. Matching **both** words rejects the candidate; a difference in either passes this visible check. No greater-than comparison appears in this worker. Other update stages were not ruled out. |
| Header and displayed version | `0x14` is a 32-bit little-endian word, `0x6A057529`, equivalent to 2026-05-14 07:09:29 UTC as a Unix timestamp. The existing patch script changes only its low byte. `HF\0` is at `0x7CBC4`, followed by `9850-260513\0` at `0x7CBC7`; the displayed formatting is not decoded. |
| Media | Five valid WAVs and five valid JPEGs; offsets and sizes are in `analysis/assets.tsv`. The final 60,928 bytes (`0xF1200–0xFFFFF`) are `0xFF`, but are not proven safe for added content. |

The visible update gate checks **difference, not chronological order**. A current UTC Unix timestamp fits in the word; for example, 2026-11-15 00:00 UTC is `0x6AF8F600`. The latest representable timestamp is 2038-01-19 03:14:07 UTC if interpreted as signed, or 2106-02-07 06:28:15 UTC if unsigned. Firmware interpretation beyond the equality check, including any boot-ROM rule, is unverified. The field has 2³² values, so it is not infinite.

## LED and GPIO trace

The driver table at `0x8324–0x83B3` contains separate `lcd`, `led` and `ir` entries. Their handlers call a RAM routine at **`0x02002CAC`** (file `0x5AAC`) that reads an SPR, sets or clears a mask, and writes the SPR back. The register is `0x8000 + 4 × port index`. This is the pin-control path, not a file being switched on and off.

| Path | Static pin values | Calls and behavior | Physical identity |
| --- | --- | --- | --- |
| `lcd`, handler `0x0156D4` | Port 0, mask `0x0200` → SPR `0x8000`, bit 9 | Startup and shutdown request 1 and 0 at `0x0396D4` and `0x03935C`. The power tap reaches the same binary property `0x10000500` through `0x04083C`. [LCD pin and PWM](#lcd-pin-and-pwm) | **LCD screen toggle confirmed** for the key's short event. Backlight-enable wiring is inferred. |
| `led`, handler `0x0157C0` | Port 4, mask `0x0800` → SPR `0x8010`, bit 11 | Init calls with 1 at `0x0397CC`; shutdown calls with 0 at `0x039390`. Video event callback `0x048294` and another callback `0x045F04` each send a saved bit, then XOR it with 1. | Strong **blue status LED** match from behavior; physical color and callback interval remain unmeasured. |
| `ir`, handler `0x014DD0` | Port 3, mask `0x0001` → SPR `0x800C`, bit 0 | Video button handler `0x0488A0` toggles this driver on the third held-repeat event. Photo handler `0x046EB8` changes its mode. Capture code at `0x047090–0x0470C0` calls `1 → 0 → 1 → 0`, with 50 timer ticks between changes. | Strong **white photo light** match; physical color and tick duration remain unmeasured. |

The `lcd`, `led` and `ir` paths are distinct. In the decompiled photo/video callbacks, only `led` has the repeated XOR toggle and only `ir` has the capture pulses and held-button toggle. Direct writes elsewhere are not fully audited. The wall-clock hold duration and blink callback schedule remain unmeasured.

### LCD pin and PWM

The stock LCD toggle is a **binary GPIO operation**. The `lcd` entry at file `0x8384` registers init `0x15654` and control `0x156D4`. They read the port byte and mask from RAM `0x1142` and `0x1144`. The boot copy takes those values from file `0x1342` and `0x1344`, where the defaults are `0` and `0x0200` (port 0, bit 9). The power-button input is separately configured as port 0, mask `0x4000`.

For `0x10000500`, the driver caches the supplied value at RAM `0x02007B08`. It selects pin mode `1` for a nonzero request and mode `2` for zero, then passes a literal 1 or 0 to the GPIO writer. The pin configuration routine at RAM `0x02000658` (file `0x3458`) calls the masked writers at file `0x5914` and `0x5C9C`. The latch writer at RAM `0x02002CAC` (file `0x5AAC`) does a read-modify-write at `0x5B0C..0x5B24`.

| Request | Pin mode | `8080[9]` | `80C0[9]` | `81C0[9]` | `8200[9]` | `8000[9]` latch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Off (`0`) | 2 | 0 | 0 | 0 | 1 | 0 |
| On (nonzero) | 1 | 0 | 0 | 1 | 0 | 1 |

The pin-configuration bits' electrical meanings remain unverified. These routines write pin masks once per request. The tap path has no timer setup, PWM period or duty write, or SPI panel command. The adjacent property `0x10000501` takes a separate panel path at `0x20788`.

Read-only instruction checks matched this table for `0`, `1`, `2`, `3`, `25`, `128`, `255` and `256`. With the clock and driver dispatch stubbed, an initial tap in a normal mode sent `0` when the LCD cache was on and `1` when it was off. Held-repeat and release sent neither request. App state `1` and the force-on case at RAM `0x02012423 == 5` also suppressed the off request. [Saved decompilation](analysis/ghidra_focus.txt) · [OpenRISC listing](analysis/openrisc_000200_06c000.txt.gz) · [Instruction runner](tools/verify_isp.js)

**PWM feasibility:** The physical connection from this pad to the panel or backlight circuit remains unverified. The dump includes an `SPI_JD9850` panel profile at `0x8A47C`. A separately documented JD9850 module has independent LED backlight terminals, and the related HX3302B X9S hardware guide supplies no PWM mux assignment for this G6 pad. The first hardware check is to trace the G6 pad to the display circuit and scope both the pad and backlight control during steady on, steady off and a tap. [JD9850 module specification](https://pdf.lessonsd.com/download.php?id=31#page=7) · [HX3302B X9S hardware guide](https://github.com/andrewspode/hx3302b-x9s-camera/blob/main/docs/hardware-and-firmware-guide.md)

## Buttons and event dispatch

The `key` driver is registered at `0x836C`: init `0x14EB4`, control `0x15100`. Property `0x400` returns a packed event: low 16 bits = key ID, high 16 bits = `0` initial, `1` held repeat, `2` release. Polling at `0x412C8` queues it; dispatcher `0x3F900` splits it and calls the mode handler plus the global handler. Callback argument 2 is the argument count (`1`), not the hold state. Global entries are at `0x7D72C`, photo entries at `0xA1F4`, video entries at `0xA29C`, and settings entries at `0x9A00`.

| Physical action / key ID | Handler and use |
| --- | --- |
| Power tap `19` | Global `0x40068`, table entry `0x7D75C`. Initial event toggles cached LCD state at RAM `0x0201241D` through `0x408B0 -> 0x4083C -> lcd property 0x10000500`. |
| Power hold `1A` | Global `0x3FE0C` requests app state 1 through `0x3FC18`, separately from the LCD tap path. |
| Down `16` | Photo `0x46EB8`, video `0x488A0`. Release before three repeats calls `0x398E4(1)` to advance filters; the third repeat toggles the white light, suppressing filter advance on release. Settings `0x3C714` instead navigates the list on initial/repeat events. |
| Up `15`; rotation event `1E` | Photo `0x46980` and video `0x48390` decrement filters on initial `15`; settings `0x3C758` navigates the other way. Global `1E -> 0x4031C` toggles rotation. The physical Up-hold association fits the owner's observation; its low-level key mapping is not yet recovered. |
| Photo/select `14` | Photo `0x46F98` captures on initial event. Video `0x486D4` calls start `0x47E14` or stop `0x47EB0`. Settings `0x3C79C` selects the current option. |
| Menu tap `18`; hold `17` | Photo `0x46948` and video `0x48720` call mode cycler `0x3FC80` on tap (video guards recording). Hold event `17` reaches photo `0x46BCC` / video `0x48764`, opening settings through `0x494EC`. Owner confirms Menu hold opens settings. |

Photo and Video app callbacks reach the same filter cycle and sensor property. The Photo lifecycle callbacks at `0x46128/0x46184` and Video callbacks at `0x47A24/0x47F60` call the Normal reset path. Re-select a filter after switching apps when making a photo/video comparison. [Build 11 capture protocol](binaries/filters-11-lut-edge-order/README.md)

**Input origin:** boot defaults at file `0x1384` configure ADC channel 3 on port 0/mask `8000`, three resistor records at `0x139C/13A8/13B4` (`0/10000/51000`, tolerance 40), and a separate active-high power input on port 0/mask `4000`. The records map short/long codes `14/14`, `16/16`, `18/17`; power generates `19/1A`. These defaults do **not** explain all five physical buttons or the Up-to-`1E` conversion. Runtime configuration/another event source still needs tracing; no Up GPIO assignment is claimed. Driver debounce and repeat counters are visible at `0x15240..0x153B4`; do not equate three repeats with three separate clicks.

**White light:** Down hold changes setting `0x13` between `0x81000014` (off) and `0x81000015` (on), then photo `0x46C20 -> 0x40CD8 -> ir property 0x10000300`. Video additionally reads driver property `0x300`. This identifies the owner's white light as `ir`; `led` remains the separate status light. Other setting values exist, so this is not a complete flash-mode enum.

### Flash LED profile setting

The two visible blink patterns use separate drivers. In the photo capture handler, `0x47088` gates the four `ir` requests on setting `0x22`. When that branch runs, it sends `1 → 0 → 1 → 0` with 50 ticks between requests, before the still capture call at `0x47138`. Photo Down hold (`0x46EB8`) and Video Down hold (`0x488A0`) also reach the `ir` property. Video recording uses the `led` property instead. Video event `8` maps to `0x48294` at `0xA31C`, and its recording-status guard at `0x48330` uses the same `0x2C458` check as the record start/stop handlers. The callback sends alternate states at `0x48364`. The wall-clock blink rate is unmeasured.

| Setting enabled | Exact file edit | Effect |
| --- | --- | --- |
| Photo/fill light | `0x14E30: 00 00 C4 A9 -> 00 00 C0 A9` | The shared `ir` setter selects its stock off branch for every write. Its getter still reports the GPIO driver's cached state. |
| Video recording blink | `0x48350: 01 00 A3 A4 -> 00 00 A3 A4` | Both recording phases send off to the status LED. The first recording callback sets it off. Record stop still restores the steady status light. |

The compiler checks both original instructions before applying either edit. The Down-hold handlers still run their menu/setting logic, so the flash icon can change even with the light held off. The audio recording callback at `0x45F04` and general status LED actions keep their original behavior. [Saved decompilation](analysis/ghidra_focus.txt) · [OpenRISC listing](analysis/openrisc_000200_06c000.txt.gz)

**Rotation:** `0x4031C` toggles RAM byte `0x0201242A` and calls `0x40218`. That routine blanks the LCD, calls `0x3A3BC` with both orientation flags equal, chooses a sensor path using the `H63P` / `H63S_DVP_L` identifier, waits 100 ticks, then restores the LCD. Display calls `0x201EC/0x202C8` change scan/orientation state; sensor calls include `0x5A2B8` and `0x16AF4/16B4C`. This fits the owner's observation that live view, icons, audio UI and settings all rotate. Saved JPEG/video orientation is untested. The event handler excludes app-state IDs `3/5/6/8`; it is not an unconditional global rotation API.

### Candidate button changes for hardware testing

These edits are **not applied**. Check the full original instruction bytes before patching; addresses and bytes are from this copied image. Test separately from filter batches.

| Goal | Exact file edit | Expected result / check |
| --- | --- | --- |
| Power tap wakes/keeps LCD on | `0x400B8: 02 00 60 9C -> 03 00 60 9C` | Changes the "LCD currently on" request from 2 (off) to 3 (on). The already-off case also requests 3. Retains the callback's activity bookkeeping and separate power-hold handler. Verify wake after the LCD timeout, long-power shutdown and mode changes. |
| Disable the rotation event | `0x4032C: 17 00 00 0C -> 17 00 00 00` | Replaces conditional `l.bnf` with unconditional `l.j` to the existing epilogue `0x40388`, skipping the rotation body. Verify Up tap, Menu hold and orientation across modes. Confirm this event is the actual Up-hold source on the camera first. |

The wake-only change is a one-byte immediate edit in the event handler. It preserves the automatic LCD timeout, where setting `9` is resolved by `0x49854` and checked at `0x40920` against the last-activity tick at RAM `0x02010430`. Setting `8` is the separate idle-power path. Dimming would need a separate PWM implementation after the [LCD pin and circuit](#lcd-pin-and-pwm) are verified. The existing LCD property gives two output states.

To replace rotation with a specific filter later, change the `0x4036C..0x40384` action block while preserving callback guards/return handling. Keep cycle index RAM `0x02012508` consistent: for table slot `s` (`0..25`), set it to `s-1`, then call `0x398E4(1)`; normal uses `0x398E4(0)`. Calling `0x59478(id)` alone bypasses that index. Choose the desired ID and applicable modes before building this patch.

## Filters, menu text and icons

Filter cycling at **`0x0398E4`** includes Normal `00` plus 26 entries at `0x7C504`: 27 selectable positions, with two duplicate parameter combinations (`01/26`, `20/24`). Build 08 identifies words 4..12 as nine color-strength bands ordered dark to bright; words 13..20 are shared Q4 adaptive gains and word 21 the histogram-mean divisor. Build 07 confirms raw saturation 16/48 look alike and 32 gives grayscale, and supports useful LUT palettes. Exact color equations/band knots, blue noise and ASIC edge response remain unresolved. **[FILTERS.md](FILTERS.md)** is the concise byte/effect/confidence reference; **[FILTERS_Plan.md](FILTERS_Plan.md)** holds evidence, feedback and plans. The printable run at `0x7C511` is part of the ID table, not ASCII icon art.

Build-09 live view and saved photos confirm LUT + edge and grayscale + edge combinations, distinct A/B bank roles and T noise/weak-line suppression. Center/box/zero-bank results contradict a plain summed-RGB convolution model; physical order, scale and U/V meanings remain unresolved. [Feedback](FILTERS_Plan.md#hardware-feedback-build-09) includes bookmarks 09/9 and 09/14 and the larger noisy JPEGs (about 100 KB → 1.5 MB at 3M; owner now selected 1M). The filter editor now has signed/raw 5×5 bank grids, gate requests, tested presets and separate approximate bank inspection. Fixed-edge/bypass binary compilation remains rejected; this update changes no firmware binary.

Original driver instruction tests confirm all five stages can be configured together. Selector 0 restores Normal, NULL kernel pointers restore Normal templates, and API `4ED54(22,0)` clears `B004[11]`. [Build 09](binaries/filters-09-convolution/README.md) uses only existing code/data slots; no new RAM bank, media edits or trailing storage.

Menu/UI text includes `Play Audio` (`0x7D7E0`), `Play Video` (`0x7D924`), `Power Off` (`0x7E048`), `Record Audio` (`0x7E052`), `Record Photo` (`0x7E0E0`), `Record Video` (`0x7E2C8`) and `SD Update` (`0x7E493`). Photo options `10M`, `12M`, `20M` start at `0x7E11A`; video options `720P`, `1080P`, `2K` start at `0x7E2D5`. Several labels are referenced by app descriptors around `0x9EDC–0xA278`. They are NUL-terminated; longer replacements need layout and pointer analysis. The bitmap and localized-text resources are decoded below; they use different ID namespaces.

## Bitmap icons and UI text

**69 bitmap icons recovered:** [contact sheet](analysis/icons.png), [full icon/offset table](analysis/icons.tsv). Sheet labels are the hexadecimal suffix of resource ID `0x800000xx`. Descriptions identify the visible artwork; the TSV separately records confirmed UI uses. Some sprites belong to features not exposed by this camera's menus.

The resource directory is at `0x9E000`, obtained from header word `0x18 << 9`. Entry 12 points to the **icon bank at `0xE6A9F`, length `0xA0C4`**; entry 13 points to the **256-entry palette at `0xF0B63`, length `0x400`**. The bank starts with 69 twelve-byte records: little-endian `u32 width, u32 height, u32 pixel_offset_relative_to_bank`. Pixels are uncompressed, row-major **8-bit palette indices**, exactly `width * height` bytes per icon. These are not embedded BMP/PNG files. All payloads fit contiguously inside the bank.

Loader `0x396B8..0x396C4` selects resource 12 and 69 cached IDs; `0x2FF4C/0x30000` resolve dimensions/pixels. Widget constructor `0x33350`, image setter `0x36568` and renderer `0x3220C` connect these IDs to the UI. Cache records at `0x87E8 + 16*id` all specify palette index `FE` as the transparency key. The preview interprets palette words as RGB565 in bits `0..15` plus opacity in `16..20`; exact panel color/opacity matching is unmeasured.

| Artwork / use | Resource ID suffix | Pixel file offset | Size |
| --- | --- | --- | --- |
| Flash auto | `25` | `0xEB9B3` | 20x16 |
| Flash off | `26` | `0xEBAF3` | 16x16 |
| Flash on | `27` | `0xEBBF3` | 16x16 |
| Battery: red empty, white empty, low fill, higher fill, full | `1E,1F,20,21,22` | `0xEB173,EB273,EB373,EB473,EB573` | 16x16 each |
| Battery with lightning / external power | `23` | `0xEB673` | 16x16 |
| Photo HUD: landscape symbol | `36` | `0xEDE03` | 16x16 |
| Video HUD: red video camera | `3A` | `0xEF243` | 16x16 |
| Audio artwork: microphone, muted microphone, small microphone | `00,2A,2B` | `0xE6DDB,EBEF3,EBFF3` | 24x24; 16x16; 16x16 |

Photo light handler `0x46C20` explicitly selects `26` for off, `27` for on and `25` for other/auto mode. Battery table `0x7E2E4` maps cached levels `0..3` to `1E..21`; code `0x48104` selects `22` for an out-of-range level and `23` when the external-power flag is set. The artwork alone must not be used to assume voltage thresholds. Photo/video layout references are at `0x7E1C4/0x7E330`. The audio sprites exist, but use of `2A/2B` by the active audio-mode screen was not established; `00` is confirmed in Audio/Beep sound settings.

**Settings:** 18 definitions at `0x9420..0x9574` associate setting IDs, bitmap IDs and text labels. The recovered associations are:

| Setting | Icon suffix | Setting | Icon suffix |
| --- | --- | --- | --- |
| Resolution | `14` | Image quality | `0A` |
| Cyclic Record | `0E` | Sequence | `3D` |
| Timed Capture | `17` | White Balance | `0C` |
| EV | `05` | Audio / Beep sound | `00` |
| Date Tag | `18` | Time Setting | `02` |
| Auto Power-Off | `12` | Language Setting | `0B` |
| Flicker | `09` | Screen savers | `16` |
| Format | `07` | Reset System | `13` |
| Version | `1B` | Rotation artwork present, no entry in this list | `15` |

**Text and ASCII:** `0x800000xx` selects a bitmap; **`0x810000xx` selects localized text**, not the same icon. Resource 11 at `0xD4DF3` has an `FON` header and 18 language blocks. English starts at `0xD4FF3` and contains 160 string records; [ui_text.tsv](analysis/ui_text.tsv) lists their IDs, dimensions, record offsets and decoded text. Examples: `81000014=Off`, `15=On`, `37=Screen rotation`, `40=Fill light`, `41=Flash`, `88=White Balance`, `98=EV`. Several language-name glyphs remain explicit `<glyph:...>` placeholders.

These labels are **glyph-index sequences**, not searchable ASCII strings. Resource 10 at `0xCA653` supplies 842 shared 1-bit glyphs; its records contain `u16 width, u16 height, u32 relative_pixel_offset`, starting after an 8-byte header. Rows use `ceil(width/8)` bytes, most-significant bit first. English decoding was checked by rendering original glyphs for English, Off, On, Resolution, White Balance and EV. Separate built-in ASCII fonts have pointer tables at `0x6BC2C` (6x16), `0x6C4FC` (9x16) and `0x6D3AC` (16x32), traced through `0x2F57C`. No standalone ASCII-art icon set was found; symbols such as HD, Hz and TF are already drawn into bitmap sprites.

The original project contains 69 indexed PNGs, named by decimal sprite ID. Use `compile.py` with Pillow to replace sprites at their original dimensions. The compiler writes the pixel index span and uses the existing shared palette. Changing a shared sprite changes every widget using it. [Original sprites](../firmware_profiles/original/icons/) · [Compiler workflow](analysis/MODDING.md#custom-projects)

## Further mod structures and test exports

[analysis/MODDING.md](analysis/MODDING.md) maps the main modification points. New traces establish a mode cycle `Video(2) -> Audio(3) -> Gallery(6) -> Photo(4)` with an omitted Play Audio app (`5`), a normal-startup mode request at `0x3A4B4`, and data-driven settings/options. Numeric resource lookup `0x49854` supplies timer/idle values, while burst modes have separate capture branches. The self-timer display explicitly handles only 0..10, despite an existing 30S label/value.

The EV setting resolves to a digital adjustment of the 88-byte record's word 2 on one sensor path; baseline sensor records also confirm that Normal varies by sensor profile. The eight-position test cycle is confirmed as startup 0 plus seven effects; the extra 8 in the owner's first curve log was a numbering error.

Eight filter binaries, timestamps and positions are in [binaries/README.md](binaries/README.md), all with owner feedback. **07/8** is the preferred warm cartoon palette, replacing 07/7; **07/5** adds cool blue posterized shadows. Build 08 establishes a second brightness-band saturation stage, separate from the 17-byte curve. Its shadow controls can expose blue noise without changing spatial parameters. [Logs/bookmarks](FILTERS_Plan.md#bookmarked-looks) retain exact recipes. LUTs are useful and deprioritized for further calibration. Binary contents/timestamps are unchanged by this update; button/settings mods remain documented only.

The archived v0.2 binary loads all 18 channel LUTs into a checked temporary heap allocation, uploads the selected three into the ISP, and frees the block. The current profile uses the same source recipes and media with the main branch compiler. It fits four curves in stock slots, spills 14 into the shortened startup WAV, and needs 768 bytes of temporary heap for the selected RGB triplet. Verify with `node --test tests/tools/compile_filters.test.js`. [Archived release and patch map](binaries/connor_custom_v0.2_legacy/README.md) · [Current profile](../firmware_profiles/connor_custom_v0.2/)
