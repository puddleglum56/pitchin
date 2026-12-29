import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
const root=resolve('dist')
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.json':'application/json','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'}
const port=Number(process.env.PORT||4173)
createServer(async(req,res)=>{
  try {
    const url = new URL(req.url,'http://localhost')
    let name = decodeURIComponent(url.pathname)
    if(name==='/pitchin'){res.writeHead(302,{location:'/pitchin/'});res.end();return}
    if(name.startsWith('/pitchin/'))name=name.slice('/pitchin'.length)
    if(name==='/')name='/index.html'
    const file=resolve(root,'.'+name)
    if(!file.startsWith(root+sep)||!Object.hasOwn(types,extname(file)))throw new Error()
    const contents=await readFile(file)
    res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    res.end(contents)
  }catch{
    res.writeHead(404,{'Content-Type':'text/plain'})
    res.end('Not found')
  }
}).listen(port,'127.0.0.1',()=>console.log('Pitchin preview at http://127.0.0.1:'+port+'/pitchin/'))
