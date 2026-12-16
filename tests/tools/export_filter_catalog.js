// Refresh the standalone filter editor after changing the research presets.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{list,references}=require('../filter-emulator/catalog'),G6=require('../filter-emulator/model');
const root=path.resolve(__dirname,'../..'),bundle=path.join(root,'filter_editor/app.js');
const source=fs.readFileSync(bundle,'utf8'),newline=source.includes('\r\n')?'\r\n':'\n';
const begin='    // BEGIN GENERATED FILTER CATALOG',end='    // END GENERATED FILTER CATALOG';
const startOffset=source.indexOf(begin),endOffset=source.indexOf(end);
if(startOffset<0||endOffset<=startOffset||source.lastIndexOf(begin)!==startOffset||source.lastIndexOf(end)!==endOffset)
  throw Error('Expected one generated catalog block in filter_editor/app.js.');
function embeddedArray(name, items){
  return [`    const ${name} = [`,...items.map(item=>`      ${JSON.stringify(item)},`),'    ];'];
}
const presets=list.map(p=>({...p,state:G6.compact(p.state)}));
const catalog=[begin,...embeddedArray('presets',presets),...embeddedArray('factoryReferences',references),end].join(newline);
fs.writeFileSync(bundle,source.slice(0,startOffset)+catalog+source.slice(endOffset+end.length));
const icons=fs.readFileSync(path.resolve(__dirname,'../analysis/icons.tsv'),'utf8').trim().split(/\r?\n/).slice(1).map(row=>{
  const fields=row.split('\t');return {id:Number(fields[0])&255,name:fields[6],use:fields[7]||''};
});
fs.writeFileSync(path.join(root,'firmware-editor/icons.json'),JSON.stringify(icons));
console.log(`Exported ${list.length} presets, ${references.length} references and ${icons.length} icon labels.`);
