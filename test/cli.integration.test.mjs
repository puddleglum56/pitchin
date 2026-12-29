import test from 'node:test'
import assert from 'node:assert/strict'
import {execFile,execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,mkdirSync,existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {promisify} from 'node:util'
import board from '../project/board.json' with {type:'json'}
import {runCodex} from '../cli/runner.mjs'
import {originFor} from '../cli/registry.mjs'
import {openDatabase} from '../server/local.mjs'
import {createHandler} from '../server/worker.mjs'

const cli = resolve('cli/pitchin.mjs')
const read = path=>JSON.parse(readFileSync(path,'utf8'))
const user = {id:10,login:'donor',type:'User'}
const issue = {number:2,state:'open',labels:[{name:'pitchin:ready'}]}
const posix = {skip:process.platform==='win32',timeout:30_000}

// Isolated, disposable Git object database, including one unreferenced test
// revision. No fixture modifies a developer's Git repository or calls GitHub.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'pitchin-offline-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const client = join(dir,'client')
  cpSync('cli',join(client,'cli'),{recursive:true})
  cpSync('lib',join(client,'lib'),{recursive:true})
  mkdirSync(join(client,'project'))
  function configure(registry) {
    writeFileSync(join(client,'project/board.json'),JSON.stringify({...board,registry}))
  }
  configure()
  const source = join(dir,'source.git')
  const gitEnv = {PATH:process.env.PATH,HOME:dir,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'}
  const git = (args,input)=>execFileSync('git',args,{cwd:dir,env:gitEnv,input,encoding:'utf8'}).trim()
  git(['init','-q','--bare','--template=',source])
  const object = (type,input)=>git(['-C',source,'hash-object','-t',type,'--stdin','-w'],input)
  const blob = object('blob','offline fixture\n')
  const tree = git(['-C',source,'mktree'],'100644 blob '+blob+'\tREADME.md\n')
  const person = 'Fixture <fixture@example.invalid> 1700000000 +0000'
  const sha = object('commit','tree '+tree+'\nauthor '+person+'\ncommitter '+person+'\n\nfixture\n')
  function stub(name,body) {
    writeFileSync(join(dir,name),'#!'+process.execPath+'\n'+body,{mode:0o700})
  }
  const comments = join(dir,'comments.json')
  writeFileSync(comments,'[]')
  const env = {
    PATH:'.:'+dir+':'+process.env.PATH,HOME:dir,TMPDIR:dir,
    GH_TOKEN:'test-gh-secret',GITHUB_TOKEN:'test-github-secret',OPENAI_API_KEY:'test-api-key',
    GIT_DIR:source,GIT_INDEX_FILE:join(dir,'host-index'),GIT_WORK_TREE:source,
    GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'core.hooksPath',GIT_CONFIG_VALUE_0:dir,
    GIT_CONFIG_GLOBAL:join(dir,'host-config'),GIT_TEMPLATE_DIR:dir,GIT_SSH_COMMAND:'false'
  }
  writeFileSync(env.GIT_CONFIG_GLOBAL,'[url "file:///invalid"]\n  insteadOf = https://github.com/\n')
  // Restrict the shim to one local fetch. Every other command uses real git.
  stub('git',`
    const {spawnSync} = require('node:child_process')
    const args=process.argv.slice(2)
    const env=process.env
    if (env.GIT_DIR || env.GIT_WORK_TREE || env.GIT_TEMPLATE_DIR || env.GIT_CONFIG_COUNT ||
        env.GIT_INDEX_FILE || env.GIT_CONFIG_GLOBAL!=='/dev/null' || env.GIT_ALLOW_PROTOCOL!=='https' ||
        env.GH_TOKEN || env.PITCHIN_TOKEN || env.OPENAI_API_KEY || env.GIT_SSH_COMMAND) process.exit(99)
    if (args.includes('fetch')) {
      env.GIT_ALLOW_PROTOCOL='file'
      if (!args.includes('upstream')) process.exit(97)
      args[args.indexOf('upstream')]=${JSON.stringify(source)}
    }
    env.PATH=${JSON.stringify(process.env.PATH)}
    process.exit(spawnSync('git',args,{stdio:'inherit',env}).status ?? 98)
  `)
  stub('gh',`
    const fs=require('node:fs')
    if (!process.env.GH_TOKEN || process.env.PITCHIN_TOKEN || process.env.GIT_DIR) process.exit(96)
    const args=process.argv.slice(2)
    const route=args[4]
    const user=${JSON.stringify(user)}
    const file=${JSON.stringify(comments)}
    const comments=JSON.parse(fs.readFileSync(file))
    const now=new Date(Math.floor(Date.now()/1000)*1000).toISOString()
    let result
    if (route==='user') result=user
    else if (route.endsWith('/commits/main')) result={sha:'${sha}'}
    else if (route.includes('/contents/project/board.json?ref=${sha}')) result={content:'${Buffer.from(JSON.stringify(board)).toString('base64')}'}
    else if (route.endsWith('/issues/2')) result=${JSON.stringify(issue)}
    else if (route.includes('/issues/2/comments')) {
      if (args.includes('POST')) {
        result={id:comments.length+1,user,body:args.at(-1).slice(5),created_at:now,updated_at:now,
          issue_url:'https://api.github.com/repos/${board.repository}/issues/2',html_url:'https://github.com/example'}
        comments.push(result)
        fs.writeFileSync(file,JSON.stringify(comments))
      } else result=comments
    } else process.exit(95)
    console.log('HTTP/2 200 OK\\nDate: '+new Date().toUTCString()+'\\n\\n'+JSON.stringify(result))
  `)
  stub('codex',`
    const fs=require('node:fs')
    const args=process.argv.slice(2)
    if (process.env.GIT_DIR || process.env.PITCHIN_TOKEN || process.env.GH_TOKEN || process.env.OPENAI_API_KEY ||
        process.env.GITHUB_TOKEN || process.env.PATH.split(':').includes('.')) process.exit(94)
    if (args[0]==='--version') process.exit(0)
    const brief=fs.readFileSync(0,'utf8')
    if (!fs.readFileSync('README.md','utf8').includes('offline fixture')) process.exit(93)
    fs.writeFileSync(__dirname+'/run.json',JSON.stringify({args,brief,cwd:process.cwd()}))
    fs.mkdirSync('site')
    fs.writeFileSync('site/patch','test')
    fs.writeFileSync('outside','test')
    if (fs.existsSync(__dirname+'/fail')) process.exit(17)
  `)
  const run = (...args)=>promisify(execFile)(process.execPath,[join(client,'cli/pitchin.mjs'),...args],{cwd:dir,env,timeout:15_000})
  return {dir,sha,env,run,configure,comments:()=>read(comments)}
}

test('offline GitHub join, pinned Git checkout, sandbox flags and scoped review',posix,async t=>{
  const {dir,sha,run,comments} = fixture(t)
  const {stderr} = await run('join','2','--agent','codex','--yes')
  assert.match(stderr,new RegExp('Base commit · '+sha))
  assert.match(stderr,/OUT OF SCOPE · added outside/)
  assert.match(stderr,/added site\/patch/)
  const model = read(join(dir,'run.json'))
  assert.ok(model.cwd.startsWith(join(dir,'pitchin-2-')))
  assert.ok(model.args.includes('workspace-write'))
  assert.ok(model.args.includes('--no-subagents'))
  assert.ok(model.args.includes('sandbox_workspace_write.network_access=false'))
  assert.match(model.brief,/Pitchin task #2/)
  assert.deepEqual(comments().map(c=>c.body),['/pitchin claim 30'])
  assert.ok(!existsSync(join(dir,'host-index')))
  await run('release','2','--yes')
  assert.equal(comments()[1].body,'/pitchin release')
})

test('on model failure the exact claim is released and work remains available',posix,async t=>{
  const {dir,run,comments} = fixture(t)
  writeFileSync(join(dir,'fail'),'')
  await assert.rejects(run('join','2','--agent','codex','--yes'),error=>{
    assert.match(error.stderr,/Codex exited with code 17/)
    assert.match(error.stderr,/Released your reservation/)
    return true
  })
  assert.deepEqual(comments().map(c=>c.body),['/pitchin claim 30','/pitchin release'])
  assert.ok(existsSync(join(read(join(dir,'run.json')).cwd,'site/patch')))
})

test('the actual run deadline stops the process group even when a descendant ignores TERM',posix,async t=>{
  const {dir} = fixture(t)
  const child = `process.on('SIGTERM',()=>{}); setTimeout(()=>process.exit(),5000); setInterval(()=>require('node:fs').appendFileSync('beats','.'),20)`
  const parent = `require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(child)}],{stdio:'ignore'});process.stdin.resume()`
  const start = performance.now()
  const launch = (_,args,options)=>spawn(process.execPath,['-e',parent],options)
  await assert.rejects(runCodex(launch,dir,'test',800),/deadline reached/)
  assert.ok(performance.now()-start >= 780)
  const size = ()=>statSync(join(dir,'beats')).size
  const end = size()
  assert.ok(end>0)
  await sleep(150)
  assert.equal(size(),end)
})

test('registry origins reject insecure or ambiguous URLs and plans stay offline',async()=>{
  for (const url of ['http://example.org','https://token@example.org','https://example.org/secret','file:///tmp/']) {
    assert.throws(()=>originFor(url))
  }
  const {stdout} = await promisify(execFile)(process.execPath,[cli,'join','2','--plan','--registry','http://127.0.0.1:1'],{env:{PATH:''}})
  assert.match(stdout,/Offline preview/)
})

test('an invalid or unavailable board registry never falls back to GitHub comments',posix,async t=>{
  const {configure,run,comments} = fixture(t)
  for (const url of ['',null,42,'http://example.org','http://127.0.0.1:1']) {
    configure(url)
    await assert.rejects(run('join','2','--yes'))
  }
  assert.deepEqual(comments(),[])
})

test('board registry login, messages, claim and PR handoff work against the local worker',posix,async t=>{
  const {dir,run,env,configure,comments} = fixture(t)
  const DB = openDatabase()
  const handle = createHandler({read:async url=>{
    if (url.endsWith('/issues/comments/1')) return comments()[0]
    if (url.endsWith('/issues/2')) return issue
    if (url.endsWith('/pulls/7')) return {user,number:7,state:'open',base:{repo:{full_name:board.repository}}}
    throw new Error('Unexpected verification route')
  }})
  const requests=[]
  const server = createServer(async (req,res)=>{
    const method = req.method
    const chunks=[]
    for await (const chunk of req) chunks.push(chunk)
    const body = method==='POST'?Buffer.concat(chunks):undefined
    requests.push(JSON.stringify(req.headers)+(body||''))
    const response = await handle(new Request(endpoint+req.url,{method,headers:req.headers,body}),{DB})
    res.writeHead(response.status,Object.fromEntries(response.headers))
    res.end(await response.text())
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();DB.close()})
  const endpoint='http://127.0.0.1:'+server.address().port
  configure(endpoint)
  assert.match((await run('projects')).stdout,/pitchin/)
  const shipped = JSON.parse((await run('status','1','--json')).stdout)
  assert.equal(shipped.stage,'shipped')
  assert.equal(shipped.active,null)
  await assert.rejects(run('join','1','--yes'),/not approved/)
  assert.deepEqual(comments(),[])
  env.PITCHIN_TOKEN='pit_'+'a'.repeat(64)
  await assert.rejects(run('join','2','--yes'),/Pair PITCHIN_TOKEN/)
  env.PITCHIN_REGISTRY='http://127.0.0.1:1'
  await assert.rejects(run('join','2','--yes','--registry',endpoint),/Pair PITCHIN_TOKEN/)
  assert.ok(!requests.some(request=>request.includes(env.PITCHIN_TOKEN)))
  delete env.PITCHIN_TOKEN
  delete env.PITCHIN_REGISTRY
  await assert.rejects(run('join','2','--yes'),/Run pitchin login/)
  assert.deepEqual(comments(),[])
  // First-use join obtains separate consent for a login comment and the
  // reservation. Declining the latter leaves the session usable for later.
  const login = await promisify(execFile)(process.execPath,['--input-type=module','-e',`
    import {parse,execute} from './cli/commands.mjs'
    import {registryClient} from './cli/registry.mjs'
    import {workspace} from './cli/workspace.mjs'
    const args = parse(['join','2'],process.env,{registry:${JSON.stringify(endpoint)}})
    const registry = registryClient(args)
    const board = await registry.board()
    const io = workspace(board.repository,console.log)
    let count = 0
    const confirm = message=>{console.log(message); return ++count===1}
    try { await execute(board,args,{...io,registry,confirm}) }
    catch(error) { if (!error.message.includes('Cancelled') || count!==2) throw error }
  `],{env,timeout:10_000})
  assert.match(login.stdout,/Post a public GitHub login proof/)
  assert.match(login.stdout,/Signed in as @donor/)
  assert.match(login.stdout,/Reserve #2/)
  assert.match((await run('status','2')).stdout,/ready/)
  assert.match(comments()[0].body,/^\/pitchin login [a-f0-9]{64}$/)
  const folder = join(dir,'.pitchin')
  const session = join(folder,readdirSync(folder)[0])
  assert.equal(statSync(session).mode & 0o777,0o600)
  assert.ok(!login.stdout.includes(readFileSync(session,'utf8')))
  await run('message','2','update','A public note','--yes')
  const notes = JSON.parse((await run('messages','2','--json')).stdout)
  await run('message','2','answer','Handled','--reply-to',String(notes[0].id),'--yes')
  assert.match((await run('messages','2')).stdout,/Handled/)
  const claimed = await run('join','2','--yes')
  assert.match(claimed.stdout,/Pitchin task #2/)
  assert.doesNotMatch(claimed.stdout,/A public note|Handled/)
  assert.ok(!existsSync(join(dir,'run.json')))
  assert.match((await run('status','2')).stdout,/claimed/)
  assert.match((await run('handoff','2','7','--yes')).stdout,/Linked PR #7/)
  assert.match((await run('status','2')).stdout,/ready/)
  assert.doesNotMatch(requests.join(''),/test-gh-secret|test-github-secret|test-api-key/)
  assert.equal(comments().length,1)
})
