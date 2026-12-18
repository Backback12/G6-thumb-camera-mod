'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { run } = require('./verify_isp');

const root = path.join(__dirname, '../..');
const original = fs.readFileSync(path.join(__dirname, '../original/backup1.bin'));

test('profile settings preserve stock or silence the two verified LED paths', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'g6-led-'));
  const settings = path.join(directory, 'settings.json');
  const output = path.join(directory, 'hx330x_sdk.bin');
  t.after(() => {
    for (const name of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, name));
    fs.rmdirSync(directory);
  });

  function compile(input = '') {
    return spawnSync(process.env.PYTHON || 'python', ['-B', path.join(root, 'compile.py'), directory],
      { encoding: 'utf8', input });
  }

  function build(input) {
    const result = compile(input);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const image = fs.readFileSync(output);
    original.copy(image, 0x14, 0x14, 0x18);
    return image;
  }

  const stock = original.subarray(0, -1);
  assert.deepEqual(build(), stock);
  fs.writeFileSync(settings, '{"disableFlashLed": false}');
  assert.deepEqual(build(), stock);

  fs.writeFileSync(settings, '{"disableFlashLed": "true"}');
  const saved = fs.readFileSync(output);
  const cancelled = compile('n\n');
  assert.equal(cancelled.status, 1);
  assert.match(cancelled.stdout, /Skip settings\.json and continue compiling/);
  assert.deepEqual(fs.readFileSync(output), saved);
  assert.deepEqual(build('y\n'), stock);

  fs.writeFileSync(settings, '{"disableFlashLed": true}');
  const quiet = build();
  const expected = Buffer.from(stock);
  expected[0x14E32] = 0xC0;
  expected[0x48350] = 0;
  assert.deepEqual(quiet, expected);

  for (const image of [stock, quiet]) {
    const disabled = image === quiet;
    const flashLatch = [];
    const memory = new Map();
    const registers = new Map();
    for (const request of [1, 0, 1, 0, 1]) {
      const driver = run(0x14DD0, ({r, store}) => {
        r[3] = 0x10000300;
        r[4] = request;
        store(0x121B, original.readUInt8(0x141B), 1);
        store(0x121C, original.readUInt8(0x141C), 1);
        store(0x121E, original.readUInt16LE(0x141E), 2);
      }, { image, memory, registers, hooks: {
        0xFC0005B0: () => {},
        0xFC002CAC: ({r}) => {
          assert.deepEqual([...r.slice(3, 5)], [3, 1]);
          run(0x5AAC, ({r: inner}) => inner.set(r.slice(3, 6), 3), { image, registers });
          flashLatch.push(registers.get(0x800C) & 1);
        },
      } });
      assert.equal(driver.rw(0x02007AEC), disabled ? 0 : request);
    }
    assert.deepEqual(flashLatch, disabled ? [0, 0, 0, 0, 0] : [1, 0, 1, 0, 1]);

    const statusRequests = [];
    for (const [recording, phase] of [[0, 1], [1, 0], [1, 1]]) {
      const callback = run(0x48294, ({store}) => {
        store(0x02012310, recording);
        store(0x02010488, phase);
      }, { image, hooks: {
        0x4820C: () => {},
        0x48254: () => {},
        0xA9D8: ({r}) => {
          assert.equal(r[4], 0x10000600);
          statusRequests.push(r[5]);
        },
      } });
      assert.equal(callback.rw(0x02010488), phase ^ recording);
    }
    assert.deepEqual(statusRequests, disabled ? [0, 0] : [0, 1]);
  }
});
