#!/usr/bin/env node
// Zero-dependency static server that applies this site's Cloudflare Pages _headers.
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const args=process.argv.slice(2);
const at=args.indexOf("--port");
const port=Number(at>=0?args[at+1]:process.env.PORT||8080);
const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".md":"text/plain; charset=utf-8",".txt":"text/plain; charset=utf-8"};

function parseRules(text){
 const rules=[];
 for(const line of text.split(/\r?\n/)){
   if(!line.trim()||line.trim().startsWith("#"))continue;
   if(!/^\s/.test(line))rules.push({pattern:line.trim(),headers:{}});
   else{
     const i=line.indexOf(":");
     if(i>0&&rules.length)rules.at(-1).headers[line.slice(0,i).trim()]=line.slice(i+1).trim();
   }
 }
 return rules;
}
const escape=s=>s.replace(/[.+?^${}()|[\]\\]/g,"\\$&");
const server=http.createServer(async(req,res)=>{
 let headers={"Access-Control-Allow-Origin":"*"};
 try{
   let pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
   const rules=parseRules(await readFile(path.join(root,"_headers"),"utf8"));
   for(const rule of rules){
     const re=new RegExp("^"+rule.pattern.split("*").map(escape).join(".*")+"$");
     if(re.test(pathname))Object.assign(headers,rule.headers);
   }
   if(req.method==="OPTIONS"){res.writeHead(204,headers);res.end();return;}
   if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405,{...headers,Allow:"GET, HEAD, OPTIONS"});res.end("Method not allowed");return;}
   let file=path.resolve(root,"."+pathname);
   if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403,headers);res.end("Forbidden");return;}
   let info=await stat(file).catch(()=>null);
   if(info?.isDirectory()){file=path.join(file,"index.html");info=await stat(file).catch(()=>null);}
   if(!info?.isFile()){res.writeHead(404,{...headers,"Content-Type":"text/plain; charset=utf-8"});res.end("Not found");return;}
   if(!headers["Content-Type"])headers["Content-Type"]=types[path.extname(file)]||"application/octet-stream";
   const data=await readFile(file);
   res.writeHead(200,{...headers,"Content-Length":data.length,"Cache-Control":"no-store"});
   res.end(req.method==="HEAD"?undefined:data);
 }catch(e){res.writeHead(400,headers);res.end("Bad request");}
});
server.listen(port,"127.0.0.1",()=>console.log(`CrossTime AI: http://127.0.0.1:${server.address().port}/`));
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>server.close(()=>process.exit(0)));
