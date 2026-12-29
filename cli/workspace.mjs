import {execFileSync,spawn} from 'node:child_process'
import {mkdtempSync, readdirSync, lstatSync, rmSync} from 'node:fs'
import {tmpdir,devNull} from 'node:os'
import {join,resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import {serverClock} from './clock.mjs'
import {runCodex,agentEnv,gitDefaults} from './runner.mjs'

function call(file,args,env,timeout=45_000) {
  return execFileSync(file,args,{encoding:'utf8',timeout,killSignal:'SIGKILL',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe'],env})
}

// No inherited GIT_DIR, templates, URL rewrites, credential helpers or filters.
// Only public HTTPS repositories are eligible for this checkout.
export function gitEnv(env) {
  const {PATH,SystemRoot} = agentEnv(env)
  return {PATH,SystemRoot,...gitDefaults,GIT_ALLOW_PROTOCOL:'https'}
}

// Avoid executing Git against configuration an agent might have modified.
// This is a local review aid. A touched file may have identical final content.
function snapshot(dir, result=new Map(), prefix='') {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    if (!prefix && entry.name === '.git') continue
    const path = join(dir,entry.name)
    const key = prefix + entry.name
    if (entry.isDirectory()) snapshot(path,result,key+'/')
    else {
      const stat = lstatSync(path,{bigint:true})
      result.set(key,[stat.mode,stat.size,stat.ctimeNs,stat.ino].join('/'))
      if (result.size > 50_000) throw new Error('More than 50,000 files in the checkout; no file summary.')
    }
  }
  return result
}

const printable = value => value.replace(/[\p{Cc}\p{Cf}]/gu,'?')
function changes(before,after,task,log) {
  const paths = [...new Set([...before.keys(),...after.keys()])].filter(p=>before.get(p)!==after.get(p))
  const outside = p=>!task.paths.some(scope=>p===scope || (scope.endsWith('/') && p.startsWith(scope)))
  const warnings = paths.filter(outside)
  log('Files with metadata changes: '+paths.length+' total, '+warnings.length+' outside scope.')
  for (const p of [...warnings,...paths.filter(p=>!outside(p))].slice(0,40)) {
    const status = !before.has(p) ? 'added' : !after.has(p) ? 'removed' : 'touched'
    log((outside(p)?'OUT OF SCOPE · ':'')+status+' '+printable(p).slice(0,300))
  }
  if (paths.length>40) log('Only the first 40 paths are listed. Review the rest in the checkout.')
}

export function workspace(repository,log) {
  const clock = serverClock()
  const ghEnv = {...agentEnv(process.env),GH_PROMPT_DISABLED:'1',GH_NO_UPDATE_NOTIFIER:'1'}
  for (const key of ['GH_TOKEN','GITHUB_TOKEN','GH_CONFIG_DIR','DBUS_SESSION_BUS_ADDRESS']) {
    if (process.env[key]) ghEnv[key] = process.env[key]
  }
  const api = (route,extra=[]) => clock.read(call('gh',['api','--include','--hostname','github.com',route,...extra],ghEnv))
  const here = name => 'repos/' + repository + (name ? '/' + name : '')
  return {
    now:clock.now,log,
    read:name => api(here(name)),
    me:()=>api('user'),
    post:(route,body)=>api(here(route),['--method','POST','--raw-field','body=' + body]),
    prepare(task,agent) {
      if (agent === 'codex' && process.platform === 'win32') throw new Error('On Windows, choose manual mode or run Codex through WSL.')
      if (agent === 'codex') call('codex',['--version'],agentEnv(process.env))
      call('git',['--version'],gitEnv(process.env))
      const revision = api(here('commits/main')).sha
      if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error('GitHub didn’t return a full commit ID for main.')
      const manifest = api(here('contents/project/board.json?ref=' + revision))
      const latest = JSON.parse(Buffer.from(manifest.content,'base64').toString('utf8'))
      if (latest.repository !== repository || !isDeepStrictEqual(latest.tasks.find(t=>t.number===task.number),task)) {
        throw new Error('This task no longer matches the brief on main. Refresh and read it again before reserving.')
      }
      return revision
    },
    checkout(revision,task) {
      const path = mkdtempSync(resolve(tmpdir(),'pitchin-'+task.number+'-'))
      const git=(...args)=>call('git',['-c','core.hooksPath='+devNull,'-c','submodule.recurse=false',
        '-c','http.followRedirects=false','-C',path,...args],gitEnv(process.env),90_000)
      try {
        git('init','--template=','-q','-b','pitchin-'+task.number)
        git('remote','add','upstream','https://github.com/'+repository+'.git')
        git('fetch','--depth=1','--no-tags','upstream',revision)
        git('checkout','-q','-B','pitchin-'+task.number,revision)
        if (git('rev-parse','HEAD').trim()!==revision) throw new Error('The checkout is at the wrong commit. Pitchin won’t use it.')
        return path
      } catch (error) {
        rmSync(path,{recursive:true,force:true})
        throw error
      }
    },
    async run(path,brief,limit,task) {
      const start = performance.now()
      const before = snapshot(path)
      // HTTP Date has whole-second precision. Reserve one second for rounding.
      try { await runCodex(spawn,path,brief,limit-1000-(performance.now()-start)) }
      finally {
        try { changes(before,snapshot(path),task,log) }
        catch { log('No file summary available. Inspect the changes in the checkout.') }
      }
    }
  }
}
