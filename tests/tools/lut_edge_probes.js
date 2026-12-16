'use strict';
const crypto = require('node:crypto');
const { SHA256, cycle } = require('./patch_g6');
const { edgeDispatch, DESCRIPTORS } = require('./edge_probes');
const { lutDispatch } = require('./cartoon_probes');

const folder = 'filters-11-lut-edge-order';

function build(source) {
  if (crypto.createHash('sha256').update(source).digest('hex') !== SHA256) throw Error('Build 11 requires the original backup.');
  const patches = [];
  const add = (offset, bytes, note) => {
    const data = Buffer.from(bytes);
    if (offset < 0xA600 || offset + data.length > 0xF1200 || patches.some(p => offset < p.offset + p.data.length && p.offset < offset + data.length)) throw Error('Unsafe or overlapping LUT/edge patch.');
    patches.push({ offset, data, expect: source.subarray(offset, offset + data.length), note });
  };
  const offsets = [0x8E320, 0x8E520, 0x8E420, 0x8E220, 0x8E120];
  const curves = [x => x < 96 ? 32 : 208, x => x < 160 ? 32 : 208, x => x, x => x < 96 ? 208 : 32, () => 128];
  const lutTables = curves.map((curve, i) => {
    const table = Buffer.from(Array.from({ length: 256 }, (_, x) => curve(x)));
    if (i !== 2) add(offsets[i], table, `L${i} calibration curve`);
    return table;
  });
  const probes = [];
  const combinations = [
    ['Identity', [2, 2, 2], 'Look for lines at scene edges and any response on the smooth ramp.'],
    ['Step at 96', [0, 0, 0], 'The LUT creates a jump from 32 to 208. Compare its seam, nearby halo and flat fills.'],
    ['Step at 160', [1, 1, 1], 'Same output levels as the 96 step. Check whether any added outline moves with the seam.'],
    ['Reverse step at 96', [3, 3, 3], 'Swaps the same two output levels. Compare outline polarity at the same seam.'],
    ['Flat 128', [4, 4, 4], 'All three channels map to 128. Check whether the physical line remains visible.'],
    ['RGB split', [0, 1, 2], 'Red steps at 96, green at 160, blue stays identity. Look for distinct response near the two seams.']
  ];
  const banks = {
    'bypass': { mode: 0, a: 'zero', b: 'zero' },
    'A only': { mode: 1, a: 'stock', b: 'zero' },
    'B only': { mode: 1, a: 'zero', b: 'stock' },
    'A and B': { mode: 1, a: 'stock', b: 'stock' }
  };
  const kernels = { zero: 0x81614, stock: 0x81630 };
  function probe(label, slots, detail, bank) {
    probes.push({ label: `${label} / ${bank}`, slots, detail, ...banks[bank], control: [20, 4, 15] });
  }
  for (const [label, slots, detail] of combinations) {
    for (const bank of ['bypass', 'A only', 'B only']) probe(label, slots, detail, bank);
  }
  probe('Identity', [2, 2, 2], 'Compare with 2 and 3 for the interaction between banks at physical lines.', 'A and B');
  probe('Step at 96', [0, 0, 0], 'Compare with 5, 6 and 19 for seam and physical-line response with both banks.', 'A and B');

  const ids = [...Array.from({ length: 20 }, (_, i) => 0x19 + i).filter(id => id !== 0x1F), 1];
  const descriptors = Buffer.alloc(probes.length * 16);
  probes.forEach((p, i) => {
    p.id = ids[i];
    const offset = i * 16;
    descriptors.set([...p.control, p.mode], offset);
    descriptors.writeUInt32LE(0x06000000 + kernels[p.a], offset + 4);
    descriptors.writeUInt32LE(0x06000000 + kernels[p.b], offset + 8);
    descriptors.set(p.slots, offset + 12);
    for (const table of [0x81404, 0x814B4, 0x81564]) add(table + 4 * (p.id - 1), Buffer.alloc(4), 'Use baseline matrix, saturation and color');
    add(0x813D8 + p.id - 1, [i + 1], 'Unique descriptor selector');
  });
  add(DESCRIPTORS, descriptors, 'LUT and fixed-edge descriptors in unused 1F tone source');
  const lut = lutDispatch(source, probes.length), edge = edgeDispatch(source, probes.length);
  add(lut.offset, lut.bytes, 'In-place RGB LUT selection through the stock upload tail');
  add(edge.offset, edge.bytes, 'In-place fixed-edge selection through the stock writer');
  for (const p of cycle(source, ids)) add(p.offset, p.data, p.note);
  return {
    folder, title: 'LUT and convolution order controls',
    summary: 'Normal + 20 probes. Compare identity, movable and reversed LUT steps, flat output and independent channel steps with bypass, A, B or both banks.',
    filters: [{ id: 0, label: 'Normal', detail: 'Original adaptive color and edge behavior.' }, ...probes],
    patches, lutTables, kernels, guide
  };
}

function guide(recipe, timestamp, sha) {
  const order = recipe.filters.map((f, i) => `| ${i} | ${f.id.toString(16).toUpperCase().padStart(2, '0')} | ${f.label} | ${f.detail} |`).join('\n');
  return `# ${folder}

Unix timestamp **${timestamp}** (${new Date(timestamp * 1000).toISOString()}).
[hx330x_sdk.bin](hx330x_sdk.bin) is 1,048,575 bytes. SHA-256 \`${sha}\`.

The owner reported white outlines over near-normal color at **11/3** and clear white seams at **11/18**. Both use bank B with A zero and are starred in the filter editor. The flat LUT was gray in 13 and 15, and white in 14. The matched A/B trials use the same edge gate and T/U/V. [Full camera observations and register trace](../../FILTERS_Plan.md#hardware-feedback-build-11)

Start at Normal (0). Short Down advances, Up reverses, and the 21st Down returns to Normal. Use a smooth grayscale ramp that spans dark and bright values, a thin physical line on a flat neutral patch and a few colored patches. Keep the camera, lighting, EV/WB and capture size fixed. Check that the ramp in 1 is smooth and that 4 and 7 put their seams at visibly different positions. The filter editor has a grayscale ramp for setup.

- **Coexistence** Compare 1/2/3 and 4/5/6. In the stepped recipe, record the flat fill on both sides and the narrow response around the physical line and the LUT seam separately.
- **Processing order** Compare 4→5 with 7→8 for A and 4→6 with 7→9 for B. Subtract or visually compare each fixed-edge photo against its matched bypass photo. An additional narrow response that follows the seam as it moves supports edge processing on LUT-shaped data. A response fixed to physical edges while the LUT seam moves supports an earlier or separate spatial input. A broad brightness change can obscure either result.
- **Polarity and parallel paths** Compare 4/5/6 with 10/11/12 for the reversed step, and 13/14/15 for a flat RGB LUT. A physical line visible with the flat LUT supports a contribution that survives the LUT. Repeat with the RGB split at 16/17/18 and with both banks at 19/20.
- **Capture path** Save repeated photos for 1–9 and at least 13–15. In Video mode, select positions 4, 5 and 6 from Normal before starting each short clip. Check the live image just before and after Record starts and compare the saved clips. Re-select each position after any mode switch. Log lighting/settings, position, live appearance and saved output.

| Position | ID | Look | Comparison |
| ---: | --- | --- | --- |
${order}

For a photo comparison, sample the same strip along the ramp and the same patch around the physical line. Find the seam in each bypass frame first. Compare the local difference around that seam with the difference several pixels into the flats. Preserve original JPEGs so exposure drift, registration and compression can be checked. A seam in a bypass frame by itself is the expected LUT step. Flat fills may change across banks, as seen in build 09.

The firmware sets RGB LUT and edge modes separately. It uses the two existing selector blocks and the stock writers, with four replaced stock LUT sources and L2 identity. The 20 descriptors occupy \`8DF20..8E05F\` and reuse the original zero and perimeter records. All probes keep matrix, saturation and color on the original baseline. Fixed-edge controls use T/U/V = 20/4/15. Instruction tests verify the uploaded tables and register state. Camera observations show lines at LUT seams. Paired saved photos and video results are still pending, and the ASIC order remains open.

Rebuild with \`node tests/tools/patch_g6.js --tests --round 8 --force\`. Add \`--min-timestamp UNIX\` for a newer installed build missing from the repository. [Research notes](../../FILTERS_Plan.md#build-11-lut-and-convolution-order)
`;
}

module.exports = { build };
