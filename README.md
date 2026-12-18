# G6-thumb-camera-mod

Create custom sounds/images on your G6 Thumb Camera.
This repo can generate custom firmware to be uploaded to your G6 Thumb Camera.

# WARNING
Use at your own risk. Flashing custom firmware has risks of damaging your camera. I’m not responsible for data loss, or a camera that stops working as a result of using this project.

<!--Processor is HX3302B, flash chip is P25Q80H.-->
## Known Issues
If your custom filter is too hardcore (very noisy), photo files generated may be too large to be previewed on the G6 cam. **They are still saved on the SD card**, you just won't be able to see them on the image preview.


# Compatibility
Make sure your G6 Thumb Camera is the same G6 Thumb Camera.
![alt text](docs/g6-black.png)
Your camera should have:
* Round buttons
* A lens protruding the front face
* `Settings > Version` should show `"HF 9850-260513"`

There is a model sold as "G6 Thumb Camera" that has square buttons and a non-protruding front lens. This firmware mod is not confirmed with that.

# Usage
**NOTE:**
The camera only accepts firmware updates that indicate a newer UNIX timestamp than what it currently has. This program updates the UNIX timestamp to the current datetime every time it generates a binary file.

## Step 1/3: Generate Custom Files

Copy `./firmware_profiles/original` to start a new firmware profile.

The table gives each slot's maximum size. JPGs should(?) match the listed dimensions and use baseline 4:2:0 encoding. WAVs must be mono, 16-bit PCM at the listed sample rate.

| File Name | Description | Max bytes | Info |
| --- | --- | --- | --- |
| `00001552.jpg` | USB connection image | 7,117 | 320 × 179 |
| `00001565.jpg` | Welcome image | 7,453 | 320 × 240 |
| `00001580.jpg` | Goodbye image | 7,497 | 320 × 240 |
| `00001595.jpg` | PC camera image | 7,615 | 320 × 179 |
| `00001609.jpg` | Audio recording image | 4,691 | 240 × 120 |
| `00000989.wav` | Menu click | 1,820 | 16,000 Hz |
| `00001264.wav` | Photo shutter | 13,918 | 16,000 Hz |
| `00001291.wav` | Startup sound | 70,104 | 22,050 Hz |
| `00001428.wav` | Finished writing firmware | 61,442 | 16,000 Hz |
| `00001548.wav` | Menu click | 1,882 | 16,000 Hz |

Keep the stock filenames for replacement WAVs in `audio/` and JPEGs in `images/`. Use `icons/<decimal ID>.png` for same-size icon replacements. Install Pillow with `python -m pip install Pillow` to process PNG icons.

The compiler attempts every JSON file directly in `filters/` in filename order. Use two-digit prefixes like `03_lut-funky-darks.json` to set the camera order. The first distinct RGB curves use the stock LUT slots. Extra curves use room after the audio ends in shortened WAVs. If a preset fails validation or runs out of space, the compiler asks whether to skip it and continue.

Set `"disableFlashLed": true` in the profile's `settings.json` to suppress the photo/fill light, including Down hold, and the video recording indicator blink. The default is `false`, which retains the stock light controls.

## Step 2/3: Generate Custom Firmware File
From the repo root, run:

```sh
python compile.py ./firmware_profiles/<profile>
```
The compiler writes `./firmware_profiles/<profile>/hx330x_sdk.bin` with a new UTC Unix timestamp.

## Step 3/3: Upload Custom Firmware File
Now that you have a `hx330x_sdk.bin` file, connect your camera in file mode and upload this file into the root directory. Now unplug and restart your camera. The next time you start up your camera, it will enter firmware writing mode and you'll see a grey screen with a blue loading bar. It will automatically shut off when complete.
Next time you start your camera, you should have the updated custom firmware.

# Analysis and tools

Open [filter_editor/index.html](filter_editor/index.html) directly in Chrome to tune and export filter presets. The separate [firmware editor](firmware-editor/README.md) can preview and export profiles. Run `node firmware-editor/serve.js` for a local preview of the firmware editor.

# My notes
### My jpg settings while exporting from G.I.M.P.
* Progressive: `OFF`
* Export as CMYK: `OFF`
* Use Arithmetic Coding: `OFF`
* Optimize: `ON`
* Subsampling: `4:2:0`
* DCT method: `Integer`


# Findings Credit
Huge credit to these people for finding that binary file uploads are possible, and for obtaining the original firmware flashed on the flash chip.

G6 firmware dump: Github - CompTlg
https://github.com/CompTlg/G6ThumbCameraFirmware

G6 Uploading technique: Reddit - u/lucygq
https://www.reddit.com/r/toycameras/comments/1quqesl/g6_thumb_camera_firmware_dump/

Same chip and flash reverse engineered, similar firmware update process: Github - andrewspode
https://github.com/andrewspode/hx3302b-x9s-camera
