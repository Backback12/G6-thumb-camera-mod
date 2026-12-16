# G6-thumb-camera-mod

Create custom sounds/images on your G6 Thumb Camera

The static [firmware editor](firmware-editor/README.md) previews/replaces media and icons, imports project folders/filter JSON, shows flash/RAM usage and exports timestamped firmware. Local preview: `node firmware-editor/serve.js`. Includes the filter editor as a subpage; no packages required.

Processor is HX3302B, flash chip is P25Q80H.

# Usage

Keep replacement assets within their original file sizes after metadata cleanup.

Custom projects use `custom/<unix>_<project_name>/`. Put WAVs in `audio/`, JPEGs in `images/`, icon PNGs in `icons/` and filter JSON in `filters/`. An optional `project.json` lists filter filenames in camera order. Find the factory files in [custom/original](custom/original/).

```powershell
python compile.py "custom/<unix>_<project_name>"
```

The Python compiler writes `hx330x_sdk.bin` at the project root. For PNG icons, install Pillow with `python -m pip install Pillow`. Use the decimal sprite ID as the filename, from `0.png` through `68.png`, and match the dimensions of the original PNG. If validation fails, the compiler reports the error and asks whether to use the factory icon and continue. [Icon dimensions and IDs](tests/analysis/icons.tsv)

The compiler accepts matrix, saturation, color, RGB LUTs, fixed 5×5 kernels and explicit edge bypass. There are five stock channel-table slots, including identity. Extra distinct tables fit after the RIFF end of shortened, directory-backed WAVs. The compiler asks whether to skip media and filters that exceed their allocated capacity. [Compiler and storage details](tests/analysis/MODDING.md#custom-projects)

Experimental builds are under [tests/binaries](tests/binaries/README.md), including the [LUT and convolution order test](tests/binaries/filters-11-lut-edge-order/README.md).


# Custom .wav
* PCM, 16-bit mono
* 22,050 Hz for `00001291.wav`, 16,000 Hz for the other four WAVs
* Maximum playable length is reported per slot by `compile.py` and listed in the [asset inventory](tests/analysis/assets.tsv).

# Custom Boot Images
## Exporting from GIMP
* Progressive: `OFF`
* Export as CMYK: `OFF`
* Use Arithmetic Coding: `OFF`
* Optimize: `ON`
* Subsampling: `4:2:0`
* DCT method: `Integer`
