// Publish only after a real Git client can clone the static files over HTTP.
import {execFile} from 'node:child_process'
import {createReadStream,lstatSync,mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join,sep} from 'node:path'
import {promisify} from 'node:util'
import {gitEnv,mirror} from '../git-host/mirror.mjs'

const exec=promisify(execFile)
const dest='dist/git/pitchin'
const branch='refs/heads/main'
const {GITHUB_ACTIONS,GITHUB_EVENT_NAME,GITHUB_REF,GITHUB_SHA}=process.env
if(GITHUB_ACTIONS && (GITHUB_REF!==branch || !['push','workflow_dispatch'].includes(GITHUB_EVENT_NAME)))
  throw new Error('Only a push or manual publish from main may build the Pages mirror.')

async function git(cwd,...args) {
  const env={...gitEnv,GIT_ALLOW_PROTOCOL:'http'}
  const {stdout}=await exec('git',args,{cwd,env,timeout:60_000})
  return stdout.trim()
}

async function smokeTest(temp,tip) {
  const files=new Map()
  for(const name of readdirSync(dest,{recursive:true})) {
    const file=join(dest,name)
    const stat=lstatSync(file)
    if(stat.isDirectory())continue
    const path=name.split(sep).join('/')
    if(!stat.isFile() || !/^(HEAD|info\/refs|objects\/info\/packs|objects\/pack\/pack-[a-f0-9]{40}\.(pack|idx))$/.test(path))
      throw new Error('Unexpected file in public mirror.')
    files.set('/git/pitchin/'+path,file)
  }
  const server=createServer((req,res)=>{
    const file=files.get(req.url.split('?')[0])
    if(!file)return res.writeHead(404).end()
    res.setHeader('Content-Type','application/octet-stream')
    createReadStream(file).pipe(res)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {
    await git(temp,'clone','http://127.0.0.1:'+server.address().port+'/git/pitchin','copy')
    const copy=join(temp,'copy')
    if(await git(copy,'rev-parse','HEAD')!==tip || await git(copy,'fsck','--strict','--full','--unreachable'))
      throw new Error('Static clone did not reproduce the published revision.')
  }finally{
    server.close()
  }
}

const head=await git('.','rev-parse','--verify','HEAD')
if((GITHUB_ACTIONS && GITHUB_SHA!==head) || await git('.','rev-parse',branch)!==head ||
   await git('.','rev-parse','--is-shallow-repository')!=='false')
  throw new Error('Use the full history of the main revision being published.')

const temp=mkdtempSync(join(tmpdir(),'pitchin-pages-'))
try {
  const bare=join(temp,'main.git')
  if(mirror('sync','.',bare)!==head || mirror('static',bare,dest)!==head)
    throw new Error('The main revision changed during export.')
  await smokeTest(temp,head)
  console.log('Verified a static Git clone at /git/pitchin for '+head)
}finally{
  rmSync(temp,{recursive:true,force:true})
}
