import {delimiter,isAbsolute} from 'node:path'
import {devNull} from 'node:os'

// Relative PATH entries would allow a checkout to supply git, gh or codex.
export function agentEnv(env) {
  const keys = ['HOME','USER','LOGNAME','LANG','SHELL','TERM','TMPDIR','CODEX_HOME','XDG_CONFIG_HOME','XDG_RUNTIME_DIR','SystemRoot','USERPROFILE','TMP','TEMP']
  const result = Object.fromEntries(keys.filter(k=>env[k]!==undefined).map(k=>[k,env[k]]))
  if (env.PATH) {
    const dirs = env.PATH.split(delimiter).filter(isAbsolute)
    if (!dirs.length) throw new Error('PATH must contain at least one absolute directory.')
    result.PATH = dirs.join(delimiter)
  }
  return result
}

export const gitDefaults = {
  GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_GLOBAL:devNull,GIT_CONFIG_NOSYSTEM:'1',GIT_ATTR_NOSYSTEM:'1'
}

// A process deadline is distinct from a billing cap or a security boundary.
// Keep the entire group under supervision even if its leader exits first.
export function runCodex(spawn,cwd,brief,limit) {
  if (process.platform === 'win32') throw new Error('On Windows, choose manual mode or run Codex through WSL.')
  if (!Number.isFinite(limit) || limit <= 0 || limit > 3_600_000) throw new Error('There’s no valid time left for a Codex run.')
  return new Promise((resolve,reject)=>{
    const child = spawn('codex',[
      'exec','--ephemeral','--ignore-user-config','--no-subagents','--no-read-memories',
      '--sandbox','workspace-write','--web-search','disabled',
      '-c','approval_policy="never"','-c','sandbox_workspace_write.network_access=false',
      '-c','sandbox_workspace_write.exclude_slash_tmp=true','-c','sandbox_workspace_write.exclude_tmpdir_env_var=true','-'
    ],{cwd, env:{...agentEnv(process.env),...gitDefaults},stdio:['pipe','inherit','inherit'],shell:false,detached:true})
    const handlers = ['SIGINT','SIGTERM','SIGHUP']
    let cause, killTimer
    function signal(name) {
      if (!child.pid) return
      try { process.kill(-child.pid,name) }
      catch (error) {
        if (error.code !== 'ESRCH') {
          cause ??= new Error('Pitchin couldn’t stop the whole Codex group. Check which processes are still running.')
          if (child.exitCode === null && !child.signalCode) child.kill(name)
        }
      }
    }
    function stop(message) {
      if (cause) return
      cause = new Error(message)
      signal('SIGTERM')
      killTimer = setTimeout(()=>signal('SIGKILL'),3000)
    }
    const interrupt = ()=>stop('The run was interrupted.')
    for (const name of handlers) process.on(name,interrupt)
    const timeout = setTimeout(()=>stop('Reservation time is up. Inspect any local changes.'),limit)
    child.once('error',error=>{cause ??= error})
    child.once('close',(code,name)=>{
      clearTimeout(timeout)
      clearTimeout(killTimer)
      signal('SIGKILL')
      for (const name of handlers) process.off(name,interrupt)
      if (cause) reject(cause)
      else if (code !== 0) reject(new Error('Codex stopped with '+(name || 'code '+code)+'. Check the checkout for partial work.'))
      else resolve()
    })
    child.stdin.on('error',()=>stop('Couldn’t pass the brief to Codex.'))
    child.stdin.end(brief)
  })
}
