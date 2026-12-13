// Build 09: fixed-edge calibration in existing application code/data only.
'use strict';
const crypto=require('node:crypto');
const SOURCE='278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184';
const ROM=0x06000000;
const START=0x59A1C,END=0x59A94,DESCRIPTORS=0x8DF20;
function build(source,{cycle}={}){
  if(crypto.createHash('sha256').update(source).digest('hex')!==SOURCE)throw Error('Build 09 requires the original backup.');
  cycle=cycle||require('./patch_g6').cycle;
  const patches=[],u32=v=>{const b=Buffer.alloc(4);b.writeUInt32LE(v>>>0);return b;};
  const add=(offset,data,note)=>{data=Buffer.from(data);if(offset<0xA600||offset+data.length>0xF1200||patches.some(p=>offset<p.offset+p.data.length&&offset+data.length>p.offset))throw Error('Unsafe/overlapping edge patch.');patches.push({offset,data,expect:source.subarray(offset,offset+data.length),note});};
  let next=0x8164C;
  const record=(bytes,note)=>{next=(next+3)&~3;const off=next;next+=bytes.length;if(next>0x8177E)throw Error('Edge records exceed inactive parameters.');add(off,bytes,note);return off;};
  const zero=0x81614,stock=0x81630,values={zero:[...source.subarray(zero,zero+25)],stock:[...source.subarray(stock,stock+25)]};
  const kernels={zero,stock},center=value=>{const a=Array(25).fill(0);a[12]=value;return a;};
  const embed=rows=>{const a=Array(25).fill(0);rows.flat().forEach((v,i)=>a[(1+Math.floor(i/3))*5+1+i%3]=v&63);return a;};
  const zeroSum=values.stock.slice();zeroSum[12]=0xF0;
  for(const [name,data]of [['zeroSum',zeroSum],['center1',center(1)],['center16',center(16)],
    ['box',embed([[1,2,1],[2,4,2],[1,2,1]])],['sobelX',embed([[-1,0,1],[-2,0,2],[-1,0,1]])],['sobelY',embed([[-1,-2,-1],[0,0,0],[1,2,1]])]]){
    values[name]=data;kernels[name]=record(data,`${name}: 25 kernel bytes`);
  }
  const saturation=record(Buffer.alloc(17),'grayscale saturation strength = 0');
  const color=Buffer.from(source.subarray(0xA3D8,0xA430));for(let i=0;i<4;i++)color.writeUInt32LE(i===1?64:128,4*i);
  const colorOffset=record(color,'primary-palette word 1 = 64; words 0/2/3 = 128');
  const tests=[];
  const probe=(label,detail,options={})=>tests.push({label,detail,mode:1,a:'stock',b:'zero',control:[0,4,15],matrix:0,saturation:0,color:0,lut:'baseline',...options});
  probe('Requested edge bypass','Compare with Normal and 2: edge mode 0 / B004 bit 11 clear; baseline sharpening is NOT the bypass control.',{mode:0});
  probe('Factory colored edges; T=0','Reference for fixed kernels and controls: stock A, zero B, T/U/V = 0/4/15.');
  probe('Factory colored edges; T=20','Compare with 2/4: does weak detail/noise disappear, or does brightness/gain change?',{control:[20,4,15]});
  probe('Factory colored edges; T=40','Compare with 2/3; reproduces the formerly unobserved factory 2C configuration.',{control:[40,4,15]});
  probe('Grayscale matrix + edge','Compare with 6/2: original factory-style matrix and edge coexist.',{matrix:0x8177E});
  probe('Grayscale matrix; edge bypass','Matched matrix-only control for 5.',{mode:0,matrix:0x8177E});
  probe('Zero saturation; edge bypass','Matched saturation-only control for 8; compare brightness with matrix grayscale 6.',{mode:0,saturation});
  probe('Zero saturation + edge','Compare with 7/2/5: combine the 17-byte stage with fixed edge.',{saturation});
  probe('Primary-palette color; edge bypass','Word 1 = 64; matched 88-byte-only control for 10 (06/11-like recipe).',{mode:0,color:colorOffset});
  probe('Primary-palette color + edge','Compare with 9/2: do the primary bands remain with spatial outlines?',{color:colorOffset});
  probe('A center-only +1','All other taps and bank B zero; tests direct contribution/normalization, NOT a proven identity.',{a:'center1'});
  probe('A center-only +16','Compare with 11: does center gain scale, clip, invert, or behave as a residual?',{a:'center16'});
  probe('Perimeter kernel; center -16','Only stock center EF -> F0 changes (low six bits 47 -> 48). Signed sum becomes 0 versus -1 in 2.',{a:'zeroSum'});
  probe('Stock kernel in B only','Compare with 2: zero A, stock B. Tests whether the two banks have the same role.',{a:'zero',b:'stock'});
  probe('Stock kernel in both banks','Compare with 2/14: test combination versus replacement, without assuming serial convolution.',{b:'stock'});
  probe('3x3 weighted box in A; sum 16','Blur candidate only: 1-2-1 / 2-4-2 / 1-2-1, zero B. ASIC normalization is unknown.',{a:'box'});
  probe('Sobel X in A','Look at vertical versus horizontal edges; signed -1/-2 encoding is a hypothesis about the ASIC.',{a:'sobelX'});
  probe('Sobel Y in A','Compare with 17 using the same lines/text; kernel axes should swap if the spatial interpretation holds.',{a:'sobelY'});
  probe('Both kernels zero; stage enabled','Compare with requested bypass 1 and stock 2: output may be blank, residual/pass-through, or something else.',{a:'zero',b:'zero'});
  probe('Stock edge; U=0','Compare with 2 (U=4): vary only the 3-bit B100[9:7] field.',{control:[0,0,15]});
  probe('Identity LUT + edge; U=7','Compare with 24 (U=4), not adaptive Normal: same identity LUT contents, maximum 3-bit U.',{id:4,lut:'identity',control:[0,7,15]});
  probe('Identity LUT + edge; V=0','Compare with 24 (V=15): vary only B100[3:0], same identity LUT contents.',{id:5,lut:'identity',control:[0,4,0]});
  probe('Identity LUT; edge bypass','Matched fixed-LUT control for 24/25; L0 and L2 are both identity in this build.',{id:2,lut:'identity',mode:0});
  probe('Identity LUT + stock edge','Matched edge control for 21/22/26; compare with 23 for requested edge on/off.',{id:3,lut:'identity'});
  probe('Four-level RGB LUT; edge bypass','Matched LUT-only control for 26; compare with identity 23.',{id:6,lut:'poster',mode:0});
  probe('Four-level RGB LUT + stock edge','Compare 23/24/25/26. Are outlines spatial while interiors remain posterized?',{id:7,lut:'poster'});
  const plain=[...Array.from({length:20},(_,i)=>0x19+i).filter(id=>id!==0x1F),1];
  let plainIndex=0;tests.forEach((t,i)=>{t.id=t.id||plain[plainIndex++];t.selector=i+1;});
  if(plainIndex!==20||tests.length!==26||new Set(tests.map(t=>t.id)).size!==26)throw Error('Invalid probe ID allocation.');
  const descriptors=Buffer.alloc(tests.length*16);
  for(const t of tests){const off=(t.selector-1)*16;descriptors.set([...t.control,t.mode],off);descriptors.writeUInt32LE(ROM+kernels[t.a],off+4);descriptors.writeUInt32LE(ROM+kernels[t.b],off+8);
    for(const [key,table]of [['matrix',0x81404],['saturation',0x814B4],['color',0x81564]])add(table+4*(t.id-1),u32(t[key]?ROM+t[key]:0),`${t.label}: ${key} pointer`);
    add(0x813D8+t.id-1,[t.selector],`${t.label}: unique edge selector`);
  }
  add(DESCRIPTORS,descriptors,'26 fixed-edge descriptors in unused ID-1F tone source');
  add(0x8E320,Array.from({length:256},(_,x)=>x),'L0 identity for matched LUT controls');
  add(0x8E520,Array.from({length:256},(_,x)=>Math.floor(x/64)*85),'L1 four-level RGB posterization');
  const code=edgeDispatch(source,tests.length);
  add(START,code.bytes,'in-place descriptor edge dispatch; original writer and Normal path retained');
  for(const p of cycle(source,tests.map(t=>t.id)))add(p.offset,p.data,p.note);
  return {folder:'filters-09-convolution',title:'Convolution, controls and stage combinations',
    summary:'Normal + 26 probes. Explicit requested bypass, factory edges, two-bank/center/spatial kernels, control fields and matched matrix/saturation/color/LUT combinations. Pixel arithmetic and stage order remain hardware questions.',
    filters:[{id:0,label:'Normal',detail:'Original sensor/mode-dependent processing, including its normal edge path.'},...tests],patches,
    edge:{codeStart:START,codeEnd:END,codeBytes:code.used,descriptors:DESCRIPTORS,descriptorBytes:descriptors.length,recordsStart:0x8164C,recordsEnd:next,kernels,values,saturation,colorOffset}};
}
function edgeDispatch(source,count){
  // Replace only the old nonzero-selector edge dispatch. Normal at 59A94 is untouched.
  const words=[],fixups=[];
  const emit=w=>words.push(w>>>0),imm=(op,d,a,v)=>emit((op<<26)|(d<<21)|(a<<16)|(v&65535));
  const jump=(op,target)=>{fixups.push([words.length,op,target]);emit(0);};
  const load=(r,v)=>{imm(6,r,0,v>>>16);imm(0x2A,r,r,v);};
  const alu=(d,a,b,fn)=>emit((0x38<<26)|(d<<21)|(a<<16)|(b<<11)|fn);
  const sw=(a,b,v)=>emit((0x35<<26)|((v&0xF800)<<10)|(a<<16)|(b<<11)|(v&0x7FF));
  imm(0x2F,2,2,count);jump(4,END); // invalid selector: original Normal restore
  imm(0x27,2,2,-1);imm(0x2E,2,2,4);load(8,ROM+DESCRIPTORS);alu(2,2,8,0);
  imm(0x23,3,2,0);imm(0x23,4,2,1);imm(0x23,5,2,2);imm(0x21,6,2,4);imm(0x21,7,2,8);jump(1,0x4E6AC);
  imm(0x21,3,18,0);load(6,0xFF3FFFFF);imm(0x21,5,3,0x144);alu(5,5,6,3);
  imm(0x23,4,2,3);imm(0x2E,6,4,22);alu(5,5,6,4);sw(3,5,0x144);imm(0x27,3,0,22);jump(0,0x59AF8);
  for(const [i,op,target]of fixups)words[i]=((op<<26)|(((target-START-i*4)/4)&0x3FFFFFF))>>>0;
  if(words.length*4>END-START||source.readUInt32LE(START)!==0x84720000||source.readUInt32LE(END)!==0x84520000)throw Error('Edge dispatch layout differs.');
  const code=Buffer.alloc(END-START);for(let i=0;i<code.length;i+=4)code.writeUInt32LE(words[i/4]??0x15000000,i);
  return {offset:START,bytes:code,used:words.length*4};
}
function guide(recipe,timestamp,sha){
  return `# filters-09-convolution\n\nUnix timestamp: **${timestamp}** (${new Date(timestamp*1000).toISOString()}).\nFile: **hx330x_sdk.bin**, 1,048,575 bytes; SHA-256 \`${sha}\`.\nOriginal backup: \`${SOURCE}\`. Hardware feedback: live view and saved photos agree; video is untested. 09/9 and 09/14 are bookmarked. Center-only and weighted-box recipes still give edges, and zero banks retain faint color; ordinary A+B convolution does not reproduce this ISP. T suppresses noise/weak lines. Exact scale, bank combination, U/V and physical order remain unresolved. Full feedback: [research](../../FILTERS_Plan.md#hardware-feedback-build-09).\n\nNormal + 26 probes. Start at startup Normal (0); short Down advances, Up reverses; the 27th Down returns to Normal. The startup frame is not the explicit bypass control: Normal has its own sharpening path.\n\nUse one fixed scene with text, vertical/horizontal lines, colored objects, flat gray and dark areas. Keep lighting/settings fixed and allow exposure to settle. A dark/flat image can be a valid kernel result. Rough descriptions by position are sufficient.\n\n- **First:** 1/2/3/4 for bypass and factory controls; 23/24/25/26 for matched identity/posterized LUT + edge.\n- **Spatial response:** 11/12 center gain; 13 zero signed-sum candidate; 16 weighted-box candidate; 17/18 directional Sobel candidates. Blur/identity/sign/normalization are hypotheses, not promises.\n- **Two banks:** 2/14/15/19 (A only / B only / both / neither, stage requested on). They are not known to be two serial filters.\n- **Other stages:** 5/6 matrix, 7/8 saturation, 9/10 primary-palette controls.\n- **Unknown controls:** 20 versus 2 (U=0/4); 21 versus 24 (U=7/4); 22 versus 24 (V=0/15). The latter pairs use identical fixed identity LUT contents; do not compare them only with adaptive Normal.\n\nPlease note whether the effect follows edge orientation, changes flat regions or black/white, creates halos/noise, and agrees between live view and saved photos. If practical, try a short video at 2, 16 and 26, then switch photo/video modes and restart; report any changed behavior or slowdown. A comparison photo of the same scene at 23/24/25/26 would help distinguish stacking/order. Physical ISP order still cannot be inferred from CPU write order alone.\n\n| Position | ID | Probe | Compare / question |\n| ---: | --- | --- | --- |\n${recipe.filters.map((f,i)=>`| ${i} | ${f.id.toString(16).toUpperCase().padStart(2,'0')} | ${f.label} | ${f.detail} |`).join('\n')}\n\n## What changed\n\nOnly the existing nonzero-edge dispatch at **59A1C..59A93** is replaced: 96 bytes of instructions plus 24 bytes NOP padding, within its original 120 bytes. It selects per-position kernel/control descriptors, calls original **4E6AC**, then original stage gate **4ED54**. Original active-ISP/changed-ID guards, Normal path, frame synchronization and LUT dispatcher remain.\n\n- 26 selectors/descriptors: **8DF20..8E0BF**, replacing part of unused special-ID-1F tone source; 1F is not selected.\n- Six 25-byte kernels, 17-byte grayscale saturation, 88-byte color record: **8164C..8175F**. Original zero/stock edge kernels and grayscale matrix remain.\n- **L0 (8E320)** becomes identity; **L1 (8E520)** becomes four-level 0/85/170/255. Original L2 identity, L3/L4 and the normal/adaptive templates remain. Uses the same five loaded + two generated RAM slots, no new heap or RAM bank.\n- Selected pointer/edge entries and existing 26-entry cycle/wrap values are replaced. Current full LE timestamp at 14..17; exactly the final FF byte removed.\n\nOriginal media/icons, Normal edge templates, boot/update code and trailing FF region remain intact. No WAV-gap storage and no executable appendage. This is a test-specific loader, not a change to the production/compiler UI's unsupported edge/tone export.\n\nT/U/V mean B100 fields **[15:10]/[9:7]/[3:0]**; their image equations remain unknown. Fixed writer clears **[6:4]**. Requested bypass uses profile edge mode 0 and clears **B004[11]**; this hardware response is part of the test. A NULL kernel pointer restores a Normal template, so the test instead passes a real pointer to an all-zero kernel where needed. Signed 6-bit coefficients and all blur/edge names describe test intentions.\n\nRebuild: \`node tests/tools/patch_g6.js --tests --round 6 --force --min-timestamp LAST_INSTALLED_UNIX\`.\nValidation: \`node --test tests/tools/edge_probes.test.js\`. Includes the original driver with all five stages together, all 26 configurations, cold starts, reverse cycling, guards, gate/bit packing, previous-binary reconstruction and independent byte allowlists. ROM-copy/flash-read/IRQ services are substituted; ISP pixels and real mode/recording behavior are not emulated.\n\n[Findings](../../FILTERS.md) · [Research](../../FILTERS_Plan.md#convolution-and-stage-combinations-2026-11-29)\n`;
}
module.exports={build,guide,edgeDispatch,DESCRIPTORS};
