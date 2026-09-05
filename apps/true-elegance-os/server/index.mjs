import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPlatform } from './platform.mjs';
import { createOpenClawHandler } from './openclaw.mjs';
import { createDiagnosticsHandler } from './diagnostics.mjs';

export function createApplication(options={}) {
  const env=options.env??process.env;
  const platform=createPlatform({...options,env});
  const openclaw=createOpenClawHandler({env,authorizeRequest:req=>platform.requireEntitlement(req)});
  const diagnostics=createDiagnosticsHandler({env});
  const dist=resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.ico':'image/x-icon'};
  const server=http.createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    try{
      if(await platform.handle(req,res))return;
      if(await diagnostics(req,res))return;
      if(await openclaw(req,res))return;
      const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(!pathname.startsWith('/api/')&&['GET','HEAD'].includes(req.method)&&existsSync(dist)){
        const filename=resolve(dist,pathname==='/'?'index.html':`.${pathname}`);
        if(filename.startsWith(dist+sep)&&existsSync(filename)&&statSync(filename).isFile()){
          res.setHeader('Content-Type',mime[extname(filename)]??'application/octet-stream');
          res.setHeader('Cache-Control',pathname.startsWith('/assets/')?'public,max-age=31536000,immutable':'no-cache');
          res.writeHead(200);if(req.method==='HEAD')res.end();else createReadStream(filename).pipe(res);return;
        }
      }
      res.writeHead(404,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{code:'not_found',message:'Endpoint not found.'}}));
    }catch{req.resume();if(!res.headersSent)res.writeHead(500,{'Content-Type':'application/json'});if(!res.writableEnded)res.end(JSON.stringify({error:{code:'server_error',message:'This request could not be completed.'}}));}
  });
  server.requestTimeout=120000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
  server.on('close',()=>platform.close());
  return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.TRUE_ELEGANCE_BRIDGE_PORT??5174);
 if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid application port.');
 const server=createApplication();
 server.on('error',()=>{console.error('The application server could not start. Check its configuration and port.');process.exitCode=1;});
 server.listen(port,'127.0.0.1',()=>console.log(`True Elegance OS account + AI service: http://127.0.0.1:${port}`));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),5000).unref();});
}
