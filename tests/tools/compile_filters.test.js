'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {compile}=require('./compile_filters'),{run}=require('./verify_isp'),G6=require('../filter-emulator/model');
const {spawnSync}=require('node:child_process');
const original=fs.readFileSync(path.join(__dirname,'../original/backup1.bin'));
function fixture(work){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'g6-compile-')),states=[],source=Buffer.from(original);
  source.writeUInt32LE(164,0xA16CE+4);source.writeUInt32LE(128,0xA16CE+40); // 44-byte PCM header + 128 sample bytes
  try{for(let i=0;i<7;i++){const s=G6.defaults();s.name=`Filter ${i}`;s.enabled.matrix=i%2===0;s.enabled.saturation=i===2;s.enabled.color=i===3;s.enabled.lut=i!==5;s.color[4]=i;s.saturation.fill(16+i);s.lut=s.lut.map((a,c)=>a.map(v=>(v+i*37+c*13)&255));states.push(s);fs.writeFileSync(path.join(dir,`${i}.json`),JSON.stringify(s));}return work({dir,source,states,...compile(source,dir)});}finally{for(const name of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,name));fs.rmdirSync(dir);}
}
function machine(image,{freeSize=0x20000,freeChunks=1,block=0x02040000,otherAddress=0x02030000,loadSize=4608}={}){
  const memory=new Map(),registers=new Map(),base=0x02007BFC,used=0x02020000,free=used+32,spare=used+0x400;
  const store=(a,v,n=4)=>{for(let i=0;i<n;i++)memory.set(a+i,v>>>(i*8)&255);};
  const word=a=>((memory.get(a)||0)|((memory.get(a+1)||0)<<8)|((memory.get(a+2)||0)<<16)|((memory.get(a+3)||0)<<24))>>>0;
  store(0x0200A380,used);store(0x0200A384,free);store(0x0200A37C,spare);
  store(0x1238,1,1);store(0x123A,255,1);
  store(used,1);store(used+4,otherAddress);store(used+8,4096);
  for(let i=0;i<freeChunks;i++){const n=free+i*32;store(n+4,block+i*0x4000);store(n+8,freeSize);store(n+12,i?n-32:0);store(n+16,i+1<freeChunks?n+32:0);}
  for(let i=0;i<4096;i++)store(otherAddress+i,0xA5,1);
  let loads=0,booting=true;
  const hookRead=({r,store:put})=>{if(!booting&&r[5]===loadSize){loads++;const node=word(0x0200A380),start=word(node+4);assert.equal(word(node),1);assert(r[4]>=start&&r[4]+r[5]<=start+word(node+8));}
    for(let i=0;i<r[5];i++)put(r[4]+i,image[r[3]+i],1);for(let i=3;i<=8;i++)r[i]=0xDEADBEEF;r[11]=0xBADF00D;
  };
  // Original boot LUT initializer; no custom startup hooks or fixed-bank expansion.
  run(0x168BC,()=>{},{image,memory,registers,hooks:{[0xFC000C08]:hookRead}});
  booting=false;
  const hooks={ [0xFA000A7C]:({r})=>r[11]=0,[0xFA000AB4]:()=>{},[0xFC000C08]:hookRead,[0xFA000EC8]:({r,rb,store:put})=>{for(let i=0;i<r[5];i++)put(r[3]+i,rb(r[4]+i),1);} };
  const apply=id=>run(0x59478,({r,store:put,spr})=>{r[3]=id;put(0x0201089C,base);spr.set(0xB008,0);},{image,memory,registers,hooks});
  const checkHeap=()=>{assert.equal(word(0x0200A380),used);assert.equal(word(used),1);assert.equal(word(used+4),otherAddress);assert.equal(word(used+8),4096);for(let i=0;i<4096;i++)assert.equal(memory.get(otherAddress+i),0xA5);const blocks=[];for(let n=word(0x0200A384);n;n=word(n+16)){assert(blocks.length<freeChunks);blocks.push([word(n+4),word(n+8)]);}assert.deepEqual(blocks.sort((a,b)=>a[0]-b[0]),Array.from({length:freeChunks},(_,i)=>[block+i*0x4000,freeSize]));};
  return {apply,checkHeap,get loads(){return loads;},word};
}
test('all 18 LUTs: actual malloc/free, full ISP writers, persistent heap and unrelated allocation',()=>fixture(({data:image,states,filters,storage})=>{
  assert.equal(storage.channelTables,18);assert.equal(storage.bankBytes,4608);assert(storage.codeBytes<=272);
  const m=machine(image);let expectedLoads=0;
  for(let round=0;round<5;round++)for(const i of [-1,0,1,2,3,4,5,6,5,4,3,2,1,0,-1]){
    const result=m.apply(i<0?0:filters[i].id);if(i>=0&&states[i].enabled.lut)expectedLoads++;
    for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,n)=>result.rb(0x84600+c*512+n)),i>=0&&states[i].enabled.lut?states[i].lut[c]:Array.from({length:256},(_,n)=>n));
    m.checkHeap();
  }
  assert.equal(m.loads,expectedLoads); // no leaked bank or persistent pointer needing reset
  for(let i=-1;i<7;i++)for(const direction of [0,1,2]){let selected;const expected=direction===0?-1:direction===1?(i===6?-1:i+1):(i===-1?6:i-1);const result=run(0x398E4,({r,store})=>{r[3]=direction;store(0x02012508,i);},{image,hooks:{[0xA9D8]:({r})=>selected=r[5]}});assert.equal(result.rw(0x02012508)|0,expected);assert.equal(selected,expected<0?0:filters[expected].id);}
}));
test('Normal, matrix-only and cached selections skip heap LUT loading',()=>fixture(({data:image,filters})=>{
  const m=machine(image);m.apply(0);m.apply(filters[5].id);assert.equal(m.loads,0);m.apply(filters[0].id);assert.equal(m.loads,1);for(let i=0;i<4;i++)m.apply(filters[0].id);assert.equal(m.loads,1);m.checkHeap();
}));
test('insufficient/fragmented heap returns to stock LUT without overwriting other memory',()=>fixture(({data:image,filters})=>{
  const m=machine(image,{freeSize:1024,freeChunks:8}),result=m.apply(filters[0].id);assert.equal(m.loads,0);m.checkHeap();
  for(let c=0;c<3;c++)assert.deepEqual(Array.from({length:256},(_,n)=>result.rb(0x84600+c*512+n)),Array.from({length:256},(_,n)=>n));
}));
test('rejects an allocation outside configured main RAM before copying',()=>fixture(({data:image,filters})=>{
  const m=machine(image,{block:0x02300000});m.apply(filters[0].id);assert.equal(m.loads,0);m.checkHeap();
}));
test('in-place change allowlist, unchanged boot/updater/library/tail, bounded existing WAV capacity',()=>fixture(({data:image,source,storage,patches})=>{
  assert(image.subarray(0,0xA600).equals(source.subarray(0,0xA600)));
  assert(image.subarray(0xF1200).equals(source.subarray(0xF1200)));
  assert(image.subarray(0x8DD20,0x8E620).equals(source.subarray(0x8DD20,0x8E620)));
  assert(image.subarray(storage.wavOffset,storage.wavRiffEnd).equals(source.subarray(storage.wavOffset,storage.wavRiffEnd)));
  assert(storage.bankOffset>=storage.wavRiffEnd&&storage.bankOffset+storage.bankBytes<=storage.wavCapacityEnd);
  const allowed=[[0x5962C,0x5973C],[0x39940,0x39944],[0x39968,0x3996C],[0x7C504,0x7C51E],[0x813D8,0x81774],[storage.bankOffset,storage.bankOffset+4608]];
  for(let i=0;i<image.length;i++)if(image[i]!==source[i])assert(allowed.some(([lo,hi])=>i>=lo&&i<hi),`Unexpected patch ${i.toString(16)}`);
  assert(patches.every(p=>p.offset>=0xA600&&p.offset+p.length<=0xF1200));
}));
test('rejects original-length WAV instead of allocating source tables in trailing FF',()=>fixture(({dir})=>assert.throws(()=>compile(original,dir),/insufficient unused capacity/)));
test('v0.1 executable appendage is rejected by the instruction-region policy',()=>{
  const image=Buffer.from(original);image.writeUInt32LE(((0xF1200-0x5962C)/4)&0x3FFFFFF,0x5962C);
  assert.throws(()=>run(0x5962C,()=>{},{image}),/outside original application region/);
});
test('explicit edge bypass is rejected rather than silently exported as Normal edge',()=>fixture(({dir,source})=>{
  const s=G6.defaults();s.edgeBypass=true;fs.writeFileSync(path.join(dir,'0.json'),JSON.stringify(s));assert.throws(()=>compile(source,dir),/bypass/);
}));

const root=path.resolve(__dirname,'../..');
function pythonProject(work){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'g6-python-compile-')),filters=path.join(dir,'filters');
  fs.mkdirSync(filters);
  const save=(name,state)=>fs.writeFileSync(path.join(filters,name),JSON.stringify(G6.compact(state)));
  const invoke=(input='')=>spawnSync(process.env.G6_PYTHON||'python',['-B',path.join(root,'compile.py'),dir],{input,encoding:'utf8'});
  const output=path.join(dir,'hx330x_sdk.bin');
  try{work({dir,filters,save,invoke,output});}
  finally{fs.rmSync(dir,{recursive:true});}
}
const lutAt=(result,channel)=>Array.from({length:256},(_,i)=>result.rb(0x84600+channel*512+i));
const pythonStates=()=>{
  const states=Array.from({length:4},()=>G6.defaults());
  const [stock,extra,bypass,baseline]=states;
  stock.enabled.lut=extra.enabled.lut=bypass.enabled.lut=true;
  stock.lut=stock.lut.map((a,c)=>a.map(v=>(v+13*(c+1))&255));
  extra.lut=[stock.lut[2],...extra.lut.slice(1).map((a,c)=>a.map(v=>(v+13*(c+4))&255))];
  stock.enabled.edge=extra.enabled.edge=true;
  extra.kernels=[G6.kernelTemplates().find(t=>t.key==='stock').values,G6.kernelTemplates().find(t=>t.key==='sobelX').values];
  extra.edgeControl=[20,7,10];
  bypass.edgeBypass=true;
  return states;
};

test('Python compiler splits extra LUTs across shortened media slots and applies all stage combinations',()=>pythonProject(({dir,save,invoke,output})=>{
  const states=pythonStates(),files=['stock.json','extra.json','bypass.json','baseline.json'];
  files.forEach((name,i)=>save(name,states[i]));
  fs.writeFileSync(path.join(dir,'project.json'),JSON.stringify({filters:files}));
  const audio=path.join(dir,'audio');
  fs.mkdirSync(audio);
  // Each prepared WAV has room for exactly one aligned channel table.
  const gaps=[[0x9E070,0xA16CE,'00001264.wav'],[0xA16CE,0xB28A6,'00001291.wav']].map(([start,end,name])=>{
    const free=(end-256)&~63,length=free-start;
    const wav=Buffer.from(original.subarray(start,free));
    wav.writeUInt32LE(length-8,4);wav.writeUInt32LE(length-44,40);
    fs.writeFileSync(path.join(audio,name),wav);
    return {start,free,end,wav,name};
  });
  // The first four unique non-identity curves occupy stock slots. The two
  // additional curves fit one each in the two shortened WAV resources.
  states[2].lut=[...states[2].lut.slice(0,2),states[2].lut[2].map(v=>(v+111)&255)];
  save(files[2],states[2]);
  const build=invoke();
  assert.ifError(build.error);assert.equal(build.status,0,build.stdout+build.stderr);
  for(const {name}of gaps)assert.match(build.stdout,new RegExp(`1 channel table\\(s\\), 256 bytes after ${name}`));
  const image=fs.readFileSync(output),m=machine(image,{loadSize:256}),ids=[...image.subarray(0x7C504,0x7C508)];
  for(const {start,free,end,wav}of gaps){
    assert(image.subarray(start,free).equals(wav));
    assert(image.subarray(free+256,end).equals(original.subarray(free+256,end)));
  }
  assert.deepEqual(image.subarray(gaps[1].free,gaps[1].free+256),Buffer.from(states[1].lut[2]));
  assert.deepEqual(image.subarray(gaps[0].free,gaps[0].free+256),Buffer.from(states[2].lut[2]));
  for(const i of [0,1,2,3,2,1,0,-1]){
    const result=m.apply(i<0?0:ids[i]),state=states[i]??G6.defaults();
    for(let c=0;c<3;c++)assert.deepEqual(lutAt(result,c),state.lut[c]);
    assert.equal(result.r[1],0x02100000);
    if(state.enabled.edge){
      const bits=G6.registers(state);
      assert.equal(result.spr.get(0xB100)&65535,Number(bits['B100[15:0]']));
      for(let register=0xB104;register<=0xB128;register+=4)assert.equal(result.spr.get(register),Number(bits[register.toString(16).toUpperCase()]));
      assert(result.spr.get(0xB004)&0x800);
    }
    if(state.edgeBypass)assert.equal(result.spr.get(0xB004)&0x800,0);
    m.checkHeap();
  }
  assert.equal(m.loads,12);
  for(const options of [{freeSize:512},{block:0x02300000}]){
    const failed=machine(image,{...options,loadSize:256}),result=failed.apply(ids[1]);
    assert.equal(failed.loads,0);
    assert.deepEqual(lutAt(result,0),G6.defaults().lut[0]);
    assert.equal(result.spr.get(0xB100)&65535,Number(G6.registers(states[1])['B100[15:0]']));
    assert(result.spr.get(0xB004)&0x800);
    failed.checkHeap();
  }
  const allowed=[[20,24],[0x39940,0x39944],[0x39968,0x3996C],[0x5962C,0x5973C],[0x59A1C,0x59A94],[0x7C504,0x7C51E],[0x813D8,0x81774],[0x8DF20,0x8DF60],[0x8E120,0x8E420],[0x8E520,0x8E620],...gaps.map(({start,free})=>[start,free+256])];
  assert.equal(image.length,original.length-1);
  for(let i=0;i<image.length;i++)if(image[i]!==original[i])assert(allowed.some(([start,end])=>i>=start&&i<end),`Unexpected patch ${i.toString(16)}`);
}));

test('Python compiler keeps stock-only filters with full-size media and handles extra capacity failures atomically',()=>pythonProject(({dir,save,invoke,output})=>{
  const [stock,extra,bypass,baseline]=pythonStates();
  for(const [name,state]of Object.entries({stock,extra,bypass,baseline}))save(`${name}.json`,state);
  fs.writeFileSync(path.join(dir,'project.json'),JSON.stringify({filters:['stock.json','extra.json','bypass.json','baseline.json']}));
  for(const [folder,name]of [['wav','00001291.wav'],['jpg','00001565.jpg']]){
    fs.copyFileSync(path.join(root,'extracted',folder,name),path.join(dir,name));
  }
  const accepted=invoke('y\n');
  assert.ifError(accepted.error);assert.equal(accepted.status,0,accepted.stdout+accepted.stderr);
  assert.match(accepted.stderr,/extra LUT needs 256 bytes/);
  assert.match(accepted.stdout,/Skipped \(1\): filters\/extra.json/);
  const saved=fs.readFileSync(output),m=machine(saved),ids=[...saved.subarray(0x7C504,0x7C507)];
  assert.equal(saved[0x7C507],0);
  for(const [index,state]of [stock,bypass,baseline].entries()){
    const result=m.apply(ids[index]);
    for(let c=0;c<3;c++)assert.deepEqual(lutAt(result,c),state.lut[c]);
  }
  assert.equal(m.loads,0);
  const cancelled=invoke('n\n');
  assert.equal(cancelled.status,1);
  assert(fs.readFileSync(output).equals(saved));
}));
