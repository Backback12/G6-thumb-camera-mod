'use strict';
const C=G6Firmware,$=id=>document.getElementById(id),encoder=new TextEncoder();
let original=null,sprites=[],colors=[],labels=[],replacements={},iconPixels={},filters=[],details={},lastTimestamp=0,busy=false,problem='';
const rejected=new Map(),urls=new Map();let storageWav=null;
const status=(text,error=false)=>{$('status').textContent=text;$('status').className=error?'error':'';};
const now=()=>Math.floor(Date.now()/1000);
const minimum=()=>Math.max(lastTimestamp,Number($('minimum-time').value)||0);
const rawAsset=a=>original.subarray(a.offset,a.offset+a.capacity);
const currentAsset=a=>replacements[a.name]||rawAsset(a);
const bytes=n=>`${n.toLocaleString()} bytes`;
function objectURL(key,data,type){if(urls.has(key))URL.revokeObjectURL(urls.get(key));const url=URL.createObjectURL(new Blob([data],{type}));urls.set(key,url);return url;}
function message(e){if(e.name!=='AbortError')status(e.message||String(e),true);}
function checkedFile(file,limit=16*1024*1024){if(file.size>limit)throw Error(`${file.name}: file is too large to inspect (${bytes(limit)} limit).`);return file;}
async function read(file,limit){return new Uint8Array(await checkedFile(file,limit).arrayBuffer());}
async function readMedia(asset,input){
  const result=C.media(asset,input);
  if(asset.kind==='jpg'){const image=await createImageBitmap(new Blob([result.data],{type:'image/jpeg'}));try{if(image.width!==asset.width||image.height!==asset.height)throw Error('Decoded JPEG dimensions differ.');}finally{image.close();}}
  return result;
}
function cleanProjectName(){const name=$('project-name').value.trim().replace(/\s+/g,'_');C.filename(name);return name;}
function mediaFields(kind){return kind==='wav'?{select:'sound-asset',view:'sound',info:'sound-info',input:'sound-import',reset:'sound-reset',error:'sound-error'}:{select:'asset',view:'media',info:'info',input:'media-import',reset:'media-reset',error:'media-error'};}
function renderMedia(kind){
  if(!original)return;if(!kind){renderMedia('jpg');renderMedia('wav');return;}const fields=mediaFields(kind),a=C.assets.find(a=>a.name===$(fields.select).value);
  for(const [kind,data]of [['original',rawAsset(a)],['custom',currentAsset(a)]]){
    const box=$(kind+'-'+fields.view);box.replaceChildren();const item=document.createElement(a.kind==='jpg'?'img':'audio');item.src=objectURL(kind+'-'+fields.view,data,a.kind==='jpg'?'image/jpeg':'audio/wav');
    if(a.kind==='jpg')item.alt=`${kind} ${a.name}`;else {item.controls=true;item.preload='metadata';}box.append(item);
    let info=a.kind==='wav'?C.wav(data):C.jpg(data);
    // Factory bytes are preserved until explicitly replaced; the displayed size is
    // the original allocation or the cleaned replacement, not a recompressed image.
    $(kind+'-'+fields.info).textContent=`${a.name} · ${bytes(data.length)} / ${bytes(a.capacity)}\n`+(a.kind==='jpg'?`${a.width}×${a.height} · baseline JPEG · 4:2:0`:`${a.rate} Hz · mono · 16-bit PCM · ${info.seconds.toFixed(3)} s`)+(kind==='custom'&&details[a.name]?`\n${details[a.name]}`:'');
  }
  $(fields.input).accept=a.kind==='jpg'?'.jpg,.jpeg,image/jpeg':'.wav,audio/wav';$(fields.input).value='';
  $(fields.error).textContent=rejected.get(a.name)||'';
}
function drawIcon(canvas,id,pixels){const a=sprites[id],scale=Math.min(4,256/Math.max(a.width,a.height));canvas.width=a.width;canvas.height=a.height;canvas.style.width=`${a.width*scale}px`;canvas.style.height=`${a.height*scale}px`;canvas.getContext('2d').putImageData(new ImageData(C.iconRGBA(pixels,colors),a.width,a.height),0,0);}
function renderIcon(){
  if(!original)return;const id=Number($('icon').value),a=sprites[id],label=labels.find(l=>l.id===id);
  $('icon-info').textContent=`${C.hex(id)} · ${a.width}×${a.height} · ${bytes(a.length)} fixed slot`+(label?` · ${label.name}${label.use?' · '+label.use:''}`:'');
  drawIcon($('original-icon'),id,original.subarray(a.offset,a.offset+a.length));drawIcon($('custom-icon'),id,iconPixels[id]||original.subarray(a.offset,a.offset+a.length));
  $('icon-result').textContent=details['icon-'+id]||(iconPixels[id]?'Custom mapped pixels':'Factory pixels');$('icon-error').textContent=rejected.get('icon-'+id)||'';$('icon-import').value='';
}
async function decodeIcon(file,id){
  const input=await read(file),signature=[137,80,78,71,13,10,26,10];if(!C.equal(input.subarray(0,8),signature))throw Error('Use PNG for icon replacements.');
  // Check IHDR before decoding an unexpectedly huge image.
  const v=new DataView(input.buffer,input.byteOffset,input.length),a=sprites[id];
  if(input.length<33||v.getUint32(16)!==a.width||v.getUint32(20)!==a.height)throw Error(`Icon ${C.hex(id)} needs exactly ${a.width}×${a.height} pixels; no resizing is performed.`);
  const image=await createImageBitmap(new Blob([input],{type:'image/png'}));
  try{
    if(image.width!==a.width||image.height!==a.height)throw Error('Decoded icon dimensions differ; remove orientation metadata externally.');
    const canvas=document.createElement('canvas');canvas.width=a.width;canvas.height=a.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,0,0);
    const rgba=ctx.getImageData(0,0,a.width,a.height).data;
    const factory=original.subarray(a.offset,a.offset+a.length);
    // Compare with the same canvas alpha conversion to keep factory palette indices.
    ctx.putImageData(new ImageData(C.iconRGBA(factory,colors),a.width,a.height),0,0);
    if(C.equal(rgba,ctx.getImageData(0,0,a.width,a.height).data))return {data:factory.slice(),mapped:0};
    return C.quantize(rgba,colors);
  }finally{image.close();}
}
function addFilterEntries(input,defaultFile='filter.json'){
  let list=Array.isArray(input)?input:Array.isArray(input?.filters)?input.filters:[input];
  return list.map((entry,i)=>({file:C.filename(entry?.state?entry.file:(list.length===1?defaultFile:`filter-${String(i+1).padStart(2,'0')}.json`)),state:G6.validate(entry?.state||entry)}));
}
function uniqueFiles(entries,previous=filters){const names=new Set(previous.map(f=>f.file.toLowerCase()));return entries.map(f=>{let file=f.file;if(!/\.json$/i.test(file))file+='.json';const base=file.slice(0,-5);let n=2;while(names.has(file.toLowerCase()))file=`${base}-${n++}.json`;names.add(file.toLowerCase());return {...f,file};});}
function renderFilters(selected=$('filters').selectedIndex){
  $('filters').replaceChildren(new Option('0 · Normal (implicit)','-1'));
  filters.forEach((f,i)=>$('filters').add(new Option(`${i+1} · ${f.file}${f.state.enabled.lut?' · 768 B LUTs in WAV':''} — ${f.state.name}`,String(i))));
  $('filters').selectedIndex=Math.min(Math.max(0,selected),filters.length);$('custom-filter-title').textContent=filters.length?`Custom: Normal + ${filters.length}`:'Custom: Normal only';
}
function estimate(){
  const a=C.wavSlot,wave=currentAsset(a),riffBytes=C.u32(wave,4)+8,lutBytes=filters.filter(f=>f.state.enabled.lut).length*768;
  let slot=filters.length?176:0,overflow=0;const usage=[];
  for(const f of filters){const item={file:f.file,slot:0,wav:0,lut:f.state.enabled.lut?768:0};for(const [key,length]of [['matrix',24],['saturation',17],['color',88]])if(f.state.enabled[key]){slot=Math.ceil(slot/4)*4;if(slot+length<=352){slot+=length;item.slot+=length;}else {overflow=Math.ceil((overflow+length)/4)*4;item.wav+=length;}}usage.push(item);}
  const overflowStart=Math.ceil((a.offset+riffBytes)/4)*4,bankOffset=Math.ceil((overflow?overflowStart+overflow:a.offset+riffBytes)/64)*64;
  const used=lutBytes?bankOffset-a.offset+lutBytes:overflow?overflowStart-a.offset+overflow:riffBytes;
  return {riffBytes,lutBytes,overflow,overflowStart,bankOffset,used,slot,free:a.capacity-used,usage};
}
function renderAllocation(){
  const e=estimate(),a=C.wavSlot,bar=$('allocation');bar.replaceChildren();
  const segments=[['audio-bytes',e.riffBytes],['free-bytes',e.overflow?e.overflowStart-a.offset-e.riffBytes:0],['parameter-bytes',e.overflow],['free-bytes',e.lutBytes?e.bankOffset-a.offset-e.riffBytes-e.overflow-(e.overflow?e.overflowStart-a.offset-e.riffBytes:0):0],['lut-bytes',e.lutBytes],['free-bytes',Math.max(0,e.free)]];
  const total=Math.max(a.capacity,e.used);for(const [cls,size]of segments)if(size>0){const span=document.createElement('span');span.className=cls;span.style.width=`${size/total*100}%`;span.title=bytes(size);bar.append(span);}
  bar.setAttribute('aria-label',`WAV ${e.riffBytes} bytes; filter records ${e.overflow}; RGB LUTs ${e.lutBytes}; ${e.free>=0?e.free+' bytes unused':-e.free+' bytes over capacity'}`);
  $('space-info').textContent=`WAV slot ${C.hex(a.offset)}–${C.hex(a.offset+a.capacity)} (end exclusive): ${bytes(a.capacity)}\nDeclared WAV: ${bytes(e.riffBytes)} · unused before filter data: ${bytes(a.capacity-e.riffBytes)}\nParameter slots: ${bytes(e.slot)} / 352; additional WAV parameter records: ${bytes(e.overflow)}\nRGB LUT bank: ${bytes(e.lutBytes)} (${e.lutBytes/256} channel tables)${e.lutBytes?' at '+C.hex(e.bankOffset):''}\n${e.free>=0?'Remaining WAV capacity: '+bytes(e.free):'OVER CAPACITY: '+bytes(-e.free)}\nRAM: original seven LUT tables = 1,792 bytes. Additional temporary heap = ${bytes(e.lutBytes)}; extra stack = ${e.lutBytes?16:0} bytes, plus unknown allocator overhead. Freed after filter upload.\nCycle: ${filters.length+1} / 27 positions including Normal.`;
  const wave=currentAsset(a);if(storageWav!==wave){$('storage-audio').src=objectURL('storage-audio',wave,'audio/wav');storageWav=wave;}
  $('slots').replaceChildren();for(const asset of C.assets){const tr=document.createElement('tr'),length=currentAsset(asset).length;for(const text of [asset.name,length.toLocaleString(),asset.capacity.toLocaleString(),(asset.capacity-length).toLocaleString()]){const td=document.createElement('td');td.textContent=text;tr.append(td);}$('slots').append(tr);}
  $('filter-storage').replaceChildren();let lutOffset=e.bankOffset;for(const [i,item]of e.usage.entries()){const tr=document.createElement('tr');for(const text of [`${i+1} · ${item.file}`,`${item.slot} B in original slots${item.wav?' + '+item.wav+' B in WAV':''}`,item.lut?`768 B in WAV at ${C.hex(lutOffset)}`:'None']){const td=document.createElement('td');td.textContent=text;tr.append(td);}$('filter-storage').append(tr);lutOffset+=item.lut;}
}
function validate(){
  problem='';if(!original)return;try{
    cleanProjectName();if(!Number.isInteger(Number($('minimum-time').value))||Number($('minimum-time').value)<0)throw Error('Installed timestamp must be a nonnegative integer.');
    if(rejected.size)throw Error('Resolve rejected imports or restore originals: '+[...rejected.keys()].join(', '));
    C.compile(original,{replacements,iconPixels,filters,timestamp:now(),minTimestamp:minimum()});
  }catch(e){problem=e.message;}
  $('issues').textContent=problem?`Export blocked: ${problem}`:'';$('issues').className=problem?'error':'';
  const enable=!!original&&!busy,canExport=enable&&!problem;
  for(const id of ['open-project','reset-project','media-import','media-reset','sound-import','sound-reset','icon-import','icon-reset','original-icon-save','custom-icon-save','filter-import','filters-copy','filter-paste','filter-print'])$(id).disabled=!enable;
  const index=Number($('filters').value);
  $('filter-up').disabled=!enable||index<=0;$('filter-down').disabled=!enable||index<0||index>=filters.length-1;$('filter-remove').disabled=!enable||index<0;
  $('save-bin').disabled=!canExport;$('save-folder').disabled=!canExport||!window.showDirectoryPicker;$('save-zip').disabled=!canExport;
  $('export-time').textContent=`Current Unix timestamp: ${now()} · ${new Date(now()*1000).toISOString()}\nMust be newer than ${Math.max(original?C.u32(original,0x14):0,minimum())}.`;
}
function refresh(){if(!original)return;renderFilters();renderAllocation();validate();}
function reset(){replacements={};iconPixels={};filters=[];details={};rejected.clear();$('project-name').value='custom_v0.1';$('filter-json').value='';$('project-status').textContent='Factory assets · Normal only';refresh();renderMedia();renderIcon();}
async function setOriginal(bytes){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!==C.SHA256)throw Error('Original backup SHA-256 differs. Select the unmodified backup1.bin.');
  original=new Uint8Array(bytes);sprites=C.icons(original);colors=C.palette(original);$('asset').replaceChildren();$('sound-asset').replaceChildren();for(const a of C.assets)$(a.kind==='wav'?'sound-asset':'asset').add(new Option(a.name,a.name));
  $('icon').replaceChildren();for(const a of sprites){const label=labels.find(l=>l.id===a.id);$('icon').add(new Option(`${C.hex(a.id)} · ${label?.name||'Icon'} (${a.width}×${a.height})`,String(a.id)));}
  $('original-filters').replaceChildren(new Option('0 · Normal','0'));original.subarray(0x7C504,0x7C51E).forEach((id,i)=>$('original-filters').add(new Option(`${i+1} · factory effect ID ${C.hex(id)}`,String(id))));
  reset();status('Original backup verified. Choose replacements or load a project folder.');
}
$('asset').onchange=()=>renderMedia('jpg');$('sound-asset').onchange=()=>renderMedia('wav');$('icon').onchange=renderIcon;
for(const kind of ['jpg','wav']){const fields=mediaFields(kind);
  $(fields.input).onchange=async event=>{const file=event.target.files[0];if(!file)return;const a=C.assets.find(a=>a.name===$(fields.select).value);try{const result=await readMedia(a,await read(file));replacements[a.name]=result.data;details[a.name]=`${file.name} · ${bytes(result.removed)} metadata/trailing data removed${a.kind==='wav'?' · samples unchanged':' · compressed scan unchanged'}`;rejected.delete(a.name);status(`Accepted ${a.name}.`);}catch(e){rejected.set(a.name,`Rejected ${file.name}: ${e.message}\nPreview shows the last accepted asset.`);message(e);}renderMedia(kind);refresh();};
  $(fields.reset).onclick=()=>{const name=$(fields.select).value;delete replacements[name];delete details[name];rejected.delete(name);renderMedia(kind);refresh();};
}
$('icon-import').onchange=async event=>{const file=event.target.files[0];if(!file)return;const id=Number($('icon').value);try{const result=await decodeIcon(file,id);iconPixels[id]=result.data;details['icon-'+id]=`${file.name} · ${result.mapped} pixels mapped to the closest palette entry · metadata discarded`;rejected.delete('icon-'+id);status(`Accepted icon ${C.hex(id)}.`);}catch(e){rejected.set('icon-'+id,`Rejected ${file.name}: ${e.message}`);message(e);}renderIcon();refresh();};
$('icon-reset').onclick=()=>{const id=Number($('icon').value);delete iconPixels[id];delete details['icon-'+id];rejected.delete('icon-'+id);renderIcon();refresh();};
function download(data,name,type='application/octet-stream'){const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function png(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG encoding failed.')),'image/png'));}
for(const type of ['original','custom'])$(type+'-icon-save').onclick=async()=>{try{download(await png($(type+'-icon')),`${$('icon').value}.png`,'image/png');}catch(e){message(e);}};
$('filter-import').onchange=async event=>{try{const additions=[];for(const file of Array.from(event.target.files).sort((a,b)=>a.name.localeCompare(b.name))){const text=await checkedFile(file,100000).text();additions.push(...addFilterEntries(JSON.parse(text),file.name));}filters.push(...uniqueFiles(additions));refresh();status(`Added ${additions.length} filters.`);}catch(e){message(e);}finally{event.target.value='';}};
$('filter-paste').onclick=()=>{try{const entries=uniqueFiles(addFilterEntries(JSON.parse($('filter-json').value)));filters.push(...entries);refresh();status(`Added ${entries.length} filters.`);}catch(e){message(e);}};
$('filters').onchange=()=>{const f=filters[Number($('filters').value)];$('filter-json').value=f?JSON.stringify(G6.compact(f.state),null,2):'';validate();};
for(const [id,delta]of [['filter-up',-1],['filter-down',1]])$(id).onclick=()=>{const i=Number($('filters').value);if(i<0||i+delta<0||i+delta>=filters.length)return;[filters[i],filters[i+delta]]=[filters[i+delta],filters[i]];renderFilters(i+delta+1);renderAllocation();validate();};
$('filter-remove').onclick=()=>{const i=Number($('filters').value);if(i<0)return;filters.splice(i,1);refresh();};
const allConfigs=()=>JSON.stringify({filters:filters.map(f=>({file:f.file,state:G6.compact(f.state)}))},null,2);
$('filter-print').onclick=()=>{$('filter-json').value=allConfigs();};
$('filters-copy').onclick=async()=>{try{await navigator.clipboard.writeText(allConfigs());status('Filter configs copied.');}catch{$('filter-json-panel').open=true;$('filter-json').value=allConfigs();$('filter-json').focus();$('filter-json').select();status('Copy the selected JSON text.');}};
async function folderFiles(handle,prefix=''){
  const list=[];
  for await(const entry of handle.values()){
    const name=prefix+entry.name;
    if(entry.kind==='file')list.push([name,await entry.getFile()]);
    else if(!prefix&&['audio','images','icons','filters'].includes(entry.name))list.push(...await folderFiles(entry,name+'/'));
  }
  return list;
}
function projectIconFiles(files,manifest){
  const organized=new Map(),legacy=new Map();
  for(const name of files.keys()){
    const numbered=/^icons\/([^/]+)$/i.exec(name);
    if(numbered){
      const id=/^(0|[1-9][0-9]?)\.png$/i.exec(numbered[1])?.[1];
      if(id===undefined||!sprites[Number(id)])throw Error(`${name}: expected an icon filename from 0.png to ${sprites.length-1}.png.`);
      if(organized.has(id))throw Error(`${name}: duplicate icon ID.`);
      organized.set(id,name);
    }
    const old=/^icon-([0-9a-f]{2})\.png$/i.exec(name);
    if(old)legacy.set(String(parseInt(old[1],16)),name);
  }
  const listed=Object.entries(manifest??Object.fromEntries(legacy));
  const selected=new Map(listed);
  for(const [key,name]of listed){
    const id=Number(key);
    if(!sprites[id]||String(id)!==key)throw Error('Invalid project icon ID.');
    if(organized.has(key))continue;
    C.filename(name);
    if(!files.has(name))throw Error(`Missing project icon ${name}.`);
  }
  for(const [id,name]of organized)selected.set(id,name);
  return selected;
}
async function loadProject(entries,name){
  if(!original)throw Error('Load the original backup first.');const files=new Map(entries),manifest=files.has('project.json')?JSON.parse(await checkedFile(files.get('project.json'),100000).text()):{};
  if(manifest.baseSha256&&manifest.baseSha256!==C.SHA256)throw Error('Project uses a different original firmware.');
  const media={},icons={},notes={};
  for(const a of C.assets){
    const file=files.get(C.projectMediaPath(a))??files.get(a.name);
    if(!file)continue;
    const input=await read(file),factory=rawAsset(a);
    const extracted=a.kind==='wav'&&C.equal(input,factory.subarray(0,factory.length-8));
    if(extracted||C.equal(input,factory)){
      notes[a.name]=`${file.name} · factory asset`;
      continue;
    }
    const result=await readMedia(a,input);
    media[a.name]=result.data;
    notes[a.name]=`${file.name} · ${bytes(result.removed)} metadata/trailing data removed`;
  }
  let ordered=manifest.filters;if(ordered===undefined)ordered=[...files.keys()].filter(n=>/^filters\/[^/]+\.json$/i.test(n)).map(n=>n.slice(8)).sort();
  if(!Array.isArray(ordered)||new Set(ordered.map(n=>String(n).toLowerCase())).size!==ordered.length)throw Error('Invalid/duplicate project filter order.');
  const loaded=[];for(const n of ordered){C.filename(n);const file=files.get('filters/'+n);if(!file)throw Error(`Missing filters/${n}`);const items=addFilterEntries(JSON.parse(await checkedFile(file,100000).text()),n);if(items.length!==1)throw Error(`${n}: project filters must each contain one config.`);loaded.push({...items[0],file:n});}
  for(const [key,fileName]of projectIconFiles(files,manifest.icons)){
    const result=await decodeIcon(files.get(fileName),Number(key));
    icons[key]=result.data;
    notes['icon-'+key]=`${fileName} · ${result.mapped} pixels mapped to the palette`;
  }
  let stamp=0;if(files.has('hx330x_sdk.bin')){const file=files.get('hx330x_sdk.bin');if(![C.SIZE,C.SIZE-1].includes(file.size))throw Error('Unexpected project .bin size.');const header=new Uint8Array(await file.slice(0,24).arrayBuffer());if(String.fromCharCode(...header.slice(4,8))!=='BLDR')throw Error('Project binary lacks BLDR header.');stamp=C.u32(header,0x14);}
  replacements=media;iconPixels=icons;filters=loaded;details=notes;rejected.clear();lastTimestamp=Math.max(lastTimestamp,stamp);
  $('project-name').value=manifest.name||name.replace(/^\d+[-_]/,'');$('minimum-time').value=Math.max(minimum(),stamp);$('filter-json').value='';
  $('project-status').textContent=`${name} · ${Object.keys(media).length} media replacements · ${Object.keys(icons).length} icons · ${filters.length} filters${stamp?' · binary timestamp '+stamp:''}`;
  refresh();renderMedia();renderIcon();status('Project loaded. Original firmware remains the compilation base.');
}
$('open-project').onclick=async()=>{if(!window.showDirectoryPicker){$('folder-input').click();return;}try{const directory=await showDirectoryPicker({mode:'read'});await loadProject(await folderFiles(directory),directory.name);}catch(e){message(e);}};
$('folder-input').onchange=async event=>{try{const list=Array.from(event.target.files),name=list[0]?.webkitRelativePath.split('/')[0];if(!name)return;await loadProject(list.map(f=>[f.webkitRelativePath.slice(name.length+1),f]),name);}catch(e){message(e);}finally{event.target.value='';}};
$('reset-project').onclick=()=>{reset();status('New project: factory assets and Normal only.');};
$('backup').onchange=async event=>{try{const f=event.target.files[0];if(f)await setOriginal(await read(f));}catch(e){message(e);}};
$('project-name').oninput=validate;$('minimum-time').oninput=validate;
function build(){return C.compile(original,{replacements,iconPixels,filters,timestamp:now(),minTimestamp:minimum()});}
async function projectEntries(result,folder){
  const entries=[],mediaFiles=[],iconIds=Object.keys(iconPixels);
  for(const asset of C.assets){
    const data=replacements[asset.name];
    if(!data)continue;
    const name=C.projectMediaPath(asset);
    entries.push({name,data});
    mediaFiles.push(name);
  }
  for(const [id,pixels]of Object.entries(iconPixels)){
    const canvas=document.createElement('canvas');
    drawIcon(canvas,Number(id),pixels);
    const name=`icons/${id}.png`;
    entries.push({name,data:new Uint8Array(await (await png(canvas)).arrayBuffer())});
  }
  const filterFiles=filters.map((filter,index)=>{
    const prefix=String(index+1).padStart(2,'0')+'_';
    const base=filter.file.slice(0,-5).replace(/^\d{2}_/,'');
    const name=prefix+base.slice(0,92)+'.json';
    entries.push({name:'filters/'+name,data:JSON.stringify(G6.compact(filter.state),null,2)+'\n'});
    return name;
  });
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',result.data)),v=>v.toString(16).padStart(2,'0')).join('');
  const table=['| Position | File | ID |','| --- | --- | --- |','| 0 | Normal | 00 |',...result.filters.map((f,i)=>`| ${i+1} | ${filterFiles[i]} | ${C.hex(f.id)} |`)];
  const readme=`# ${cleanProjectName()}\n\nUnix timestamp: **${result.timestamp}** (${new Date(result.timestamp*1000).toISOString()}).\n\nOutput: hx330x_sdk.bin, ${result.data.length} bytes; SHA-256 ${sha}.\nOriginal SHA-256: ${C.SHA256}.\n\n${table.join('\n')}\n\nMedia replacements: ${mediaFiles.join(', ')||'none (factory media)'}.\nIcon replacements: ${iconIds.join(', ')||'none'}.\n\nRGB LUTs: ${result.storage.channelTables} tables / ${result.storage.bankBytes} bytes, additional transient heap plus ${result.storage.stackBytes} stack bytes. Heap availability/fragmentation is unknown, particularly while recording.\nLUT source: ${result.storage.bankBytes?C.hex(result.storage.bankOffset)+' after the declared WAV end':'none'} in the existing 00001291.wav allocation. Extra WAV parameter records: ${Math.max(0,result.storage.overflowEnd-result.storage.overflowStart)} bytes.\n\nCode remains in the existing LUT switch/filter handler. Boot/update prefix and trailing FF area are untouched except header timestamp 0x14; exactly the last FF byte is removed.\nNo media samples/scan data are trimmed or recompressed. Icons use the unchanged factory palette. JSON preview assumptions do not change firmware arithmetic.\n\n## Patch map\n\n${result.patches.map(p=>`- ${C.hex(p.offset)} + ${p.length}: ${p.note}`).join('\n')}\n`;
  entries.push({name:'README.md',data:readme},{name:'hx330x_sdk.bin',data:result.data});
  return entries.map(e=>({...e,name:folder?folder+'/'+e.name:e.name}));
}
async function writeFile(handle,data){const out=await handle.createWritable();try{await out.write(data);await out.close();}catch(e){await out.abort().catch(()=>{});throw e;}}
async function exportProject(mode){
  if(busy||problem)return;busy=true;validate();try{
    // Invoke pickers directly from this gesture, before hashing/encoding asynchronously.
    let target=null;if(mode==='bin'&&window.showSaveFilePicker)target=await showSaveFilePicker({suggestedName:'hx330x_sdk.bin',types:[{description:'G6 firmware',accept:{'application/octet-stream':['.bin']}}]});
    else if(mode==='folder')target=await showDirectoryPicker({mode:'readwrite'});
    const result=build(),folder=`${result.timestamp}_${cleanProjectName()}`;
    if(mode==='bin'){if(target)await writeFile(target,result.data);else download(result.data,'hx330x_sdk.bin');}
    else if(mode==='zip'){const entries=await projectEntries(result,folder);download(C.zip(entries),folder+'.zip','application/zip');}
    else {
      try{await target.getDirectoryHandle(folder);throw Error(`Folder ${folder} exists; wait for a new timestamp or choose another parent.`);}catch(e){if(e.name!=='NotFoundError')throw e;}
      const entries=await projectEntries(result),directory=await target.getDirectoryHandle(folder,{create:true});
      for(const entry of entries){let parent=directory;const names=entry.name.split('/');for(const name of names.slice(0,-1))parent=await parent.getDirectoryHandle(name,{create:true});await writeFile(await parent.getFileHandle(names.at(-1),{create:true}),entry.data);}
    }
    lastTimestamp=result.timestamp;status(`Saved ${mode==='bin'?'hx330x_sdk.bin':folder+(mode==='zip'?'.zip':'')} · Unix ${result.timestamp} · ${new Date(result.timestamp*1000).toISOString()}`);
  }catch(e){message(e);}finally{busy=false;validate();}
}
$('save-bin').onclick=()=>exportProject('bin');$('save-folder').onclick=()=>exportProject('folder');$('save-zip').onclick=()=>exportProject('zip');
setInterval(()=>{if(original&&!busy)validate();},1000);
(async()=>{try{const response=await fetch('./icons.json');if(response.ok)labels=await response.json();}catch{}
  try{const response=await fetch('../original_firmware_extracted/backup1.bin');if(!response.ok)throw Error('Original download failed.');await setOriginal(new Uint8Array(await response.arrayBuffer()));}catch(e){$('project-status').textContent='Automatic original load failed. Select the verified backup below, or serve the repository over HTTPS/localhost.';$('project-status').className='error';message(e);}
})();
