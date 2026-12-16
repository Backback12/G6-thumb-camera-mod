'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),G6=require('./model');
const source=fs.readFileSync(path.join(__dirname,'../original/backup1.bin'));
const pixel=(s,v)=>[...G6.process(Uint8ClampedArray.of(v,v,v,123),1,1,s)];
test('coefficient templates match all effective build-09 records without sharing mutable arrays',()=>{
  const {build}=require('../tools/edge_probes'),r=build(source),templates=G6.kernelTemplates();
  for(const t of templates){assert.deepEqual(t.values,r.edge.values[t.key].map(v=>v&63));assert.equal(t.values.length,25);assert(t.values.every(v=>v>=0&&v<=63));}
  templates[0].values[0]=31;assert.equal(G6.kernelTemplates()[0].values[0],0);
});
test('baseline, explicit bypass and fixed edge survive JSON without conflating their gate requests',()=>{
  const s=G6.defaults();assert.deepEqual(G6.edgeRequest(s),{mode:'baseline',profileMode:null,gate:null});
  s.edgeBypass=true;for(const value of [s,G6.compact(s)])assert.deepEqual(G6.validate(JSON.parse(JSON.stringify(value))),s);
  assert.equal(G6.edgeRequest(s).gate,0);assert.deepEqual(pixel(s,50),[50,50,50,123]);
  s.enabled.edge=true;assert.throws(()=>G6.validate(s),/both/);s.edgeBypass=false;assert.equal(G6.edgeRequest(s).gate,1);
  const old=G6.defaults();delete old.edgeBypass;delete old.preview.kernelModel;delete old.preview.kernelAxes;assert.equal(G6.validate(old).edgeBypass,false);
  assert.equal(G6.validate(old).preview.kernelModel,'bank-a');
});
test('bank inspection remains separate; legacy summed response is opt-in, alpha unchanged',()=>{
  const s=G6.defaults();s.enabled.edge=true;s.kernels[0][12]=1;s.kernels[1][12]=2;s.preview.kernelBias=0;
  assert.deepEqual(pixel(s,30),[30,30,30,123]);s.preview.kernelModel='bank-b';assert.deepEqual(pixel(s,30),[60,60,60,123]);
  s.preview.kernelModel='sum';assert.deepEqual(pixel(s,30),[90,90,90,123]);s.preview.kernelModel='none';assert.deepEqual(pixel(s,30),[30,30,30,123]);
  assert.deepEqual(G6.validate(G6.compact(s)),s);s.preview.kernelModel='camera-exact';assert.throws(()=>G6.validate(s),/kernelModel/);
});
test('inspection axis transpose changes sampling only, not stored coefficients or register bits',()=>{
  const s=G6.defaults();s.enabled.edge=true;s.kernels[0][13]=1;s.preview.kernelBias=0;
  const input=new Uint8ClampedArray(36);for(let y=0;y<3;y++)for(let x=0;x<3;x++)input.set([x*10+y*40,x*10+y*40,x*10+y*40,255],4*(y*3+x));
  const before=G6.records(s),bits=G6.registers(s);assert.equal(G6.process(input,3,3,s)[16],60);
  s.preview.kernelAxes='transpose';assert.equal(G6.process(input,3,3,s)[16],90);assert.deepEqual(G6.records(s),before);assert.deepEqual(G6.registers(s),bits);
});
test('working preview puts LUT before bank inspection; changing order does not change firmware records',()=>{
  const s=G6.defaults();s.enabled.edge=s.enabled.lut=true;s.kernels[0][12]=2;s.preview.kernelBias=0;s.lut=s.lut.map(a=>a.map(v=>Math.floor(v/64)*85));
  const records=G6.records(s);assert.equal(pixel(s,50)[0],0);s.preview.order=['matrix','color','saturation','edge','tone','lut'];assert.equal(pixel(s,50)[0],85);assert.deepEqual(G6.records(s),records);
});
test('all 09 presets decode the shipped descriptors/LUTs and keep bypass and hardware observations',()=>{
  const {list}=require('./catalog'),b=fs.readFileSync(path.join(__dirname,'../binaries/filters-09-convolution/hx330x_sdk.bin')),items=list.filter(p=>p.key.startsWith('09/'));
  assert.equal(items.length,26);for(const p of items){const n=Number(p.key.slice(3)),id=b[0x7C504+n-1],selector=b[0x813D8+id-1],off=0x8DF20+(selector-1)*16,s=p.state;
    assert.equal(s.edgeBypass,b[off+3]===0);assert.equal(s.enabled.edge,b[off+3]===1);assert.deepEqual(s.edgeControl,[...b.subarray(off,off+3)]);
    for(let bank=0;bank<2;bank++){const ptr=b.readUInt32LE(off+4+bank*4)-0x06000000;assert.deepEqual(s.kernels[bank],[...b.subarray(ptr,ptr+25)].map(v=>v&63));}
    assert.equal(typeof p.hardware,'string');assert.deepEqual(G6.validate(G6.compact(s)),s);
    if(n>=23)assert(s.enabled.lut);if(n===25||n===26)assert.deepEqual(s.lut[0],Array.from({length:256},(_,x)=>Math.floor(x/64)*85));
  }
  assert(items.find(p=>p.key==='09/9').bookmark);assert(items.find(p=>p.key==='09/14').bookmark);
});
test('build 11 observations and bank B bookmarks match their shipped records',()=>{
  const {list}=require('./catalog');
  const b=fs.readFileSync(path.join(__dirname,'../binaries/filters-11-lut-edge-order/hx330x_sdk.bin'));
  const items=list.filter(p=>p.key.startsWith('11/'));
  assert.equal(items.length,20);
  for(const [i,p] of items.entries()){
    const id=b[0x7C504+i],selector=b[0x813D8+id-1],off=0x8DF20+(selector-1)*16;
    assert(p.hardware);
    assert.equal(p.hardwareSource,'camera observations');
    assert.equal(p.state.edgeBypass,b[off+3]===0);
    assert.deepEqual(p.state.edgeControl,[...b.subarray(off,off+3)]);
    for(let bank=0;bank<2;bank++){
      const start=b.readUInt32LE(off+4+bank*4)-0x06000000;
      assert.deepEqual(p.state.kernels[bank],[...b.subarray(start,start+25)].map(v=>v&63));
    }
    for(let channel=0;channel<3;channel++){
      const start=[0x8E320,0x8E520,0x8E420,0x8E220,0x8E120][b[off+12+channel]];
      assert.deepEqual(p.state.lut[channel],[...b.subarray(start,start+256)]);
    }
  }
  for(const position of [3,18]){
    const p=items[position-1];
    assert(p.bookmark);
    assert.equal(p.state.preview.kernelModel,'bank-b');
    assert(p.state.kernels[0].every(v=>v===0));
    assert(p.state.kernels[1].some(v=>v!==0));
  }
});
test('the Image quality menu selects packed megapixel dimensions, independently of filter records',()=>{
  const {run}=require('../tools/verify_isp');assert.equal(source.readUInt32LE(0x9434),0x18);assert.equal(source.readUInt32LE(0x943C),0x81000060);assert.equal(source.readUInt32LE(0x9444),0x020069A0);
  assert.deepEqual(Array.from({length:6},(_,i)=>source.readUInt32LE(0x97A4+i*8)&0xFFFFFF),[0x77,0x76,0x75,0x74,0x73,0x72]);
  for(const [textId,width,height]of [[0x77,1280,720],[0x75,2560,1440]]){const result=run(0x49854,({r,store})=>{r[3]=0x18;store(0x02010498+0x18*4,0x81000000+textId);});assert.equal(result.r[11]>>>16,width);assert.equal(result.r[11]&65535,height);}
});
