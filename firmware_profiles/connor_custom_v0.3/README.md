# Connor Custom v0.3

This profile sets `disableFlashLed` to `true` in `settings.json` to suppress the photo/fill light and video recording blink.

| Position | Filter | Palette | Bank B target | Largest absolute tap |
| --- | --- | --- | --- | ---: |
| 08 | [Warm Matte](filters/08_warm-matte.json) | Muted amber and lifted shadows | Gentle vertical edges | 2 |
| 09 | [Copper Diagonal](filters/09_copper-diagonal.json) | Copper midtones and plum shadows | Diagonal edges | 3 |
| 10 | [Slate Blue](filters/10_slate-blue.json) | Cool blue-gray with bright highlights | Horizontal edges | 4 |
| 11 | [Magenta Pulse](filters/11_magenta-pulse.json) | Pink and violet with a sharp color step | Stronger vertical edges | 6 |
| 12 | [Olive Detail](filters/12_olive-detail.json) | Faded olive and soft contrast | Fine edges in multiple directions | 8 |
| 13 | [Lilac Fade](filters/13_lilac-fade.json) | Lilac shadows and warm highlights | Gentle vertical edges | 2 |

## 5×5 spatial banks

The camera loads 25 taps into each spatial bank. These presets zero bank A and keep all active B taps inside the center 3×3 of the record. The signed taps sum to zero, so flat areas cancel in an ordinary convolution. Warm Matte and Lilac Fade share the gentlest bank B settings. Both use their own RGB LUTs.

The intended directions follow the transposed axes suggested by preset 18 in `filters-09-convolution`. That camera observation came from bank A. Bank B’s orientation and the appearance of these presets still need camera confirmation.

Filename prefixes set the camera menu order. The firmware uses its built-in stage order, and the editor’s stage-order setting affects the preview. The 18 preset LUTs fit in 4,608 bytes of available space after the startup audio.
