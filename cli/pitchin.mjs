#!/usr/bin/env node
import {execFileSync,spawn} from 'node:child_process'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import board from '../project/board.json' with {type:'json'}
import {parse,execute} from './commands.mjs'
import {validateBoard} from '../lib/protocol.mjs'
import {runCodex} from './runner.mjs'
import {serverClock} from './clock.mjs'

function call(file,args,options={}) {
  return execFileSync(file,args,{encoding:'utf8',timeout:45_000,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe'],...options})
}

const repo = 'repos/' + board.repository
const clock = serverClock()
const api = (route,extra=[]) => clock.read(call('gh',['api','--include','--hostname','github.com', route,...extra]))
const here = name => repo + (name ? '/' + name : '')
const io = {
  now:clock.now,
  read:name => api(here(name)),
  me:()=>api('user'),
  post:(route,body)=>api(here(route),['--method','POST','--raw-field','body=' + body]),
  log:line=>console.error(line),
  async confirm(message) {
    if (!process.stdin.isTTY) throw new Error('A terminal is required for confirmation. Review the plan before using --yes.')
    const rl = createInterface({input:process.stdin,output:process.stderr})
    try { return /^y(es)?$/i.test((await rl.question(message+' [y/N] ')).trim()) }
    finally { rl.close() }
  },
  prepare(task,agent) {
    if (agent === 'codex' && process.platform === 'win32') throw new Error('Use manual mode on Windows or run in WSL.')
    if (agent === 'codex') call('codex',['--version'])
    call('git',['--version'])
    const revision = api(here('commits/main')).sha
    if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error('Cannot identify the project revision.')
    const manifest = api(here('contents/project/board.json?ref=' + revision))
    const latest = JSON.parse(Buffer.from(manifest.content,'base64').toString('utf8'))
    if (latest.repository !== board.repository || JSON.stringify(latest.tasks.find(t=>t.number===task.number)) !== JSON.stringify(task)) {
      throw new Error('The approved brief changed. Refresh the board to get the newest command.')
    }
    return revision
  },
  checkout(revision,task) {
    const path = mkdtempSync(join(tmpdir(),'pitchin-'+task.number+'-'))
    const git=(...args)=>call('git',['-c','core.hooksPath=/dev/null','-c','submodule.recurse=false','-C',path,...args],
      {env:{...process.env,GIT_TERMINAL_PROMPT:'0'},timeout:90_000})
    git('init','-q','-b','pitchin-'+task.number)
    git('remote','add','upstream','https://github.com/'+board.repository+'.git')
    git('fetch','--depth=1','--no-tags','upstream',revision)
    git('checkout','-q','-B','pitchin-'+task.number,revision)
    if (git('rev-parse','HEAD').trim()!==revision) throw new Error('Checkout changed unexpectedly. Stopping.')
    return path
  },
  run:(path,brief,limit)=>runCodex(spawn,path,brief,limit)
}

try {
  validateBoard(board)
  const result = await execute(board,parse(process.argv.slice(2)),io)
  console.log(typeof result==='string' ? result : JSON.stringify(result,null,2))
} catch (error) {
  let message = error.message
  if (error.code==='ENOENT' && error.path) message = 'Missing executable: ' + error.path + '.'
  else if (error.stderr) {
    // Never copy arbitrary API bodies or a full command line to error telemetry.
    message = String(error.stderr).trim().split('\n').slice(0,2).join(' ').replace(/[\x00-\x1f\x7f]/g,' ').slice(0,360) || 'External command failed.'
  }
  console.error('Pitchin · '+message)
  process.exitCode = 1
}
