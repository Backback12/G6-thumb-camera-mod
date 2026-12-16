"""Encode editor filters into existing G6 code, records and LUT storage."""
import json
import struct

ROM = 0x06000000
LUT_SOURCES = (0x8E320, 0x8E520, 0x8E420, 0x8E220, 0x8E120)
IDENTITY_SLOT = 2
DESCRIPTORS = 0x8DF20  # Source for special tone ID 1F, excluded from custom cycles.
RECORDS = (0x8164C, 0x81774)
LUT_CODE = (0x5962C, 0x5973C)
EDGE_CODE = (0x59A1C, 0x59A94)
STAGES = {'matrix': 0x81404, 'saturation': 0x814B4, 'color': 0x81564}
FILTER_IDS = (*range(0x20, 0x2D), *range(0x19, 0x1F), *range(1, 8))
IDENTITY = list(range(256))
DEFAULTS = {
    'enabled': dict.fromkeys((*STAGES, 'lut', 'tone', 'edge'), False),
    'matrix': [256, 0, 0, 0, 256, 0, 0, 0, 256],
    'offsets': [0] * 3,
    'saturation': [16] * 17,
    'color': [128] * 4 + [64] * 9 + [10, 10, 16, 16, 16, 16, 16, 16, 6],
    'lut': [IDENTITY] * 3,
    'tone': [value * 4 for value in IDENTITY],
    'kernels': [[0] * 25] * 2,
    'edgeControl': [0, 4, 15],
    'edgeBypass': False,
}


def read_filter(path):
    data = json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(data, dict):
        raise ValueError('expected a filter JSON object')
    name = data.get('name')
    if not isinstance(name, str) or len(name) > 200:
        raise ValueError('invalid preset name')
    if data.get('schema') == 'g6-filter-delta-v1':
        changes = data.get('changes')
        if data.get('base') != 'editor-neutral-v1' or not isinstance(changes, dict):
            raise ValueError('invalid compact filter')
        if changes.keys() - (DEFAULTS.keys() | {'preview'}):
            raise ValueError('unknown compact filter group')
        enabled = changes.get('enabled', {})
        if not isinstance(enabled, dict) or enabled.keys() - DEFAULTS['enabled'].keys():
            raise ValueError('invalid compact stage flags')
        data = {**DEFAULTS, **changes, 'enabled': {**DEFAULTS['enabled'], **enabled}}
    elif data.get('schema') != 'g6-filter-v1':
        raise ValueError('expected a g6-filter-v1 or g6-filter-delta-v1 JSON file')

    enabled = data.get('enabled')
    if not isinstance(enabled, dict) or any(type(enabled.get(key)) is not bool for key in DEFAULTS['enabled']):
        raise ValueError('expected Boolean flags for all stages')
    bypass = data.get('edgeBypass', False)
    if type(bypass) is not bool or (bypass and enabled['edge']):
        raise ValueError('edge bypass must be Boolean and cannot coexist with fixed edge')
    if enabled['tone']:
        raise ValueError('custom tone is unsupported; the original 1F tone source holds the custom descriptors')

    def integers(values, count, maximum, label):
        if not isinstance(values, list) or len(values) != count or any(
            type(value) not in (int, float) or not 0 <= value <= maximum or int(value) != value
            for value in values
        ):
            raise ValueError(f'{label}: expected {count} integers in 0..{maximum}')
        return [int(value) for value in values]

    matrix = integers(data.get('matrix'), 9, 1023, 'matrix')
    offsets = integers(data.get('offsets'), 3, 127, 'offsets')
    saturation = integers(data.get('saturation'), 17, 255, 'saturation')
    color = integers(data.get('color'), 22, 0xFFFFFFFF, 'color')
    integers(data.get('tone'), 256, 65535, 'tone')
    lut, kernels = data.get('lut'), data.get('kernels')
    if not isinstance(lut, list) or len(lut) != 3 or not isinstance(kernels, list) or len(kernels) != 2:
        raise ValueError('expected three LUTs and two kernels')
    lut = [bytes(integers(table, 256, 255, 'LUT')) for table in lut]
    kernels = [bytes(integers(bank, 25, 63, 'kernel')) for bank in kernels]
    control = integers(data.get('edgeControl'), 3, 63, 'edge control')
    if control[1] > 7 or control[2] > 15:
        raise ValueError('edge control exceeds field widths')
    return {
        'records': {key: value for key, value in {
            'matrix': struct.pack('<12H', *matrix, *offsets),
            'saturation': bytes(saturation),
            'color': struct.pack('<22I', *color),
        }.items() if enabled[key]},
        'lut': lut if enabled['lut'] else None,
        'edge': (control, kernels, int(not bypass)) if enabled['edge'] or bypass else None,
    }


class Instructions:
    """The subset of the firmware's no-delay OpenRISC encoding used by the selectors."""

    def __init__(self, bounds):
        self.start, self.end = bounds
        self.words = []
        self.labels = {}
        self.branches = {}

    def immediate(self, opcode, dest, source, value):
        self.words.append(opcode << 26 | dest << 21 | source << 16 | value & 0xFFFF)

    def address(self, register, value):
        self.immediate(6, register, 0, value >> 16)
        if value & 0xFFFF:
            self.immediate(0x2A, register, register, value)

    def alu(self, dest, left, right, operation):
        self.words.append(0x38 << 26 | dest << 21 | left << 16 | right << 11 | operation)

    def compare(self, condition, left, right):
        self.words.append(0x39 << 26 | condition << 21 | left << 16 | right << 11)

    def store(self, base, source, offset):
        self.words.append(0x35 << 26 | (offset & 0xF800) << 10 | base << 16 | source << 11 | offset & 0x7FF)

    def jump(self, opcode, target):
        self.branches[len(self.words)] = (opcode, target)
        self.words.append(0)

    def label(self, name):
        self.labels[name] = self.start + len(self.words) * 4

    def encode(self):
        words = self.words[:]
        for index, (opcode, target) in self.branches.items():
            address = self.labels[target] if isinstance(target, str) else target
            delta = (address - self.start - index * 4) // 4
            words[index] = opcode << 26 | delta & 0x3FFFFFF
        capacity = (self.end - self.start) // 4
        if len(words) > capacity:
            raise ValueError(f'selector exceeds its original code slot ({len(words) * 4}/{capacity * 4} bytes)')
        words.extend([0x15000000] * (capacity - len(words)))
        return struct.pack(f'<{capacity}I', *words)


def lut_dispatch(count, spill):
    code = Instructions(LUT_CODE)
    imm, jump, load, alu, sw = code.immediate, code.jump, code.address, code.alu, code.store
    load(7, 0x0201089C)
    imm(0x27, 3, 2, -1)
    imm(0x2F, 2, 3, count - 1)
    jump(4, LUT_CODE[1])
    imm(0x2E, 3, 3, 4)
    load(8, ROM + DESCRIPTORS)
    alu(8, 8, 3, 0)
    imm(0x21, 3, 8, 4)
    imm(0x2F, 0, 3, 0)
    jump(4, LUT_CODE[1])
    if spill:
        imm(0x21, 4, 8, 8)
        imm(0x2F, 1, 4, 0)
        jump(4, 'spill')
    for register, offset in [(3, 4), (6, 5), (4, 6)]:
        imm(0x23, register, 8, offset)
    jump(0, 0x59B28)  # Original fixed LUT path, R/G/B slot indices in r3/r6/r4.
    if not spill:
        return code.encode()

    # r2 holds the edge selector. Save it before borrowing that callee-saved register.
    # r28 is available from the parent frame and survives the flash service calls.
    code.label('spill')
    imm(0x27, 1, 1, -16)
    sw(1, 2, 4)
    imm(0x27, 28, 8, 4)
    imm(0x27, 3, 0, 768)
    jump(1, 0x26760)
    imm(0x2F, 0, 11, 0)
    jump(4, 'fail')
    load(4, 0x02000000)
    alu(5, 11, 4, 2)
    load(4, 0x00200000 - 768)
    code.compare(2, 5, 4)
    jump(4, 'release')
    imm(0x2A, 2, 11, 0)
    code.label('read')
    imm(0x21, 3, 28, 0)
    imm(0x2A, 4, 2, 0)
    imm(0x27, 5, 0, 256)
    jump(1, 0xFC000C08)
    imm(0x27, 2, 2, 256)
    imm(0x27, 28, 28, 4)
    imm(0x29, 4, 28, 15)
    imm(0x2F, 1, 4, 0)
    jump(4, 'read')
    imm(0x27, 3, 2, -768)
    imm(0x27, 4, 3, 256)
    imm(0x27, 5, 3, 512)
    jump(1, 0x4DDC8)
    imm(0x27, 3, 2, -768)
    jump(1, 0x2695C)
    imm(0x21, 2, 1, 4)
    imm(0x27, 1, 1, 16)
    load(7, 0x0201089C)
    imm(0x21, 7, 7, 0)
    imm(0x21, 6, 7, 0x144)
    load(8, 0xFFFCFFFF)
    alu(6, 6, 8, 3)
    load(8, 0x10000)
    alu(6, 6, 8, 4)
    sw(7, 6, 0x144)
    jump(0, 0x59778)
    code.label('release')
    imm(0x2A, 3, 11, 0)
    jump(1, 0x2695C)
    code.label('fail')
    imm(0x21, 2, 1, 4)
    imm(0x27, 1, 1, 16)
    load(7, 0x0201089C)
    jump(0, LUT_CODE[1])
    return code.encode()


def edge_dispatch(count):
    code = Instructions(EDGE_CODE)
    imm, jump, load, alu = code.immediate, code.jump, code.address, code.alu
    imm(0x2F, 2, 2, count)
    jump(4, EDGE_CODE[1])
    imm(0x27, 2, 2, -1)
    imm(0x2E, 2, 2, 4)
    load(8, ROM + DESCRIPTORS)
    alu(2, 2, 8, 0)
    imm(0x21, 2, 2, 0)
    imm(0x2F, 0, 2, 0)
    jump(4, EDGE_CODE[1])
    for register, offset in [(3, 0), (4, 1), (5, 2), (6, 4), (7, 8)]:
        imm(0x23 if offset < 4 else 0x21, register, 2, offset)
    jump(1, 0x4E6AC)
    imm(0x21, 3, 18, 0)
    load(6, 0xFF3FFFFF)
    imm(0x21, 5, 3, 0x144)
    alu(5, 5, 6, 3)
    imm(0x23, 4, 2, 3)
    imm(0x2E, 6, 4, 22)
    alu(5, 5, 6, 4)
    code.store(3, 5, 0x144)
    imm(0x27, 3, 0, 22)
    jump(0, 0x59AF8)
    return code.encode()


def compile_filters(source, filters, wav_gaps):
    """Plan a complete cycle without changing the source or previously accepted inputs."""
    count = len(filters)
    if not 1 <= count <= len(FILTER_IDS):
        raise ValueError('expected 1..26 custom filters')
    image = bytearray(source)
    patches = []

    def patch(offset, data, bounds):
        end = offset + len(data)
        if not bounds[0] <= offset < end <= bounds[1] or any(
            offset < previous_end and previous_start < end for previous_start, previous_end in patches
        ):
            raise ValueError(f'filter patch at 0x{offset:X} exceeds or overlaps its original slot')
        image[offset:end] = data
        patches.append((offset, end))

    cursor = RECORDS[0]
    records = {bytes(value & 63 for value in source[offset:offset + 25]): ROM + offset
               for offset in (0x81614, 0x81630)}

    def record(data):
        nonlocal cursor
        if data not in records:
            cursor = (cursor + 3) & ~3
            patch(cursor, data, RECORDS)
            records[data] = ROM + cursor
            cursor += len(data)
        return records[data]

    stock_slots = iter((0, 1, 3, 4))
    locations = {bytes(IDENTITY): (IDENTITY_SLOT, LUT_SOURCES[IDENTITY_SLOT])}
    free_tables = ((offset, (start, end), name) for name, start, end in wav_gaps
                   for offset in range((start + 63) & ~63, end - 255, 256))
    spill_counts = {}

    def locate(table):
        if table in locations:
            return locations[table]
        slot = next(stock_slots, None)
        if slot is not None:
            offset = LUT_SOURCES[slot]
            patch(offset, table, (offset, offset + 256))
        else:
            available = next(free_tables, None)
            if available is None:
                raise ValueError('extra LUT needs 256 bytes in one shortened WAV slot; unused WAV capacity exhausted')
            offset, bounds, name = available
            patch(offset, table, bounds)
            spill_counts[name] = spill_counts.get(name, 0) + 1
        locations[table] = slot, offset
        return slot, offset

    descriptors = bytearray()
    ids = FILTER_IDS[:count]
    for selector, (effect_id, state) in enumerate(zip(ids, filters), 1):
        # Each 16-byte descriptor starts with an optional edge-record pointer.
        # The remaining words are zero for baseline LUT, packed stock indices
        # with a marker byte, or three flash source offsets for the heap path.
        edge = 0
        if state['edge'] is not None:
            control, kernels, mode = state['edge']
            if not mode:
                control, kernels = [0, 4, 15], [bytes(25), bytes(25)]
            edge = record(bytes([*control, mode]) + struct.pack('<II', *(record(bank) for bank in kernels)))
        descriptors.extend(struct.pack('<I', edge))
        if state['lut'] is None:
            descriptors.extend(bytes(12))
        else:
            channels = [locate(table) for table in state['lut']]
            if all(slot is not None for slot, offset in channels):
                descriptors.extend(struct.pack('<4B8x', *(slot for slot, _ in channels), 1))
            else:
                descriptors.extend(struct.pack('<III', *(offset for slot, offset in channels)))
        index = effect_id - 1
        patch(0x813D8 + index, bytes([selector]), (0x813D8, 0x81404))
        for key, table in STAGES.items():
            pointer = record(state['records'][key]) if key in state['records'] else 0
            patch(table + 4 * index, struct.pack('<I', pointer), (table, table + 44 * 4))

    patch(DESCRIPTORS, descriptors, (DESCRIPTORS, DESCRIPTORS + 512))
    patch(LUT_CODE[0], lut_dispatch(count, bool(spill_counts)), LUT_CODE)
    patch(EDGE_CODE[0], edge_dispatch(count), EDGE_CODE)
    for offset, suffix in [(0x39940, b'\x00\x43\xbd'), (0x39968, b'\x00\x60\x9c')]:
        patch(offset, bytes([count - 1]) + suffix, (offset, offset + 4))
    patch(0x7C504, bytes(ids).ljust(26, b'\0'), (0x7C504, 0x7C51E))
    return image, spill_counts
