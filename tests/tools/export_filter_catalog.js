// Refresh the static filter subpage after changing the research presets.
'use strict';
const fs=require('node:fs'),path=require('node:path'),{list,references}=require('../filter-emulator/catalog'),G6=require('../../firmware-editor/filter-editor/model');
const target=path.resolve(__dirname,'../../firmware-editor');
for(const [name,value]of [['presets',list.map(p=>({...p,state:G6.compact(p.state)}))],['references',references]])
  fs.writeFileSync(path.join(target,'filter-editor',`${name}.json`),JSON.stringify(value));
const icons=fs.readFileSync(path.resolve(__dirname,'../analysis/icons.tsv'),'utf8').trim().split(/\r?\n/).slice(1).map(row=>{
  const fields=row.split('\t');return {id:Number(fields[0])&255,name:fields[6],use:fields[7]||''};
});
fs.writeFileSync(path.join(target,'icons.json'),JSON.stringify(icons));
console.log(`Exported ${list.length} presets, ${references.length} references and ${icons.length} icon labels.`);
