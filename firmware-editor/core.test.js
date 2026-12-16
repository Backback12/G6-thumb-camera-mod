'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('./core'),G6=require('../filter_editor/app.js').model,{run}=require('../tests/tools/verify_isp');
const original=fs.readFileSync(path.join(__dirname,'../original_firmware_extracted/backup1.bin')),timestamp=1796000000;
function tinyWav(){const wav=Buffer.from(original.subarray(C.wavSlot.offset,C.wavSlot.offset+44+128));wav.writeUInt32LE(164,4);wav.writeUInt32LE(128,40);return wav;}
function configs(n){return Array.from({length:n},(_,i)=>{const state=G6.defaults();state.name=`Probe ${i}`;state.enabled.lut=true;state.enabled.matrix=state.enabled.saturation=state.enabled.color=i%2===0;state.saturation.fill((i+16)&255);state.lut=state.lut.map((a,c)=>a.map(v=>(v+i*37+c*13)&255));return {file:`probe-${i}.json`,state};});}
function machine(bytes,{freeSize=0x30000,block=0x02040000}={}){
  const image=Buffer.from(bytes),memory=new Map(),registers=new Map(),used=0x02020000,free=used+32,other=0x02030000;
  const put=(a,v,n=4)=>{for(let i=0;i<n;i++)memory.set(a+i,v>>>(8*i)&255);};
  const word=a=>((memory.get(a)||0)|((memory.get(a+1)||0)<<8)|((memory.get(a+2)||0)<<16)|((memory.get(a+3)||0)<<24))>>>0;
  put(0x0200A380,used);put(0x0200A384,free);put(0x0200A37C,0x02020400);put(used,1);put(used+4,other);put(used+8,256);put(free+4,block);put(free+8,freeSize);
  for(let i=0;i<256;i++)put(other+i,0xA5,1);put(0x1238,1,1);put(0x123A,255,1);let reads=0;
  const read=({r,store})=>{reads++;for(let i=0;i<r[5];i++)store(r[4]+i,image[r[3]+i],1);for(let i=3;i<=8;i++)r[i]=0xDEADBEEF;r[11]=0xBADF00D;};
  run(0x168BC,()=>{},{image,memory,registers,hooks:{[0xFC000C08]:read}});reads=0;
  const apply=id=>run(0x59478,({r,store,spr})=>{r[3]=id;store(0x0201089C,0x02007BFC);spr.set(0xB008,0);},{image,memory,registers,hooks:{[0xFA000A7C]:({r})=>r[11]=0,[0xFA000AB4]:()=>{},[0xFC000C08]:read,[0xFA000EC8]:({r,rb,store})=>{for(let i=0;i<r[5];i++)store(r[3]+i,rb(r[4]+i),1);}}});
  return {apply,get reads(){return reads;},check(){assert.equal(word(0x0200A380),used);assert.equal(word(used+4),other);assert.equal(word(used+8),256);const freeNode=word(0x0200A384);assert.equal(word(freeNode+4),block);assert.equal(word(freeNode+8),freeSize);assert.equal(word(freeNode+16),0);for(let i=0;i<256;i++)assert.equal(memory.get(other+i),0xA5);}};
}
test('Normal-only uses original reset path for both buttons; protected bytes and export header',()=>{
  const result=C.compile(original,{timestamp}),image=Buffer.from(result.data);
  assert.equal(image.length,0xFFFFF);assert.equal(image.readUInt32LE(0x14),timestamp);
  for(const direction of [0,1,2]){let selected;const r=run(0x398E4,({r,store})=>{r[3]=direction;store(0x02012508,12);},{image,hooks:{[0xA9D8]:({r})=>selected=r[5]}});assert.equal(selected,0);assert.equal(r.rw(0x02012508)|0,-1);}
  for(let i=0;i<image.length;i++)if(image[i]!==original[i])assert((i>=20&&i<24)||(i>=0x398F0&&i<0x398F4));
  assert.throws(()=>C.compile(original,{timestamp:C.u32(original,20)}),/timestamp/);
  assert.throws(()=>C.compile(original,{timestamp,minTimestamp:timestamp}),/timestamp/);
});
test('maximum original cycle: 26 independent RGB effects, overflow records, actual heap and both wrap directions',()=>{
  const filters=configs(26),result=C.compile(original,{timestamp,filters,replacements:{'00001291.wav':tinyWav()}}),image=Buffer.from(result.data);
  assert.equal(result.storage.bankBytes,26*768);assert(result.storage.overflowEnd>result.storage.overflowStart);assert.equal(result.storage.codeBytes,244);
  const m=machine(image);for(const i of [-1,...filters.map((_,i)=>i),...filters.map((_,i)=>25-i),-1]){const r=m.apply(i<0?0:result.filters[i].id);for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,j)=>r.rb(0x84600+c*512+j)),i<0?Array.from({length:256},(_,j)=>j):filters[i].state.lut[c]);m.check();}
  for(let i=-1;i<26;i++)for(const direction of [1,2]){let selected;const expected=direction===1?(i===25?-1:i+1):(i===-1?25:i-1);const r=run(0x398E4,({r,store})=>{r[3]=direction;store(0x02012508,i);},{image,hooks:{[0xA9D8]:({r})=>selected=r[5]}});assert.equal(r.rw(0x02012508)|0,expected);assert.equal(selected,expected<0?0:result.filters[expected].id);}
  const protectedCopy=Buffer.from(image);protectedCopy.writeUInt32LE(original.readUInt32LE(20),20);assert(protectedCopy.subarray(0,0xA600).equals(original.subarray(0,0xA600)));assert(protectedCopy.subarray(0xF1200).equals(original.subarray(0xF1200,-1)));
  const changed=[];for(let i=0;i<image.length;i++)if(image[i]!==original[i]&&!(i>=20&&i<24)&&!result.patches.some(p=>i>=p.offset&&i<p.offset+p.length))changed.push(i);assert.deepEqual(changed,[]);
  for(let i=0;i<result.patches.length;i++)for(let j=0;j<i;j++){const a=result.patches[i],b=result.patches[j];assert(a.offset>=b.offset+b.length||b.offset>=a.offset+a.length);}
  const wav=C.media(C.wavSlot,tinyWav()).data;assert.deepEqual(image.subarray(C.wavSlot.offset,C.wavSlot.offset+wav.length),Buffer.from(wav));assert(result.storage.bankOffset+result.storage.bankBytes<=C.wavSlot.offset+C.wavSlot.capacity);
});
test('RAM exhaustion and out-of-range allocator result skip copying, leave other allocations intact',()=>{
  const result=C.compile(original,{timestamp,filters:configs(8),replacements:{'00001291.wav':tinyWav()}});
  for(const options of [{freeSize:1024},{block:0x02300000}]){const m=machine(result.data,options),r=m.apply(result.filters[0].id);assert.equal(m.reads,0);m.check();assert.deepEqual(Array.from({length:256},(_,i)=>r.rb(0x84600+i)),Array.from({length:256},(_,i)=>i));}
});
test('v0.2 project: same 18 LUT tables, full WAV samples, no added tail or boot modifications',()=>{
  const directory=path.join(__dirname,'../firmware_profiles/connor_custom_v0.2'),filterDirectory=path.join(directory,'filters');
  const filters=fs.readdirSync(filterDirectory).filter(file=>file.endsWith('.json')).sort()
    .map(file=>({file,state:JSON.parse(fs.readFileSync(path.join(filterDirectory,file)))}));
  const replacements={};
  for(const a of C.assets){
    const file=path.join(directory,C.projectMediaPath(a));
    if(fs.existsSync(file))replacements[a.name]=fs.readFileSync(file);
  }
  const result=C.compile(original,{timestamp,filters,replacements}),m=machine(result.data);assert.equal(result.storage.bankBytes,4608);
  for(let i=0;i<filters.length;i++){const state=G6.validate(filters[i].state),r=m.apply(result.filters[i].id);for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,j)=>r.rb(0x84600+c*512+j)),state.enabled.lut?state.lut[c]:Array.from({length:256},(_,j)=>j));m.check();}
  const cleaned=C.media(C.wavSlot,replacements['00001291.wav']);assert.equal(cleaned.frames,13921);assert.equal(cleaned.data.length,27886);
});
test('no clean space, oversized cycle, unsupported stages and duplicate names refuse export',()=>{
  assert.throws(()=>C.compile(original,{timestamp,filters:configs(1)}),/No clean unused WAV space/);
  assert.throws(()=>C.compile(original,{timestamp,filters:configs(27)}),/26 custom/);
  const f=configs(1);f[0].state.enabled.tone=true;assert.throws(()=>C.compile(original,{timestamp,filters:f}),/tone\/edge/);
  f[0].state.enabled.tone=false;f[0].state.enabled.lut=false;f[0].state.edgeBypass=true;assert.throws(()=>C.compile(original,{timestamp,filters:f}),/bypass/);
  const pair=configs(2);pair[1].file=pair[0].file.toUpperCase();assert.throws(()=>C.compile(original,{timestamp,filters:pair}),/distinct JSON/);
  assert.throws(()=>C.filename('../x.json'),/filename/);
});
test('media imports: strip metadata while retaining exact compressed scan or PCM bytes; never crop',()=>{
  for(const a of C.assets){const raw=original.subarray(a.offset,a.offset+a.capacity),result=C.media(a,raw);assert(result.data.length<=raw.length);
    if(a.kind==='wav'){const b=Buffer.from(result.data);assert.equal(b.readUInt32LE(40),result.frames*2);assert.equal(b.length,44+result.frames*2);}else{
      const before=raw.indexOf(Buffer.from([255,218])),after=Buffer.from(result.data).indexOf(Buffer.from([255,218]));assert(Buffer.from(result.data).subarray(after).equals(raw.subarray(before)));assert.equal(C.jpg(result.data).removed,0);
    }
  }
  const huge=Buffer.alloc(80044);tinyWav().subarray(0,44).copy(huge);huge.writeUInt32LE(80036,4);huge.writeUInt32LE(80000,40);assert.throws(()=>C.media(C.wavSlot,huge),/exceeds/);
  const wrong=tinyWav();wrong.writeUInt32LE(16000,24);wrong.writeUInt32LE(32000,28);assert.throws(()=>C.media(C.wavSlot,wrong),/22050 Hz/);
  const a=C.assets[0],bad=Buffer.from(original.subarray(a.offset,a.offset+a.capacity)),frame=bad.indexOf(Buffer.from([255,192]));bad[frame+1]=194;assert.throws(()=>C.media(a,bad),/baseline/);
});
test('icons: quantization respects existing palette, dimensions, fixed slot and shared palette',()=>{
  const colors=C.palette(original),icons=C.icons(original),a=icons[0],rgba=C.iconRGBA(original.subarray(a.offset,a.offset+a.length),colors),pixels=C.quantize(rgba,colors).data;
  assert.deepEqual(C.iconRGBA(pixels,colors),rgba);const result=C.compile(original,{timestamp,iconPixels:{0:pixels}});
  assert.deepEqual(result.data.subarray(0xF0B63,0xF0F63),new Uint8Array(original.subarray(0xF0B63,0xF0F63)));
  assert.throws(()=>C.compile(original,{timestamp,iconPixels:{0:new Uint8Array(1)}}),/icon/);
});
test('ZIP fallback: standard headers, UTF-8 filenames and known CRC32',()=>{
  const archive=Buffer.from(C.zip([{name:'test/é.txt',data:'123456789'}]));assert.equal(archive.readUInt32LE(0),0x04034B50);assert.equal(archive.readUInt32LE(14),0xCBF43926);assert.equal(archive.readUInt16LE(6),0x800);assert.equal(archive.readUInt32LE(archive.length-22),0x06054B50);assert.equal(archive.readUInt16LE(archive.length-14),1);
});
