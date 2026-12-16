#!/usr/bin/env node
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const ui=path.resolve(__dirname,'../../filter_editor');
const routes={'/':'index.html','/index.html':'index.html','/app.js':'app.js'};
const port=Number(process.argv[2]||8787);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Use a port in 1..65535.');
const server=http.createServer((req,res)=>{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  if(route==='/favicon.ico'){res.writeHead(204);return res.end();}
  const filename=routes[route];
  if(!filename){res.writeHead(404);return res.end('Not found');}
  const type=filename.endsWith('.js')?'text/javascript':'text/html';
  const data=fs.readFileSync(path.join(ui,filename));
  res.writeHead(200,{'Content-Type':`${type}; charset=utf-8`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(req.method==='HEAD'?undefined:data);
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`Port ${port} is busy; pass another port.`:e.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log(`G6 filter editor: http://127.0.0.1:${port} (Ctrl+C to stop)`));
