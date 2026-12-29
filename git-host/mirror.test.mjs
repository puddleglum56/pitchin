import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile,execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {gzipSync} from 'node:zlib'
import {mirror,gitEnv} from './mirror.mjs'
import {createGitHandler} from './server.mjs'
import {preview} from '../scripts/serve.mjs'

const env={...gitEnv,GIT_ALLOW_PROTOCOL:'http:file'}
function git(cwd,...args) {
  return execFileSync('git',args,{cwd,env,encoding:'utf8',stdio:'pipe'}).trim()
}
function remote(cwd,...args) {
  return promisify(execFile)('git',args,{cwd,env,timeout:15_000})
}

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'pitchin git-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const src=join(root,'work')
  const bare=join(root,'mirror.git')
  git(root,'init','--template=','--initial-branch=main',src)
  git(src,'config','user.name','Mirror test')
  git(src,'config','user.email','test@example.invalid')
  function commit(text) {
    writeFileSync(join(src,'readme'),text)
    git(src,'add','.')
    git(src,'commit','-m',text)
    return git(src,'rev-parse','HEAD')
  }
  writeFileSync(join(src,'binary'),randomBytes(256*1024))
  commit('initial')
  git(src,'switch','-c','private')
  const secret=commit('draft')
  git(src,'tag','draft')
  git(src,'switch','main')
  const tip=commit('public')
  assert.equal(mirror('sync',src,bare),tip)
  return {root,src,bare,tip,secret,commit}
}

async function serve(t,handler,path='/pitchin.git') {
  const server=createServer(handler)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  return 'http://127.0.0.1:'+server.address().port+path
}

test('smart HTTP clones, shallow history, fetch after a live update and rejected push',async t=>{
  const {root,bare,src,tip,secret,commit}=fixture(t)
  assert.equal(mirror('sync',src,bare),tip)
  const url=await serve(t,createGitHandler(bare))
  const clone=join(root,'clone')
  await remote(root,'-c','protocol.version=2','clone',url,clone)
  assert.equal(git(clone,'rev-parse','HEAD'),tip)
  assert.equal(git(clone,'fsck','--full','--strict'),'')
  assert.throws(()=>git(clone,'cat-file','-e',secret))
  await remote(root,'-c','protocol.version=0','clone','--depth=1',url,'shallow')
  const shallow=join(root,'shallow')
  assert.equal(git(shallow,'rev-parse','--is-shallow-repository'),'true')
  assert.throws(()=>mirror('sync',shallow,join(root,'bad.git')))
  const next=commit('next')
  assert.equal(mirror('sync',src,bare),next)
  await remote(clone,'fetch')
  assert.equal(git(clone,'rev-parse','origin/main'),next)
  await assert.rejects(remote(src,'push',url,'private:refs/heads/unwanted'))
  assert.equal(git(bare,'for-each-ref','--format=%(refname)'),'refs/heads/main')
})

test('accept only Git read routes and bounded Git requests',async t=>{
  const {bare}=fixture(t)
  const url=await serve(t,createGitHandler(bare))
  const headers={'Content-Type':'application/x-git-upload-pack-request','Git-Protocol':'version=2'}
  for(const path of ['config','HEAD','objects/info/packs','info/refs?service=git-receive-pack',
    'info/refs?service=git-upload-pack&service=git-receive-pack','%2e%2e%2fconfig','git-upload-pack'])
    assert.equal((await fetch(url+'/'+path)).status,404)
  const post=(body,headers,path='git-upload-pack')=>fetch(url+'/'+path,{method:'POST',body,headers})
  assert.equal((await post('0000',headers,'git-receive-pack')).status,404)
  assert.equal((await post('0000',{})).status,415)
  assert.equal((await post('0000',{...headers,'Content-Encoding':'br'})).status,415)
  assert.equal((await post(gzipSync(Buffer.alloc(5*1024*1024)),{...headers,'Content-Encoding':'gzip'})).status,400)
  const packet='0014command=ls-refs\n00010000'
  const ls=await post(gzipSync(packet),{...headers,'Content-Encoding':'gzip'})
  assert.match(await ls.text(),/refs\/heads\/main/)
})

test('offline bundle restores independently and failed imports preserve published history',t=>{
  const {root,bare,src,tip,secret,commit}=fixture(t)
  const bundle=join(root,'backup.bundle')
  assert.equal(mirror('export',bare,bundle),tip)
  assert.throws(()=>mirror('export',bare,bundle))
  const invalid=join(root,'invalid.bundle')
  git(src,'bundle','create',invalid,'--all')
  assert.throws(()=>mirror('sync',invalid,bare))
  writeFileSync(invalid,readFileSync(bundle).subarray(0,512))
  assert.throws(()=>mirror('sync',invalid,bare))
  assert.throws(()=>mirror('sync','https://example.invalid/project.git',bare))
  assert.throws(()=>mirror('sync',src,src))
  assert.throws(()=>createGitHandler(src))
  git(src,'switch','-C','main','private')
  const rewrite=commit('unreviewed')
  assert.throws(()=>mirror('sync',src,bare),/fast-forward/)
  assert.equal(git(bare,'rev-parse','HEAD'),tip)
  for(const oid of [secret,rewrite])assert.throws(()=>git(bare,'cat-file','-e',oid))
  for(const dir of [src,bare])rmSync(dir,{recursive:true})
  const restored=join(root,'restored.git')
  assert.equal(mirror('sync',bundle,restored),tip)
  assert.equal(git(restored,'fsck','--full','--strict'),'')
  assert.equal(git(restored,'show','main:readme'),'public')
  assert.equal(git(restored,'remote'),'')
})

test('static HTTP clone contains only the five public files and main history',async t=>{
  const {root,bare,src,tip,secret,commit}=fixture(t)
  const next=commit('second release')
  assert.equal(mirror('sync',src,bare),next)
  git(bare,'config','test.private','do not export this configuration')
  const dist=join(root,'dist')
  const dir=join(dist,'git/pitchin')
  assert.equal(mirror('static',bare,dir),next)
  assert.throws(()=>mirror('static',bare,dir))
  let count=0
  for(const path of readdirSync(dir,{recursive:true,withFileTypes:true})) {
    if(path.isDirectory())continue
    const name=join(path.parentPath,path.name).slice(dir.length+1)
    assert.match(name,/^(HEAD|info\/refs|objects\/info\/packs|objects\/pack\/pack-[a-f0-9]{40}\.(pack|idx))$/)
    count++
  }
  assert.equal(count,5)
  writeFileSync(join(dist,'index.html'),'Board')
  writeFileSync(join(dir,'private.txt'),'Must stay private')
  const url=await serve(t,preview(dist),'/pitchin/git/pitchin')
  const base=new URL(url).origin
  assert.equal(await (await fetch(base+'/pitchin/')).text(),'Board')
  assert.equal((await fetch(base+'/git/pitchin/HEAD',{method:'HEAD'})).status,200)
  for(const path of ['private.txt','config','%2e%2e%2f%2e%2e%2findex.html','objects/info/alternates'])
    assert.equal((await fetch(url+'/'+path)).status,404)
  assert.equal((await fetch(url+'/git-receive-pack',{method:'POST'})).status,405)
  const clone=join(root,'published')
  await remote(root,'clone',url,clone)
  assert.equal(git(clone,'rev-parse','HEAD'),next)
  assert.equal(git(clone,'rev-parse','HEAD^'),tip)
  assert.equal(git(clone,'fsck','--full','--strict'),'')
  assert.throws(()=>git(clone,'cat-file','-e',secret))
})

test('Pages publishes only the full main revision and smoke-tests /git/pitchin',async t=>{
  const {root,src,secret,tip}=fixture(t)
  git(src,'update-ref','refs/pull/7/merge',secret)
  git(src,'config','http.https://github.com/.extraheader','AUTHORIZATION: private')
  const auth=join(root,'auth')
  writeFileSync(auth,'unreadable as a Git config')
  const build=(overrides={})=>promisify(execFile)(process.execPath,
    [join(import.meta.dirname,'../scripts/mirror-pages.mjs')],{
      cwd:src,timeout:15_000,
      env:{PATH:process.env.PATH,GIT_CONFIG_GLOBAL:auth,GIT_DIR:join(root,'unrelated'),
        GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/main',GITHUB_SHA:tip,...overrides}
    })
  await assert.rejects(build({GITHUB_EVENT_NAME:'pull_request'}),/Only a push/)
  await assert.rejects(build({GITHUB_REF:'refs/pull/7/merge'}),/Only a push/)
  await assert.rejects(build({GITHUB_SHA:secret}),/full history/)
  const {stdout}=await build()
  assert.match(stdout,/Verified a static Git clone at \/git\/pitchin/)
  const dir=join(src,'dist/git/pitchin')
  assert.equal(readFileSync(join(dir,'info/refs'),'utf8'),tip+'\trefs/heads/main\n')
  assert.equal(readFileSync(join(dir,'HEAD'),'utf8'),'ref: refs/heads/main\n')
  assert.deepEqual(readdirSync(dir).sort(),['HEAD','info','objects'])
})
