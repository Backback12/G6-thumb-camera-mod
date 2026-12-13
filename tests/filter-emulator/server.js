#!/usr/bin/env node
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {list,references}=require('./catalog.js');
const ui=path.resolve(__dirname,'../../firmware-editor/filter-editor');
const routes={'/':'index.html','/app.js':'app.js','/model.js':'model.js','/files.js':'files.js'};
const port=Number(process.argv[2]||8787);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Use a port in 1..65535.');
const server=http.createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  if(route==='/favicon.ico'){res.writeHead(204);return res.end();}
  const filename=routes[route];
  const json=route==='/presets.json'?list:route==='/references.json'?references:null;
  if(!filename&&!json){res.writeHead(404);return res.end('Not found');}
  const type=json?'application/json':filename.endsWith('.js')?'text/javascript':'text/html';
  const data=json?JSON.stringify(json):fs.readFileSync(path.join(ui,filename));
  res.writeHead(200,{'Content-Type':`${type}; charset=utf-8`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:data);
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`Port ${port} is busy; pass another port.`:e.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log(`G6 filter editor: http://127.0.0.1:${port} (Ctrl+C to stop)`));
