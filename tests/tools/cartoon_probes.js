'use strict';
const crypto = require('node:crypto');
const { SHA256, cycle } = require('./patch_g6');
const { edgeDispatch, DESCRIPTORS } = require('./edge_probes');

// The original selector tail at 59B28 consumes R in r3, G in r6, B in r4.
// Keep r2 intact for the independent edge stage. Nonprobe IDs use original fallback.
function lutDispatch(source, count) {
  const start = 0x5962C, end = 0x5973C, words = [];
  const imm = (op, d, a, v) => words.push(((op << 26) | (d << 21) | (a << 16) | (v & 65535)) >>> 0);
  const jump = (op, target) => words.push(((op << 26) | ((target - start - words.length * 4) / 4 & 0x3FFFFFF)) >>> 0);
  imm(6, 7, 0, 0x0201);
  imm(0x2A, 7, 7, 0x089C);
  imm(0x27, 3, 2, -1);
  imm(0x2F, 2, 3, count - 1);
  jump(4, end);
  imm(0x2E, 3, 3, 4);
  imm(6, 8, 0, 0x0608);
  imm(0x2A, 8, 8, DESCRIPTORS);
  words.push(0xE1081800); // l.add r8,r8,r3
  for (const [register, offset] of [[3, 12], [6, 13], [4, 14]]) {
    imm(0x23, register, 8, offset);
    imm(0x2F, 2, register, 4);
    jump(4, end);
  }
  jump(0, 0x59B28);
  if (words.length * 4 > end - start || source.readUInt32LE(start) !== 0x9C78FFFE || source.readUInt32LE(end) !== 0x84A70000) throw Error('LUT switch layout differs.');
  const bytes = Buffer.alloc(end - start);
  for (let i = 0; i < bytes.length; i += 4) bytes.writeUInt32LE(words[i / 4] ?? 0x15000000, i);
  return { offset: start, bytes, used: words.length * 4 };
}

function build(source) {
  if (crypto.createHash('sha256').update(source).digest('hex') !== SHA256) throw Error('Build 10 requires the original backup.');
  const ROM = 0x06000000, patches = [];
  const add = (offset, data, note) => {
    data = Buffer.from(data);
    if (offset < 0xA600 || offset + data.length > 0xF1200 || patches.some(p => offset < p.offset + p.data.length && offset + data.length > p.offset)) throw Error('Unsafe or overlapping cartoon patch.');
    patches.push({ offset, data, expect: source.subarray(offset, offset + data.length), note });
  };
  const word = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32LE(value); return bytes; };
  const luma = 0x8164C, neutral = 0x8169C, darker = 0x816F4;
  const matrix = Buffer.alloc(24);
  [77,150,29, 77,150,29, 77,150,29, 0,0,0].forEach((value, i) => matrix.writeUInt16LE(value, 2 * i));
  add(luma, matrix, 'Same weighted RGB brightness estimate in all three channels');
  const kernels = { zero: 0x81614, stock: 0x81630, narrow: 0x81664, reversed: 0x81680 };
  const narrow = Buffer.alloc(25);
  for (const i of [6, 7, 8, 11, 13, 16, 17, 18]) narrow[i] = 1;
  narrow[12] = (-9) & 63;
  add(kernels.narrow, narrow, '3×3 perimeter with center -9 inside the 5×5 bank');
  const reversed = source.subarray(kernels.stock, kernels.stock + 25).map(v => (-v) & 63);
  add(kernels.reversed, reversed, 'Original perimeter with coefficient signs reversed');
  for (const [offset, brightness] of [[neutral, 128], [darker, 80]]) {
    const data = Buffer.from(source.subarray(0xA3D8, 0xA430));
    [128, 128, brightness, 128].forEach((value, i) => data.writeUInt32LE(value, i * 4));
    add(offset, data, `Fixed color record with brightness word ${brightness}`);
  }
  const tables = [
    [0x8E320, x => [20, 78, 138, 200][x >>> 6], 'Capped four-level L0'],
    [0x8E520, x => (x >>> 6) * 85, 'Full-range four-level L1'],
    [0x8E420, x => x, 'Original identity L2'],
    [0x8E220, x => x < 128 ? 26 : 222, 'Duotone red/green L3'],
    [0x8E120, x => x < 128 ? 124 : 68, 'Duotone blue L4']
  ];
  const lutTables = tables.map(([offset, fn, label], i) => {
    const values = Buffer.from(Array.from({ length: 256 }, (_, x) => fn(x)));
    if (i !== 2) add(offset, values, label);
    return values;
  });
  const palettes = { identity: [2,2,2], full: [1,1,1], capped: [0,0,0], blueYellow: [3,3,4], twoLevel: [3,3,3], brickCyan: [4,3,3] };
  const probes = [];
  function probe(label, detail, palette, options = {}) {
    probes.push({ label, detail, palette, slots: palettes[palette], mode: 1, a: 'stock', b: 'zero', control: [20,4,15], matrix: 0, color: 0, ...options });
  }
  const bypass = { mode: 0, a: 'zero' }, narrowA = { a: 'narrow' }, stockB = { a: 'zero', b: 'stock' }, reverseB = { a: 'zero', b: 'reversed' };
  probe('Identity / bypass', 'Fixed identity LUT and edge bypass. Use as the plain comparison.', 'identity', bypass);
  probe('Identity / stock A', 'Compare with 1 to see white areas caused by enabling the stock edge stage.', 'identity');
  probe('Full four-level / bypass', 'Each channel uses 0, 85, 170, 255. Compare with 10 to isolate the LUT cap.', 'full', bypass);
  probe('Full four-level / stock A, T=0', 'Matches the posterized edge recipe from 09/26. Compare with 5 and 6 for noise and faint lines.', 'full', { control: [0,4,15] });
  probe('Full four-level / stock A, T=20', 'Dark outline candidate. Compare with 3 and 11 for white interiors and dark lines.', 'full');
  probe('Full four-level / stock A, T=40', 'Same palette and kernel as 5. Look for cleaner flats and loss of weak lines.', 'full', { control: [40,4,15] });
  probe('Full four-level / stock B', 'White-outline overlay candidate. Compare with A in 5 and reversed B in 9.', 'full', stockB);
  probe('Full four-level / narrow A', 'Compare with 5 for thinner outlines, less halo or lost detail.', 'full', narrowA);
  probe('Full four-level / reversed B', 'Compare with 7. Reversed coefficients try for dark lines over the fills. Polarity is unknown.', 'full', reverseB);
  probe('Capped four-level / bypass', 'Each channel uses 20, 78, 138, 200 at the same thresholds as 3.', 'capped', bypass);
  probe('Capped four-level / stock A', 'Compare with 5 and 10. If white flats return here, the edge stage contributes to the whiteness.', 'capped');
  probe('Capped four-level / stock B', 'Compare with 7 and 10 for preserved fills and white outlines.', 'capped', stockB);
  probe('Capped four-level / narrow A', 'Compare with 8 and 11 for a softer palette and thinner ink.', 'capped', narrowA);
  probe('Capped four-level / fixed brightness 128', 'Same LUT and edge kernel as 11. Fixed color record is the control for 15.', 'capped', { color: neutral });
  probe('Capped four-level / fixed brightness 80', 'Only color word 2 changes versus 14. Check whether white interiors darken while lines survive.', 'capped', { color: darker });
  probe('Blue shadows / yellow highlights', 'Shared brightness estimate feeds two swatches with a split at input 128. Edge bypass.', 'blueYellow', { ...bypass, matrix: luma });
  probe('Blue/yellow / stock A', 'Compare with 16. Look for dark outlines around objects and at the blue/yellow boundary.', 'blueYellow', { matrix: luma });
  probe('Blue/yellow / stock B', 'Compare with 16 and 17 for a white-outline overlay with the two fills.', 'blueYellow', { ...stockB, matrix: luma });
  probe('Blue/yellow / narrow A', 'Compare with 17 for thinner dark lines and cleaner flat areas.', 'blueYellow', { ...narrowA, matrix: luma });
  probe('Blue/yellow / reversed B', 'Compare with 18 for a dark overlay over the two fills.', 'blueYellow', { ...reverseB, matrix: luma });
  probe('Two levels per RGB channel / bypass', 'Independent RGB thresholds produce up to eight nominal colors. Each channel uses 26 or 222.', 'twoLevel', bypass);
  probe('Two levels per RGB channel / narrow A', 'Compare with 21 for a limited full-color palette with lines.', 'twoLevel', narrowA);
  probe('Brick shadows / cyan highlights', 'Same brightness split as 16 with LUT channels swapped. Edge bypass.', 'brickCyan', { ...bypass, matrix: luma });
  probe('Brick/cyan / narrow A', 'Compare with 23 and with blue/yellow ink in 19.', 'brickCyan', { ...narrowA, matrix: luma });

  const ids = [...Array.from({ length: 20 }, (_, i) => 0x19 + i).filter(id => id !== 0x1F), 1, 2, 3, 4, 5];
  if (probes.length !== ids.length || probes.length > 26) throw Error('Invalid cartoon cycle length.');
  const descriptors = Buffer.alloc(probes.length * 16);
  probes.forEach((p, i) => {
    p.id = ids[i];
    const off = i * 16;
    descriptors.set([...p.control, p.mode], off);
    descriptors.writeUInt32LE(ROM + kernels[p.a], off + 4);
    descriptors.writeUInt32LE(ROM + kernels[p.b], off + 8);
    descriptors.set(p.slots, off + 12);
    for (const [table, value] of [[0x81404, p.matrix], [0x814B4, 0], [0x81564, p.color]]) {
      add(table + 4 * (p.id - 1), word(value ? ROM + value : 0), `${p.label} stage pointer`);
    }
    add(0x813D8 + p.id - 1, [i + 1], `${p.label} descriptor selector`);
  });
  add(DESCRIPTORS, descriptors, 'Shared fixed-edge and RGB LUT descriptors in unused 1F tone source');
  const lut = lutDispatch(source, probes.length), edge = edgeDispatch(source, probes.length);
  add(lut.offset, lut.bytes, 'In-place RGB LUT selection through the stock upload tail');
  add(edge.offset, edge.bytes, 'Build-09 fixed-edge dispatcher with updated probe count');
  for (const p of cycle(source, ids)) add(p.offset, p.data, p.note);
  return {
    folder: 'filters-10-cartoon', title: 'Cartoon palettes, line art and highlight control',
    summary: 'Normal + 24 looks. Matched posterized and capped palettes, sparse RGB and brightness-based duotones, stock and narrow line kernels, bank-B polarity and fixed brightness comparisons.',
    filters: [{ id: 0, label: 'Normal', detail: 'Original adaptive color and edge behavior.' }, ...probes],
    patches, lutTables, kernels, lutCodeBytes: lut.used, edgeCodeBytes: edge.used
  };
}

function guide(recipe, timestamp, sha) {
  const order = recipe.filters.map((f, i) => `| ${i} | ${f.id.toString(16).toUpperCase().padStart(2, '0')} | ${f.label} | ${f.detail} |`).join('\n');
  return `# filters-10-cartoon

Unix timestamp **${timestamp}** (${new Date(timestamp * 1000).toISOString()}).
[hx330x_sdk.bin](hx330x_sdk.bin) is 1,048,575 bytes. SHA-256 \`${sha}\`.

Start at Normal (0). Short Down advances, Up reverses, and the 25th Down returns to Normal. Use a fixed scene with a bright flat area, dark objects, color patches and a few thin lines. Keep exposure settings and capture size the same for comparisons.

- **Cartoon candidates** 5 and 8 use full-range posterization with stock or narrow A. 13 uses the narrower kernel and a softer palette. 19 and 22 use the narrower kernel with fewer colors.
- **Blue shadows and yellow highlights** 16 is the plain two-swatch test. Compare with 17–20 for the four line treatments. 23–24 substitute brick and cyan.
- **Whiteness** Compare 1/2 for edge only, 3/10 for full versus capped palette with edge bypass, and 5/11 for the same LUT comparison with stock A. If 10 loses the white flats and 11 brings them back, the spatial path contributes. Compare 14/15 for a separate brightness-word test. Compare 7/12 for bank B.
- **Lines and noise** Compare 4/5/6 for T=0/20/40, 5/8 for stock versus narrow A, and 7/9 or 18/20 for bank-B coefficient reversal. Note whether outlines darken, disappear or pick up noise. The sign change is an experiment.

| Position | ID | Look | Comparison |
| ---: | --- | --- | --- |
${order}

The full and capped LUTs share thresholds 64, 128 and 192. The full table outputs \`0,85,170,255\`, and capped outputs \`20,78,138,200\`. Both allow up to 64 independent RGB tuples at the LUT. Positions 21–22 allow up to eight. Positions 16–20 and 23–24 use matrix rows \`[77,150,29]/256\` to give the three LUTs a shared brightness estimate. With a shared input, the threshold at 128 selects target swatches \`#1A1A7C / #DEDE44\` (blue/yellow) or \`#7C1A1A / #44DEDE\` (brick/cyan). The swatches describe LUT outputs. Camera output depends on the ISP stage order and subsequent processing.

The edge tests use stock A, a narrow A with +1 on a 3×3 perimeter and center −9, stock B, or sign-reversed stock B. Build 09 saw dark edges with stock A and white overlay edges with stock B. T=20 reduced noise and T=40 dropped weak lines in that build. Bank polarity, final brightness and hardware stacking order remain open.

Built from the verified original backup. Two existing dispatch blocks at \`5962C..5973B\` and \`59A1C..59A93\` hold ${recipe.lutCodeBytes} and ${recipe.edgeCodeBytes} instruction bytes respectively, with NOP padding. The original upload/writer and Normal fallbacks are reused. Twenty-four 16-byte descriptors occupy \`8DF20..8E09F\` in the unselected ID-1F tone source. Inactive records \`8164C..8174B\` hold matrix, kernels and the two color records. L0/L1/L3/L4 replace four stock palette sources. L2 identity and the five existing RAM slots provide the LUT storage. Boot and update code, media, WAV slots and trailing storage are preserved. Export writes the timestamp and removes the single last FF byte.

Rebuild with \`node tests/tools/patch_g6.js --tests --round 7 --force\`. Add \`--min-timestamp UNIX\` for a newer installed build that is missing from the repository. The instruction tests verify register and LUT writes. The looks await hardware results. [Research notes](../../FILTERS_Plan.md#build-10-cartoon-palettes-and-highlight-control)
`;
}

module.exports = { build, guide, lutDispatch };
