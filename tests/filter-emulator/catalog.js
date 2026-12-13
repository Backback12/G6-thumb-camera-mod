'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {presets,patchImage,SHA256}=require('../tools/patch_g6.js'),G6=require('./model.js');
const original=fs.readFileSync(path.join(__dirname,'../original/backup1.bin'));
if (crypto.createHash('sha256').update(original).digest('hex') !== SHA256) throw Error('Original backup hash differs.');
const bookmarks = {
  '02/2':'Strong red', '02/4':'Blue-only noise', '02/5':'Red/blue swap', '03/1':'Posterization',
  '03/4':'Bright clipping', '04/6':'Blue-shadow noise', '05/4':'Sparse primary bands',
  '05/6':'Color remap A', '05/7':'Color remap B', '06/3':'Purple channel noise',
  '06/5':'Blue-shadow noise (confirmed repeat)', '06/11':'Primary-color palette (bookmark)',
  '07/5':'Blue posterized shadows', '07/8':'Warm cartoon palette (preferred bookmark)',
  '09/9':'Bold primary palette; edge bypass', '09/14':'White-edge overlay / noisy original'
};
const feedback09=[
  'Regular.', 'No noticeable difference from regular.',
  'Colored edges, medium noise; mostly white, with strong colors visible.',
  'Like 2 without noise; white areas appear brighter.', 'Like 3, but weaker lines disappear.',
  'Like 2 in grayscale.', 'Grayscale without kernel effects; bypass visible.',
  'Very similar to 6, slightly brighter.', 'Like 5; no clear difference.',
  'Bold primary colors pop, no edges. Explicit bookmark.',
  'Primary colors barely visible; no obvious kernel difference on the color bands.',
  'Like 2 with somewhat less noise; edges remain dark.',
  'Like 11 with more obvious edges and more noise; edges remain dark.',
  'Many more noisy pixels; softer edges, still colored.',
  'Cool: white edges/noise over a noisy version of the original image, with some color.',
  'Regular-looking image with lots of noise, no obvious edges.',
  'No recognizable blur; still looks like edge case 2.',
  'Horizontal lines more visible; rotating them toward vertical reduces the response.',
  'Opposite of 17: horizontal lines fade, vertical lines are more prominent.',
  'Faint primary colors remain despite both kernels being zero.',
  'Extremely noisy, no recognizable kernel effect.',
  'Like 19 with more color and faint edge lines.',
  'Very noisy, edges and colors visible; bright result, LUT identity hard to distinguish.',
  'Regular colors, no kernel effect.', 'Looks like 22; no clear difference.',
  'Expected posterization, edge bypass.',
  'Posterization plus lines in the spectrum; appears consistent with LUT followed by the spatial stage.'
];
const list=[];
for (const build of [1,2,3,4,5,6].flatMap(round=>presets(original,round))) {
  const b=patchImage(original,build.patches,original.readUInt32LE(0x14)+1), number=build.folder.slice(8,10);
  build.filters.slice(1).forEach((f,i)=>{
    const s=G6.defaults(),key=`${number}/${i+1}`;
    s.name=`${key} ${bookmarks[key] || f.label}`;
    function record(table,count,size){
      const ptr=b.readUInt32LE(table+4*(f.id-1));if(!ptr)return null;
      const offset=ptr>=0x06000000?ptr-0x06000000:ptr-0x02000000+0x2E00;
      if(offset<0||offset+count*size>b.length)throw Error('Record pointer outside source.');
      return Array.from({length:count},(_,j)=>b.readUIntLE(offset+j*size,size));
    }
    const matrix=record(0x81404,12,2),sat=record(0x814B4,17,1),color=record(0x81564,22,4);
    if(matrix){s.enabled.matrix=true;s.matrix=matrix.slice(0,9).map(v=>v&1023);s.offsets=matrix.slice(9).map(v=>v&127);}
    if(sat){s.enabled.saturation=true;s.saturation=sat;}
    if(color){s.enabled.color=true;s.color=color;}
    const lutIds={2:[2,0,2],3:[0,0,2],4:[0,2,2],5:[2,2,0],6:[1,1,1],7:[1,1,1],8:[1,1,2],9:[1,1,3],10:[1,1,4],11:[2,2,4],12:[2,2,1]}[f.id];
    if(lutIds){s.enabled.lut=true;s.lut=lutIds.map(index=>{const offset=[0x8E320,0x8E520,0x8E420,0x8E220,0x8E120][index];return [...b.subarray(offset,offset+256)];});}
    if(build.edge){
      const selector=b[0x813D8+f.id-1],off=build.edge.descriptors+(selector-1)*16,mode=b[off+3];if(selector<1||selector>26||![0,1].includes(mode))throw Error('Invalid 09 edge descriptor.');
      s.enabled.edge=mode===1;s.edgeBypass=mode===0;s.edgeControl=[...b.subarray(off,off+3)];
      s.kernels=[4,8].map(p=>{const pos=b.readUInt32LE(off+p)-0x06000000;if(pos<0||pos+25>b.length)throw Error('Kernel outside image.');return [...b.subarray(pos,pos+25)].map(v=>v&63);});
      s.preview.kernelModel=f.a==='zero'&&f.b!=='zero'?'bank-b':'bank-a';
    }
    list.push({key,bookmark:!!bookmarks[key],...(build.edge?{hardware:feedback09[i+1]}:{}),state:G6.validate(s)});
  });
}
const stock=G6.defaults();stock.name='Factory ID 1F (tone + grayscale)';stock.enabled.tone=stock.enabled.saturation=true;stock.saturation.fill(0);stock.tone=Array.from({length:256},(_,i)=>original.readUInt16LE(0x8DF20+2*i));
list.push({key:'stock/1F',bookmark:false,state:G6.validate(stock)});
const references=[['h63p','H63P',0x91B98],['h63s','H63S',0x922D8]].map(([key,label,base])=>{
  const matrix=Array.from({length:12},(_,i)=>original.readUInt16LE(base+0x39C+i*2)),kernels=[0x7F6A4,0x7F688].map(off=>[...original.subarray(off,off+25)]);
  const args=[0x72F,0x717,0x71F,0x727,0x737,0x73F].map(off=>original[base+off]);
  return {key,label:`Factory ${label} (known fields)`,note:`Original ${label} stored defaults, not live Normal. Matrix negatives use canonical low-10-bit values here; source u16 words are sign-extended. ? means unknown, not zero.`,
    values:{matrix:matrix.slice(0,9).map(v=>v&1023),offsets:matrix.slice(9).map(v=>v&127),color:Array.from({length:22},(_,i)=>original.readUInt32LE(base+0x6B4+i*4)),saturation:[...original.subarray(base+0x784,base+0x795)]},
    normalEdge:{args,...G6.normalEdge(kernels,args)}};
});
references.push({key:'fixed-edge',label:'Factory fixed edge (A perimeter / B zero)',note:'Original fixed-edge coefficients and controls; not the adaptive Normal path. Other fields are unknown in this reference.',values:{kernels:[0x81630,0x81614].map(off=>[...original.subarray(off,off+25)].map(v=>v&63)),edgeControl:[0,4,15]}});
module.exports={list,references};
