'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {build}=require('./edge_probes'),{run}=require('./verify_isp'),{presets,patchImage}=require('./patch_g6'),G6=require('../filter-emulator/model');
const source=fs.readFileSync(path.join(__dirname,'../original/backup1.bin')),recipe=build(source),image=patchImage(source,recipe.patches,1796000000);
const args=[5,1,1,1,10,0],base=0x02007BFC;
function fixture(bytes){
  const memory=new Map(),registers=new Map(),word=(a,v,n=4)=>{for(let i=0;i<n;i++)memory.set(a+i,v>>>(8*i)&255);};
  const copy=(src,dst,n)=>{for(let i=0;i<n;i++)word(dst+i,bytes[src+i],1);};
  for(const [src,dst,n]of [[0x91F34,0x39C,24],[0x9224C,0x6B4,88],[0x9231C,0x784,17]])copy(src,base+dst,n);
  [0x72F,0x717,0x71F,0x727,0x737,0x73F].forEach((o,i)=>word(base+o,args[i],1));
  word(0x1238,1,1);word(0x123A,255,1);word(0x0201089C,base);
  for(const a of [0x0201097C,0x02010988,0x0201098C,0x02010990])word(a,1);
  for(const a of [0x0201088C,0x02010890,0x02010894])word(a,0xFFFFFFFF);word(0x02010888,255,1);
  registers.set(0xB100,0xA55AFFFF);registers.set(0xB004,0xA55A0000);
  const hooks={
    [0xFA000A7C]:({r})=>r[11]=0,[0xFA000AB4]:()=>{},
    [0xFC000C08]:({r,store})=>{for(let i=0;i<r[5];i++)store(r[4]+i,bytes[r[3]+i],1);},
    [0xFA000EC8]:({r,rb,store})=>{for(let i=0;i<r[5];i++)store(r[3]+i,rb(r[4]+i),1);for(let i=3;i<=8;i++)r[i]=0xDEADBEEF;},
    [0x26760]:()=>{throw Error('Unexpected new heap allocation');}
  };
  run(0x168BC,()=>{},{image:bytes,memory,registers,hooks});
  const apply=id=>run(0x59478,({r,spr})=>{r[3]=id;spr.set(0xB008,0);},{image:bytes,memory,registers,hooks});
  return {apply,word,memory,registers};
}
function checkKernels(result,a,b,control){
  const s=G6.defaults();s.kernels=[a,b].map(k=>k.map(v=>v&63));s.edgeControl=control;const packed=G6.registers(s);
  assert.equal(result.spr.get(0xB100),((0xA55A0000|Number(packed['B100[15:0]']))>>>0));
  for(let row=0;row<10;row++){const reg=0xB104+row*4;assert.equal(result.spr.get(reg),Number(packed[reg.toString(16).toUpperCase()]));}
}
function checkStages(result,probe,bytes=image){
  const s=G6.defaults(),m=probe?.matrix||0x91F34,raw=Array.from({length:12},(_,i)=>bytes.readUInt16LE(m+2*i));
  s.matrix=raw.slice(0,9).map(v=>v&1023);s.offsets=raw.slice(9).map(v=>v&127);
  const sat=probe?.saturation||0x9231C,col=probe?.color||0x9224C;s.saturation=[...bytes.subarray(sat,sat+17)];s.color=Array.from({length:22},(_,i)=>bytes.readUInt32LE(col+4*i));
  const packed=G6.registers(s);for(const reg of [0xB0E4,0xB0E8,0xB0EC,0xB0F0,0xB15C,0xB160,0xB164,0xB168,0xB16C,0xB170])assert.equal(result.spr.get(reg),Number(packed[reg.toString(16).toUpperCase()]));
  assert.equal((result.spr.get(0xB0FC)>>>11)&255,s.color[12]&255);
}
test('original unmodified driver can configure LUT + matrix + saturation + color + edge simultaneously',()=>{
  const b=Buffer.from(source),id=6;b[0x813D8+id-1]=1;
  for(const [table,offset]of [[0x81404,0x8177E],[0x814B4,0x8169C],[0x81564,0xA3D8]])b.writeUInt32LE(0x06000000+offset,table+4*(id-1));
  const result=fixture(b).apply(id);checkStages(result,{matrix:0x8177E,saturation:0x8169C,color:0xA3D8},b);
  checkKernels(result,[...source.subarray(0x81630,0x81649)],Array(25).fill(0),[0,4,15]);
  for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,i)=>result.rb(0x84600+c*512+i)),Array.from({length:256},(_,i)=>255-i));
  for(const shift of [10,16,20,22,26])assert.equal((result.rw(base+0x144)>>>shift)&3,1);
  assert.equal(result.spr.get(0xB004)&0x2C20,0x2C20); // matrix, color, edge, saturation gates
});
test('fixed writer masks 6/3/4-bit controls, packs both banks and falls back to Normal templates for NULL pointers',()=>{
  const pattern=Array.from({length:25},(_,i)=>(i*13+32)&255);
  for(const control of [[0,4,15],[20,4,15],[40,4,15],[63,7,15],[64,8,16],[255,255,255]]){
    const result=run(0x4E6AC,({r,store,spr})=>{[...control,0x02040000,0x02040020].forEach((v,i)=>r[i+3]=v);pattern.forEach((v,i)=>{store(0x02040000+i,v,1);store(0x02040020+i,255-v,1);});spr.set(0xB100,0xA55AFFFF);});
    checkKernels(result,pattern,pattern.map(v=>255-v),[control[0]&63,control[1]&7,control[2]&15]);
  }
  for(const pointers of [[0,0],[0x81614,0],[0,0x81614]]){
    const result=run(0x4E6AC,({r,spr})=>{[0,4,15,...pointers.map(v=>v?0x06000000+v:0)].forEach((v,i)=>r[i+3]=v);spr.set(0xB100,0xA55AFFFF);});
    checkKernels(result,...pointers.map((p,i)=>[...source.subarray(p||[0x7F6A4,0x7F688][i],(p||[0x7F6A4,0x7F688][i])+25)]),[0,4,15]);
  }
  for(const mode of [0,1,2,3]){const result=run(0x4ED54,({r,spr})=>{r[3]=22;r[4]=mode;spr.set(0xB004,0xFFFFFFFF);});assert.equal(result.spr.get(0xB004),mode===1||mode===2?0xFFFFFFFF:0xFFFFF7FF);}
});
test('all 26 probes cold-start and cycle both ways without stale kernels, lost stages or extra heap',()=>{
  for(let boot=0;boot<2;boot++){
    const f=fixture(image);
    for(const p of [...recipe.filters,...recipe.filters.slice().reverse(),...recipe.filters]){
      const result=f.apply(p.id);checkStages(result,p);
      if(p.id){checkKernels(result,recipe.edge.values[p.a],recipe.edge.values[p.b],p.control);assert.equal((result.rw(base+0x144)>>>22)&3,p.mode);assert.equal(!!(result.spr.get(0xB004)&0x800),!!p.mode);}
      else {const kernels=[0x7F6A4,0x7F688].map(off=>[...image.subarray(off,off+25)]),expected=G6.normalEdge(kernels,args);for(const [key,val]of Object.entries(expected.registers)){if(key==='B100[15:0]')assert.equal(result.spr.get(0xB100)&65535,Number(val));else assert.equal(result.spr.get(parseInt(key,16)),Number(val));}assert.equal((result.rw(base+0x144)>>>22)&3,1);}
      const expected=Array.from({length:256},(_,i)=>p.lut==='poster'?Math.floor(i/64)*85:i);for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,i)=>result.rb(0x84600+c*512+i)),expected);
      assert.equal(result.r[1],0x02100000);
    }
  }
});
test('cached/inactive guards and out-of-range selectors avoid descriptor overruns',()=>{
  const f=fixture(image);f.apply(recipe.filters[2].id);f.registers.set(0xB008,0);const saved=[...f.registers];assert(f.apply(recipe.filters[2].id).steps<60);assert.deepEqual([...f.registers],saved);
  f.word(0x1238,0,1);assert(f.apply(recipe.filters[5].id).steps<60);assert.deepEqual([...f.registers],saved);
  for(const selector of [0,27,255]){const b=Buffer.from(image);b[0x813D8+recipe.filters[1].id-1]=selector;const fixtureCase=fixture(b);fixtureCase.word(0x02010888,254,1);const result=fixtureCase.apply(recipe.filters[1].id),kernels=[0x7F6A4,0x7F688].map(off=>[...b.subarray(off,off+25)]),expected=G6.normalEdge(kernels,args);for(const [key,value]of Object.entries(expected.registers))assert.equal(key==='B100[15:0]'?result.spr.get(0xB100)&65535:result.spr.get(parseInt(key,16)),Number(value));}
});
test('cycle covers all 27 positions, including reset and both wrap boundaries',()=>{
  for(let i=-1;i<26;i++)for(const direction of [0,1,2]){let selected;const expected=direction===0?-1:direction===1?(i===25?-1:i+1):(i===-1?25:i-1),result=run(0x398E4,({r,store})=>{r[3]=direction;store(0x02012508,i);},{image,hooks:{[0xA9D8]:({r})=>selected=r[5]}});assert.equal(result.rw(0x02012508)|0,expected);assert.equal(selected,recipe.filters[expected+1].id);}
});
test('independent patch allowlist: boot/updater, media, original writers, Normal and tail preserved',()=>{
  assert.equal(image.length,0xFFFFF);assert.equal(image.readUInt32LE(20),1796000000);assert.equal(recipe.edge.codeBytes,96);assert.equal(recipe.edge.descriptorBytes,416);
  const allowed=[[20,24],[0x39940,0x39944],[0x39968,0x3996C],[0x7C504,0x7C51E],[0x59A1C,0x59A94],[0x813D8,0x81614],[0x8164C,0x81760],[0x8DF20,0x8E0C0],[0x8E320,0x8E420],[0x8E520,0x8E620]];
  for(let i=0;i<image.length;i++)if(image[i]!==source[i])assert(allowed.some(([lo,hi])=>i>=lo&&i<hi),`Unexpected changed byte ${i.toString(16)}`);
  for(const [lo,hi]of [[0x4E2E0,0x4E2E0+0x3CC],[0x4E6AC,0x4EA28],[0x59478,0x59778],[0x59A94,0x59B0C],[0x81614,0x81649],[0x8177E,0x81796],[0x8DD20,0x8DF20],[0x8E420,0x8E520],[0xF1200,0xFFFFF]])assert(image.subarray(lo,hi).equals(source.subarray(lo,hi)));
  const lines=fs.readFileSync(path.join(__dirname,'../analysis/assets.tsv'),'utf8').trim().split(/\r?\n/).slice(1);for(const line of lines){const [,off,length]=line.split('\t'),start=Number(off),end=start+Number(length);assert(image.subarray(start,end).equals(source.subarray(start,end)));}
  assert(!recipe.filters.some(p=>p.id===0x1F));assert(recipe.edge.recordsEnd<=0x8177E);
});
test('all earlier test images reconstruct identically; builder rejects a non-original base',()=>{
  for(const round of [1,2,3,4,5,6])for(const b of presets(source,round)){const file=path.join(__dirname,'../binaries',b.folder,'hx330x_sdk.bin'),saved=fs.readFileSync(file);assert(patchImage(source,b.patches,saved.readUInt32LE(20)).equals(saved),b.folder);}
  assert.throws(()=>build(image),/original backup/);
});

test('build 10 applies every palette and kernel through the original ISP writers in both cycle directions', () => {
  const [cartoon] = presets(source, 7);
  const bytes = patchImage(source, cartoon.patches, 1796000000);
  const filters = cartoon.filters;
  const channels = [0x84600, 0x84800, 0x84A00];
  const kernel = name => Array.from(bytes.subarray(cartoon.kernels[name], cartoon.kernels[name] + 25));
  const readLut = (result, start) => Buffer.from(Array.from({ length: 256 }, (_, i) => result.rb(start + i)));
  for (const direction of [1, 2]) {
    const { apply } = fixture(bytes);
    let index = -1;
    for (let step = 0; step < filters.length; step++) {
      let id;
      const cycleResult = run(0x398E4, ({ r, store }) => {
        r[3] = direction;
        store(0x02012508, index);
      }, { image: bytes, hooks: { [0xA9D8]: ({ r }) => { id = r[5]; } } });
      index = cycleResult.rw(0x02012508) | 0;
      const expected = direction === 1 ? (step + 1) % filters.length : filters.length - step - 1;
      assert.equal(index + 1, expected);
      const probe = filters[expected];
      assert.equal(id, probe.id);
      const result = apply(id);
      checkStages(result, probe, bytes);
      channels.forEach((address, c) => assert.deepEqual(readLut(result, address), cartoon.lutTables[probe.slots?.[c] ?? 2], probe.label));
      if (id) {
        checkKernels(result, kernel(probe.a), kernel(probe.b), probe.control);
        assert.equal((result.rw(base + 0x144) >>> 22) & 3, probe.mode);
        assert.equal((result.spr.get(0xB004) >>> 11) & 1, probe.mode);
      } else {
        assert.equal(result.spr.get(0xB100) & 65535, 0x1491);
        assert.equal((result.rw(base + 0x144) >>> 16) & 3, 0);
      }
    }
  }
  const swatch = (position, input) => filters[position].slots.map(slot => cartoon.lutTables[slot][input]);
  assert.deepEqual(swatch(16, 127), [26, 26, 124]);
  assert.deepEqual(swatch(16, 128), [222, 222, 68]);
  assert.deepEqual(swatch(23, 127), [124, 26, 26]);
  assert.deepEqual(swatch(23, 128), [68, 222, 222]);
  // Invalid RGB LUT index falls back to the original identity upload independently of edge.
  const bad = Buffer.from(bytes);
  bad[0x8DF20 + 4 * 16 + 13] = 255;
  const result = fixture(bad).apply(filters[5].id);
  channels.forEach(address => assert.deepEqual(readLut(result, address), cartoon.lutTables[2]));
  checkKernels(result, kernel('stock'), kernel('zero'), [20,4,15]);
});

test('build 10 limits changes to the original filter slots and timestamp', () => {
  const [cartoon] = presets(source, 7);
  const bytes = patchImage(source, cartoon.patches, 1796000000);
  const regions = [[20,24], [0x39940,0x39944], [0x39968,0x3996C], [0x5962C,0x5973C], [0x59A1C,0x59A94], [0x7C504,0x7C51E], [0x813D8,0x81614], [0x8164C,0x8174C], [0x8DF20,0x8E0A0], [0x8E120,0x8E420], [0x8E520,0x8E620]];
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] !== source[i]) assert(regions.some(([start, end]) => i >= start && i < end), `Unexpected changed byte ${i.toString(16)}`);
  }
  assert.equal(bytes.length, source.length - 1);
  assert.equal(source.at(-1), 255);
  assert.equal(cartoon.lutCodeBytes, 76);
  assert.equal(cartoon.edgeCodeBytes, 96);
});

test('build 11 isolates LUT thresholds and writes both banks and all channel tables in both directions', () => {
  const [recipe] = presets(source, 8);
  const saved = fs.readFileSync(path.join(__dirname, '../binaries', recipe.folder, 'hx330x_sdk.bin'));
  assert.deepEqual(patchImage(source, recipe.patches, saved.readUInt32LE(20)), saved);
  const probes = recipe.filters, channels = [0x84600, 0x84800, 0x84A00];
  const kernel = name => [...saved.subarray(recipe.kernels[name], recipe.kernels[name] + 25)];
  const sample = (position, input) => probes[position].slots.map(slot => recipe.lutTables[slot][input]);
  assert.deepEqual([95,96,159,160].map(x=>sample(16,x)), [[32,32,95],[208,32,96],[208,32,159],[208,208,160]]);
  assert.deepEqual([95,96].map(x=>sample(10,x)), [[208,208,208],[32,32,32]]);
  const setup = run(0x4EA28, ({r})=>{r[3]=0x06000000+0x91B98+0x760;});
  const rowRegisters = Array.from({length:10},(_,i)=>0xB104+4*i);
  for (const position of [1,4,7,10,13,16]) {
    for (const offset of [1,2]) {
      assert.deepEqual(probes[position].slots, probes[position+offset].slots);
      assert.deepEqual(probes[position].control, probes[position+offset].control);
    }
    const [bankA, bankB] = [1,2].map(offset=>{
      const device=fixture(saved);
      for(const [register,value] of setup.spr)device.registers.set(register,value);
      return device.apply(probes[position+offset].id);
    });
    assert.deepEqual([...bankA.spr.keys()], [...bankB.spr.keys()]);
    assert.deepEqual([...bankA.spr.keys()].filter(register=>bankA.spr.get(register)!==bankB.spr.get(register)), rowRegisters);
    assert.equal(bankA.spr.get(0xB100), 0x5555520F);
    assert.equal(bankA.spr.get(0xB004)&0x800, 0x800);
    assert.equal(bankA.rw(base+0x144), bankB.rw(base+0x144));
  }
  for (const direction of [1,2]) {
    const {apply} = fixture(saved);
    let index = -1;
    for (let step = 0; step < probes.length; step++) {
      let id;
      const result = run(0x398E4, ({r,store}) => {
        r[3] = direction;
        store(0x02012508,index);
      }, {image:saved,hooks:{[0xA9D8]:({r})=>{id=r[5];}}});
      index = result.rw(0x02012508)|0;
      const expected = direction===1 ? (step+1)%probes.length : probes.length-step-1, probe = probes[expected];
      assert.equal(index+1,expected);
      assert.equal(id,probe.id);
      const applied = apply(id);
      checkStages(applied,probe,saved);
      channels.forEach((address,i) => {
        const table = Buffer.from(Array.from({length:256},(_,x)=>applied.rb(address+x)));
        assert.deepEqual(table,recipe.lutTables[probe.slots?.[i]??2]);
      });
      if (id) {
        checkKernels(applied,kernel(probe.a),kernel(probe.b),probe.control);
        assert.equal((applied.rw(base+0x144)>>>16)&3,1);
        assert.equal((applied.rw(base+0x144)>>>22)&3,probe.mode);
        assert.equal((applied.spr.get(0xB004)>>>11)&1,probe.mode);
      }
    }
  }
  const regions = [[20,24],[0x39940,0x39944],[0x39968,0x3996C],[0x5962C,0x5973C],[0x59A1C,0x59A94],[0x7C504,0x7C51E],[0x813D8,0x81614],[0x8DF20,0x8E060],[0x8E120,0x8E420],[0x8E520,0x8E620]];
  for(let i=0;i<saved.length;i++)if(saved[i]!==source[i])assert(regions.some(([start,end])=>i>=start&&i<end),`Unexpected change ${i.toString(16)}`);
});
