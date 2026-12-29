import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {gunzip} from 'node:zlib'
import {checkMirror,gitEnv} from './mirror.mjs'

const decompress=promisify(gunzip)
const maxRequest=4*1024*1024

// Git sometimes compresses large negotiations. Bound both representations.
// Pack responses stream directly from upload-pack with pipe backpressure.
async function readRequest(req) {
  const chunks=[]
  let bytes=0
  for await(const chunk of req.iterator({destroyOnReturn:false})) {
    bytes+=chunk.length
    if(bytes>maxRequest)throw new Error('Request too large')
    chunks.push(chunk)
  }
  const data=Buffer.concat(chunks)
  return req.headers['content-encoding']==='gzip'?decompress(data,{maxOutputLength:maxRequest}):data
}

export function createGitHandler(path) {
  const cwd=checkMirror(path)
  let active=0
  return async function gitRequest(req,res) {
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    const fail=status=>{
      if(res.headersSent)return res.destroy()
      res.writeHead(status,{'Content-Type':'text/plain'})
      res.end('Git request failed\n')
    }
    const advertise=req.method==='GET' && req.url==='/pitchin.git/info/refs?service=git-upload-pack'
    const rpc=req.method==='POST' && req.url==='/pitchin.git/git-upload-pack'
    if(!advertise && !rpc)return fail(404)
    if(rpc && (req.headers['content-type']!=='application/x-git-upload-pack-request' ||
       ![undefined,'identity','gzip'].includes(req.headers['content-encoding'])))return fail(415)
    if(Number(req.headers['content-length'])>maxRequest)return fail(413)
    if(active>=8)return fail(503)
    active++
    res.once('close',()=>active--)
    let input
    if(rpc) {
      try {
        input=await readRequest(req)
      }catch{
        return fail(400)
      }
      if(!input.length)return fail(400)
    }
    if(res.destroyed)return
    const v2=req.headers['git-protocol']==='version=2'
    const args=['-c','uploadpack.hideRefs=refs','-c','uploadpack.hideRefs=!refs/heads/main',
      'upload-pack','--stateless-rpc','--strict','--timeout=60']
    if(advertise)args.push('--advertise-refs')
    const child=spawn('git',[...args,'.'],{
      cwd,env:v2?{...gitEnv,GIT_PROTOCOL:'version=2'}:gitEnv,
      stdio:['pipe','pipe','ignore'],timeout:120_000
    })
    res.once('close',()=>{if(child.exitCode===null)child.kill()})
    child.once('error',()=>fail(500))
    child.once('close',code=>{
      if(!res.writableEnded && !res.destroyed) {
        if(code===0)res.end()
        else fail(400)
      }
    })
    res.setHeader('Content-Type','application/x-git-upload-pack-'+(advertise?'advertisement':'result'))
    if(advertise && !v2)res.write('001e# service=git-upload-pack\n0000')
    child.stdout.pipe(res,{end:false})
    child.stdin.on('error',()=>{}) // Early rejection by Git closes stdin.
    child.stdin.end(input)
  }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const server=createServer({requestTimeout:30_000},createGitHandler(process.argv[2]))
  server.listen(Number(process.env.PORT||9419),'127.0.0.1',()=>{
    console.log('http://127.0.0.1:'+server.address().port+'/pitchin.git')
  })
}
