// Browser/Node firmware compiler. No dependencies, media re-encoding or tail storage.
'use strict';
(function(root){
  const G6=typeof module==='object'&&module.exports?require('../filter_editor/app.js').model:root.G6;
  const SIZE=0x100000,SHA256='278551ea79d1485115e52d2e4e2ad49ce8aa616bedd6babd15d194a41e286184';
  const assets=[
    ['00001552.jpg',794626,7117,320,179],['00001565.jpg',801743,7453,320,240],
    ['00001580.jpg',809196,7497,320,240],['00001595.jpg',816693,7615,320,179],['00001609.jpg',824308,4691,240,120],
    ['00000989.wav',506556,1820,16000],['00001264.wav',647280,13918,16000],
    ['00001291.wav',661198,70104,22050],['00001428.wav',731302,61442,16000],['00001548.wav',792744,1882,16000]
  ].map(([name,offset,capacity,a,b])=>({name,offset,capacity,kind:b?'jpg':'wav',...(b?{width:a,height:b}:{rate:a,channels:1,bits:16})}));
  const wavSlot=assets.find(a=>a.name==='00001291.wav'),ICON=0xE6A9F,PALETTE=0xF0B63;
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength),u32=(b,o)=>view(b).getUint32(o,true);
  const word=v=>{const b=new Uint8Array(4);view(b).setUint32(0,v>>>0,true);return b;};
  const ascii=(b,o,n)=>String.fromCharCode(...b.subarray(o,o+n));
  const concat=arrays=>{const b=new Uint8Array(arrays.reduce((n,a)=>n+a.length,0));let o=0;for(const a of arrays){b.set(a,o);o+=a.length;}return b;};
  const align=(n,a=4)=>Math.ceil(n/a)*a;
  const hex=n=>'0x'+n.toString(16).toUpperCase();
  const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  const fromHex=s=>Uint8Array.from(s.match(/../g)||[],v=>parseInt(v,16));
  const projectMediaPath=asset=>`${asset.kind==='wav'?'audio':'images'}/${asset.name}`;
  function filename(name){check(typeof name==='string'&&name.length>0&&name.length<=100&&!/[<>:"/\\|?*\x00-\x1F]/.test(name)&&!/[. ]$/.test(name)&&!/^\./.test(name)&&!/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(name),'Use a plain, portable filename without paths.');return name;}
  function wav(input){
    const b=new Uint8Array(input);check(b.length>=44&&ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WAVE','Expected a RIFF/WAVE PCM file.');
    const end=u32(b,4)+8;check(end<=b.length&&end>=44,'Truncated WAV.');let fmt=null,pcm=null;
    for(let p=12;p<end;){check(p+8<=end,'Invalid WAV chunk.');const n=u32(b,p+4),tag=ascii(b,p,4);check(p+8+n<=end,'Truncated WAV chunk.');
      if(tag==='fmt '){check(!fmt&&n>=16,'Invalid/duplicate WAV format.');fmt=b.slice(p+8,p+24);}
      if(tag==='data'){check(!pcm,'Multiple WAV data chunks are unsupported.');pcm=b.slice(p+8,p+8+n);}p+=8+n+(n&1);
    }
    check(fmt&&pcm&&pcm.length,'WAV needs format and nonempty sample data.');const f=view(fmt),format=f.getUint16(0,true),channels=f.getUint16(2,true),rate=f.getUint32(4,true),block=f.getUint16(12,true),bits=f.getUint16(14,true);
    check(format===1&&channels===1&&bits===16&&block===2&&f.getUint32(8,true)===rate*block&&pcm.length%block===0,'Use uncompressed mono 16-bit PCM WAV.');
    const header=new Uint8Array(44),h=view(header);header.set(new TextEncoder().encode('RIFF'));h.setUint32(4,36+pcm.length,true);header.set(new TextEncoder().encode('WAVEfmt '),8);h.setUint32(16,16,true);header.set(fmt,20);header.set(new TextEncoder().encode('data'),36);h.setUint32(40,pcm.length,true);
    return {data:concat([header,pcm]),rate,channels,bits,frames:pcm.length/block,seconds:pcm.length/block/rate,removed:b.length-44-pcm.length};
  }
  function jpg(input){
    const b=new Uint8Array(input);check(b[0]===255&&b[1]===216,'Expected JPEG; convert PNGs externally.');
    let p=2,frame=null,scan=false,done=false;const parts=[b.slice(0,2)];
    while(p<b.length){
      const start=p;check(b[p++]===255,'Invalid JPEG marker.');while(b[p]===255)p++;const tag=b[p++];
      if(tag===0xD9){parts.push(b.slice(start,p));done=true;break;}
      check(tag!==0&&tag!==0xD8&&!(tag>=0xD0&&tag<=0xD7),'Invalid JPEG structure.');
      check(p+2<=b.length,'Truncated JPEG segment.');const len=(b[p]<<8)|b[p+1],end=p+len;check(len>=2&&end<=b.length,'Truncated JPEG segment.');
      if((tag>=0xC0&&tag<=0xCF)&&![0xC4,0xC8,0xCC].includes(tag)){
        check(!frame&&tag===0xC0,'Use baseline JPEG: progressive and arithmetic coding OFF.');
        const components=b[p+7];check(len===8+components*3&&components===3&&b[p+2]===8,'Use 8-bit, three-component JPEG (CMYK OFF).');
        frame={height:(b[p+3]<<8)|b[p+4],width:(b[p+5]<<8)|b[p+6],sampling:[b[p+9],b[p+12],b[p+15]]};
        check(equal(frame.sampling,[0x22,0x11,0x11]),'Use JPEG 4:2:0 subsampling.');
      }
      check(tag!==0xCC,'Arithmetic-coded JPEG is unsupported.');
      if(tag===0xEE&&ascii(b,p+2,5)==='Adobe')check(len>=14&&b[p+13]===1,'Use YCbCr JPEG; Adobe RGB/CMYK transforms are unsupported.');
      // APP0..APP15 and comments carry metadata. Keep compressed scan bytes exactly.
      if(!(tag>=0xE0&&tag<=0xEF)&&tag!==0xFE)parts.push(b.slice(start,end));p=end;
      if(tag===0xDA){check(frame,'JPEG scan has no baseline frame.');check(!scan,'Multiple JPEG scans are unsupported.');scan=true;
        const scanStart=p;while(p<b.length){if(b[p++]!==255)continue;const markerStart=p-1;while(b[p]===255)p++;const m=b[p++];if(m===0||(m>=0xD0&&m<=0xD7))continue;
          check(m===0xD9,'Use a single baseline JPEG scan.');parts.push(b.slice(scanStart,markerStart));parts.push(Uint8Array.of(255,0xD9));done=true;break;
        }break;
      }
    }
    check(frame&&scan&&done,'Incomplete JPEG.');const data=concat(parts);return {data,...frame,removed:b.length-data.length};
  }
  function media(asset,input){
    const result=asset.kind==='wav'?wav(input):jpg(input);
    check(asset.kind==='wav'?result.rate===asset.rate:result.width===asset.width&&result.height===asset.height,
      asset.kind==='wav'?`Use ${asset.rate} Hz for ${asset.name}.`:`Use exactly ${asset.width}×${asset.height} pixels.`);
    check(result.data.length<=asset.capacity,`${asset.name}: ${result.data.length} bytes exceeds ${asset.capacity}; shorten/compress externally.`);return result;
  }
  function icons(image){return Array.from({length:69},(_,id)=>{const off=ICON+12*id,width=u32(image,off),height=u32(image,off+4),offset=ICON+u32(image,off+8);check(width>0&&height>0&&offset+width*height<=PALETTE,'Invalid icon resource.');return {id,width,height,offset,length:width*height};});}
  function palette(image){return Array.from({length:256},(_,i)=>{const v=u32(image,PALETTE+4*i);return [Math.round(((v>>>11)&31)*255/31),Math.round(((v>>>5)&63)*255/63),Math.round((v&31)*255/31),i===254?0:Math.round(((v>>>16)&31)*255/31)];});}
  function iconRGBA(pixels,colors){const out=new Uint8ClampedArray(pixels.length*4);pixels.forEach((v,i)=>out.set(colors[v],i*4));return out;}
  function quantize(rgba,colors){
    check(rgba.length%4===0,'Invalid icon pixels.');const pixels=new Uint8Array(rgba.length/4),cache=new Map();let mapped=0;
    for(let i=0;i<pixels.length;i++){const c=Array.from(rgba.subarray(i*4,i*4+4)),key=c.join(',');let best=cache.get(key);
      if(best===undefined){if(c[3]===0)best=254;else{let distance=Infinity;for(let j=0;j<256;j++){if(j===254)continue;const p=colors[j];let d=0;for(let k=0;k<3;k++)d+=((c[k]*c[3]-p[k]*p[3])/255)**2;d+=2*(c[3]-p[3])**2;if(d<distance){distance=d;best=j;}}}cache.set(key,best);}
      pixels[i]=best;if(!equal(c,colors[best]))mapped++;
    }return {data:pixels,mapped};
  }
  // Same checked transient-heap path as v0.2; descriptors now cover all original IDs.
  function compile(source,{replacements={},iconPixels={},filters=[],timestamp,minTimestamp=0}={}){
    check(source.length===SIZE&&ascii(source,4,4)==='BLDR'&&source[SIZE-1]===255,'Expected full original backup.');
    check(Number.isInteger(timestamp)&&timestamp>Math.max(u32(source,0x14),minTimestamp)&&timestamp<=0x7FFFFFFF,'Current Unix timestamp must be newer than the source/loaded build. Check the clock or wait one second.');
    check(filters.length<=26,'Existing firmware limit: 26 custom filters plus Normal.');
    const data=new Uint8Array(source),patches=[],padding=[],ROM=0x06000000;
    const patch=(offset,bytes,note)=>{check(offset>=0xA600&&offset+bytes.length<=0xF1200&&!patches.some(p=>offset<p.offset+p.length&&offset+bytes.length>p.offset),'Unsafe/overlapping patch.');data.set(bytes,offset);patches.push({offset,length:bytes.length,note});};
    for(const name of Object.keys(replacements))check(assets.some(a=>a.name===name),`Unknown media: ${name}`);
    for(const a of assets)if(replacements[a.name]){const result=media(a,replacements[a.name]);patch(a.offset,result.data,`${a.name}: metadata stripped; samples/scan unchanged`);padding.push([a.offset+result.data.length,a.offset+a.capacity]);}
    const sprites=icons(source);for(const key of Object.keys(iconPixels)){const id=Number(key),a=sprites[id],b=iconPixels[key];check(a&&String(id)===key&&b.length===a.length,'Invalid icon replacement.');patch(a.offset,b,`Icon ${hex(id)}: original palette/dimensions`);}
    const ids=[...Array.from({length:13},(_,i)=>0x20+i),...Array.from({length:6},(_,i)=>0x19+i),...Array.from({length:7},(_,i)=>1+i)];
    const names=new Set(),list=filters.map((f,i)=>{const file=filename(f.file);check(/\.json$/i.test(file)&&!names.has(file.toLowerCase()),'Use distinct JSON filenames.');names.add(file.toLowerCase());const state=G6.validate(f.state);check(!state.enabled.tone&&!state.enabled.edge&&!state.edgeBypass,`${file}: tone/edge export (including explicit bypass) is not supported; values are retained in the JSON.`);return {file,id:ids[i],state};});
    let next=0x81614,overflowStart=0,overflowNext=0,bankOffset=0,bankBytes=0,codeBytes=0;
    const wavEnd=wavSlot.offset+u32(data,wavSlot.offset+4)+8,wavCapacityEnd=wavSlot.offset+wavSlot.capacity;
    check(wavEnd<=wavCapacityEnd,'WAV exceeds its original allocation.');
    const record=(bytes,note)=>{next=align(next);let off;if(next+bytes.length<=0x81774){off=next;next+=bytes.length;}else{
        if(!overflowStart)overflowStart=overflowNext=align(wavEnd);off=overflowNext;overflowNext=align(off+bytes.length);check(overflowNext<=wavCapacityEnd,'No clean unused WAV space for parameter records. Shorten 00001291.wav externally.');
      }patch(off,bytes,note);return off;};
    if(list.length){
      const offsets=Array(44).fill(0xFFFFFFFF),banks=[];for(const f of list)if(f.state.enabled.lut){offsets[f.id-1]=bankBytes;for(const channel of f.state.lut)banks.push(Uint8Array.from(channel));bankBytes+=768;}
      const descriptors=record(concat(offsets.map(word)),'per-ID LUT offsets (unused IDs disabled)');
      for(const f of list){const enc=G6.records(f.state);for(const [key,table]of [['matrix',0x81404],['saturation',0x814B4],['color',0x81564]])patch(table+4*(f.id-1),word(f.state.enabled[key]?ROM+record(fromHex(enc[key]),`${f.file}: ${key}`):0),`${f.file}: ${key} pointer`);patch(0x813D8+f.id-1,Uint8Array.of(0),'baseline edge');}
      bankOffset=align(Math.max(wavEnd,overflowNext),64);
      check(!bankBytes||bankOffset+bankBytes<=wavCapacityEnd,`No clean unused WAV space for ${bankBytes} LUT bytes. Shorten 00001291.wav externally; no audio will be trimmed.`);
      if(bankBytes)patch(bankOffset,concat(banks),'RGB LUT bank after declared WAV end');
      const start=0x5962C,end=0x5973C,words=[],fixups=[],labels={};
      const emit=w=>words.push(w>>>0),imm=(op,d,a,v)=>emit((op<<26)|(d<<21)|(a<<16)|(v&65535));
      const jump=(op,target)=>{fixups.push([words.length,op,target]);emit(0);},load=(r,v)=>{imm(6,r,0,v>>>16);imm(0x2A,r,r,v);};
      const alu=(d,a,b,fn)=>emit((0x38<<26)|(d<<21)|(a<<16)|(b<<11)|fn),sf=(op,a,b)=>emit((0x39<<26)|(op<<21)|(a<<16)|(b<<11));
      const sw=(a,b,v)=>emit((0x35<<26)|((v&0xF800)<<10)|(a<<16)|(b<<11)|(v&0x7FF));
      load(7,0x0201089C);imm(0x27,3,24,-1);imm(0x2F,2,3,43);jump(4,0x5973C);
      imm(0x2E,3,3,2);load(8,ROM+descriptors);alu(8,8,3,0);imm(0x21,3,8,0);imm(0x2F,0,3,-1);jump(4,0x5973C);
      imm(0x27,1,1,-16);sw(1,3,0);imm(0x27,3,0,bankBytes);jump(1,0x26760);
      imm(0x2F,0,11,0);jump(4,'fail');sw(1,11,8);
      load(4,0x02000000);sf(4,11,4);jump(4,'release');load(4,0x02200000-bankBytes);sf(2,11,4);jump(4,'release');
      load(3,bankOffset);imm(0x2A,4,11,0);imm(0x27,5,0,bankBytes);jump(1,0xFC000C08);
      imm(0x21,6,1,0);imm(0x21,3,1,8);alu(3,3,6,0);imm(0x27,4,3,256);imm(0x27,5,3,512);jump(1,0x4DDC8);
      imm(0x21,3,1,8);jump(1,0x2695C);imm(0x27,1,1,16);imm(0x27,2,0,0);
      load(7,0x0201089C);imm(0x21,7,7,0);imm(0x21,6,7,0x144);load(8,0xFFFCFFFF);alu(6,6,8,3);load(8,0x10000);alu(6,6,8,4);sw(7,6,0x144);jump(0,0x59778);
      labels.release=start+words.length*4;imm(0x21,3,1,8);jump(1,0x2695C);
      labels.fail=start+words.length*4;imm(0x27,1,1,16);imm(0x27,2,0,0);load(7,0x0201089C);jump(0,0x5973C);
      for(const [i,op,target]of fixups){const address=typeof target==='string'?labels[target]:target;words[i]=((op<<26)|(((address-start-i*4)/4)&0x3FFFFFF))>>>0;}
      codeBytes=words.length*4;check(codeBytes<=end-start,'Dispatcher exceeds original code space.');check(u32(source,start)===0x9C78FFFE&&u32(source,end)===0x84A70000,'Original LUT switch differs.');
      const code=concat(Array.from({length:(end-start)/4},(_,i)=>word(words[i]??0x15000000)));patch(start,code,'in-place allocation/upload/free; stock failure fallback');
      check(u32(source,0x39940)===0xBD430019&&u32(source,0x39968)===0x9C600019,'Original cycle differs.');
      patch(0x39940,word(0xBD430000|list.length-1),'forward wrap');patch(0x39968,word(0x9C600000|list.length-1),'reverse wrap');
      const table=new Uint8Array(26);list.forEach((f,i)=>table[i]=f.id);patch(0x7C504,table,'cycle IDs');
    }else{
      check(u32(source,0x398F0)===0xBC230000,'Original filter handler differs.');patch(0x398F0,word(0xBC200000),'Normal only: use original reset/Normal path for either direction');
    }
    // Zero unused media capacity, excluding intentional filter-data allocations.
    for(const [lo,hi]of padding){let p=lo;for(const used of patches.filter(v=>v.offset>=lo&&v.offset<hi).sort((a,b)=>a.offset-b.offset)){if(p<used.offset)patch(p,new Uint8Array(used.offset-p),'unused media padding');p=used.offset+used.length;}if(p<hi)patch(p,new Uint8Array(hi-p),'unused media padding');}
    // Prefix and tail contain boot/update code and unproven storage. Never touch them.
    check(equal(data.subarray(0,0xA600),source.subarray(0,0xA600))&&equal(data.subarray(0xF1200),source.subarray(0xF1200)),'Protected region changed.');
    view(data).setUint32(0x14,timestamp,true);
    return {data:data.slice(0,SIZE-1),filters:list.map(f=>({file:f.file,id:f.id,name:f.state.name,enabled:f.state.enabled})),patches,
      storage:{bankOffset,bankBytes,channelTables:bankBytes/256,extraRam:bankBytes,originalLutRam:1792,stackBytes:bankBytes?16:0,recordsStart:0x81614,recordsEnd:next,overflowStart,overflowEnd:overflowNext,wavOffset:wavSlot.offset,wavRiffEnd:wavEnd,wavCapacityEnd,codeBytes},timestamp};
  }
  // Uncompressed ZIP fallback for browsers without writable directory pickers.
  function zip(entries,date=new Date()){
    const encoder=new TextEncoder(),locals=[],central=[];let offset=0;
    const crc=b=>{let c=0xFFFFFFFF;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xEDB88320:0);}return (c^0xFFFFFFFF)>>>0;};
    const dosTime=(date.getHours()<<11)|(date.getMinutes()<<5)|(date.getSeconds()>>1),dosDate=((Math.max(1980,date.getFullYear())-1980)<<9)|((date.getMonth()+1)<<5)|date.getDate();
    for(const entry of entries){const name=encoder.encode(entry.name),data=typeof entry.data==='string'?encoder.encode(entry.data):entry.data,checksum=crc(data),local=new Uint8Array(30),l=view(local);l.setUint32(0,0x04034B50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(10,dosTime,true);l.setUint16(12,dosDate,true);l.setUint32(14,checksum,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,name.length,true);locals.push(local,name,data);
      const head=new Uint8Array(46),h=view(head);h.setUint32(0,0x02014B50,true);h.setUint16(4,20,true);h.setUint16(6,20,true);h.setUint16(8,0x800,true);h.setUint16(12,dosTime,true);h.setUint16(14,dosDate,true);h.setUint32(16,checksum,true);h.setUint32(20,data.length,true);h.setUint32(24,data.length,true);h.setUint16(28,name.length,true);h.setUint32(42,offset,true);central.push(head,name);offset+=local.length+name.length+data.length;
    }
    const directory=concat(central),end=new Uint8Array(22),e=view(end);e.setUint32(0,0x06054B50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,directory.length,true);e.setUint32(16,offset,true);return concat([...locals,directory,end]);
  }
  const api={SIZE,SHA256,assets,wavSlot,compile,wav,jpg,media,projectMediaPath,icons,palette,iconRGBA,quantize,zip,filename,u32,word,hex,equal};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.G6Firmware=api;
})(typeof globalThis==='undefined'?this:globalThis);
