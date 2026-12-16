"""Read and replace sprites using the original G6 resource layout and palette."""
import struct

TRANSPARENT = 0xFE


def icon_bank(firmware):
    directory = struct.unpack_from('<I', firmware, 0x18)[0] << 9
    bank_relative, bank_length, palette_relative, palette_length = struct.unpack_from(
        '<4I', firmware, directory + 12 * 8
    )
    bank, palette = directory + bank_relative, directory + palette_relative
    count = 69
    table_length = count * 12
    if (
        struct.unpack_from('<I', firmware, bank + 8)[0] != table_length
        or palette_length != 256 * 4
        or bank + bank_length > palette
        or palette + palette_length > len(firmware)
    ):
        raise ValueError('unexpected icon resource layout')

    slots = []
    for width, height, relative in struct.iter_unpack('<III', firmware[bank:bank + table_length]):
        if not width or not height or not table_length <= relative <= bank_length - width * height:
            raise ValueError('sprite extends outside the original icon bank')
        slots.append((width, height, bank + relative))

    colors = []
    for index, (word,) in enumerate(struct.iter_unpack('<I', firmware[palette:palette + palette_length])):
        colors.append((
            (((word >> 11) & 31) * 255 + 15) // 31,
            (((word >> 5) & 63) * 255 + 31) // 63,
            ((word & 31) * 255 + 15) // 31,
            0 if index == TRANSPARENT else (((word >> 16) & 31) * 255 + 15) // 31,
        ))
    return slots, colors


def read_icon(path, size, colors, original):
    try:
        from PIL import Image
    except ImportError as error:
        raise ValueError('PNG icons require Pillow. Install it with python -m pip install Pillow') from error

    try:
        with path.open('rb') as stream:
            with Image.open(stream, formats=['PNG']) as image:
                if image.get_format_mimetype() == 'image/apng':
                    raise ValueError('expected a static PNG')
                if image.size != size:
                    width, height = image.size
                    raise ValueError(f'PNG dimensions {width}×{height}, expected {size[0]}×{size[1]}')
                image.verify()
            stream.seek(0)
            with Image.open(stream, formats=['PNG']) as image:
                source_indices = image.tobytes() if image.mode == 'P' else original
                rgba = image.convert('RGBA').tobytes()
    except (OSError, SyntaxError, EOFError, struct.error, Image.DecompressionBombError) as error:
        raise ValueError(f'expected a valid PNG ({error})') from error

    # Match the editor's premultiplied RGB distance with extra weight on opacity.
    candidates = [(index, red * alpha, green * alpha, blue * alpha, alpha)
                  for index, (red, green, blue, alpha) in enumerate(colors)
                  if index != TRANSPARENT]
    cache = {}
    pixels = bytearray(len(original))
    mapped = 0
    for position, color in enumerate(struct.iter_unpack('4B', rgba)):
        prior = source_indices[position]
        if color == colors[prior]:
            # Retain exact indices even when identical RGB/alpha entries exist.
            pixels[position] = prior
            continue
        if color not in cache:
            red, green, blue, alpha = color
            if not alpha:
                cache[color] = TRANSPARENT
            else:
                red, green, blue = red * alpha, green * alpha, blue * alpha
                cache[color] = min(candidates, key=lambda item: (
                    (red - item[1]) ** 2 + (green - item[2]) ** 2 + (blue - item[3]) ** 2
                    + 2 * 255 ** 2 * (alpha - item[4]) ** 2
                ))[0]
        index = cache[color]
        pixels[position] = index
        mapped += color != colors[index]
    return pixels, mapped
