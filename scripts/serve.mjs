import {createServer} from 'node:http'
import {createReadStream,realpathSync} from 'node:fs'
import {realpath,stat} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
import {pipeline} from 'node:stream'
import {fileURLToPath} from 'node:url'

const types={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8',
  '.json':'application/json','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml',
  '.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.webp':'image/webp','.avif':'image/avif'
}
const gitFile=/^\/git\/pitchin\/(HEAD|info\/refs|objects\/info\/packs|objects\/pack\/pack-[a-f0-9]{40}\.(pack|idx))$/

export function preview(folder='dist') {
  const root=realpathSync(folder)
  return async (req,res)=>{
    if(!['GET','HEAD'].includes(req.method))return res.writeHead(405,{Allow:'GET, HEAD'}).end()
    try {
      let name=decodeURIComponent(req.url.split('?')[0])
      if(!name.startsWith('/') || name.includes('//') || name.includes('/.') || name.includes('\\'))throw new Error()
      if(name==='/pitchin')return res.writeHead(302,{location:'/pitchin/'}).end()
      if(name.startsWith('/pitchin/'))name=name.slice('/pitchin'.length)
      if(name==='/')name='/index.html'
      const type=name.toLowerCase().startsWith('/git/')
        ? gitFile.test(name) && 'application/octet-stream'
        : types[extname(name)]
      const file=resolve(root,'.'+name)
      if(!type || !file.startsWith(root+sep) || await realpath(file)!==file)throw new Error()
      const info=await stat(file)
      if(!info.isFile())throw new Error()
      res.writeHead(200,{'Content-Type':type,'Content-Length':info.size,
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      if(req.method==='HEAD')return res.end()
      pipeline(createReadStream(file),res,()=>{})
    }catch{
      res.writeHead(404,{'Content-Type':'text/plain'})
      res.end('Not found')
    }
  }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const server=createServer(preview())
  server.listen(Number(process.env.PORT||4173),'127.0.0.1',()=>{
    console.log('Pitchin preview at http://127.0.0.1:'+server.address().port+'/pitchin/')
  })
}
