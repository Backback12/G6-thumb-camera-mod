// Optional local preview; static hosting needs no server code or packages.
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),port=Number(process.argv[2]||8790);
const backup=path.join(root,'original_firmware_extracted','backup1.bin');
const filterEditor=path.join(root,'filter_editor')+path.sep;
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Use a port in 1..65535.');
const server=http.createServer((req,res)=>{
  const route=new URL(req.url,'http://localhost').pathname;
  let file;try{file=path.resolve(root,'.'+decodeURIComponent(route)+(route.endsWith('/')?'index.html':''));}catch{res.writeHead(400);return res.end();}
  if(!['GET','HEAD'].includes(req.method)||!(file===backup||file.startsWith(__dirname+path.sep)||file.startsWith(filterEditor))){res.writeHead(404);return res.end();}
  fs.readFile(file,(error,data)=>{if(error){res.writeHead(404);return res.end();}const ext=path.extname(file),types={'.html':'text/html','.js':'text/javascript','.json':'application/json','.md':'text/plain'};
    res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:data);
  });
});
server.on('error',e=>{console.error(e.message);process.exitCode=1;});
server.listen(port,'127.0.0.1',()=>console.log(`G6 firmware editor: http://127.0.0.1:${port}/firmware-editor/ (Ctrl+C to stop)`));
