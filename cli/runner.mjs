// A process deadline is distinct from a billing cap or a security boundary.
// The model always gets a checked-in brief. No issue text enters the prompt.
export function agentEnv(env) {
  const keys = ['PATH','HOME','USER','LOGNAME','LANG','SHELL','TERM','TMPDIR','CODEX_HOME','XDG_CONFIG_HOME','XDG_RUNTIME_DIR','SystemRoot','USERPROFILE','TMP','TEMP']
  return Object.fromEntries(keys.filter(k=>env[k]!==undefined).map(k=>[k,env[k]]))
}

export function runCodex(spawn,cwd,brief,limit) {
  if (process.platform === 'win32') throw new Error('Use manual mode on Windows or run in WSL.')
  return new Promise((resolve,reject)=>{
    const child = spawn('codex',[
      'exec','--ephemeral','--ignore-user-config','--ignore-rules','--no-subagents',
      '--sandbox','workspace-write','--web-search','disabled',
      '-c','approval_policy="never"','-c','sandbox_workspace_write.network_access=false','-'
    ],{cwd, env:agentEnv(process.env),stdio:['pipe','inherit','inherit'],shell:false,detached:true})
    let cause = null
    let killTimer
    const signal = name => {
      if (child.pid && child.exitCode===null && !child.signalCode) {
        try { process.kill(-child.pid,name) } catch(e) { if(e.code!=='ESRCH') child.kill(name) }
      }
    }
    const stop = reason => {
      if (cause) return
      cause = reason
      signal('SIGTERM')
      killTimer = setTimeout(()=>signal('SIGKILL'),3000)
    }
    const interrupted = ()=>stop('Stopped by user.')
    process.once('SIGINT',interrupted)
    process.once('SIGTERM',interrupted)
    const timeout = setTimeout(()=>stop('Reservation deadline reached. Check your local diff.'),limit)
    function finish(error) {
      clearTimeout(timeout)
      clearTimeout(killTimer)
      process.off('SIGINT',interrupted)
      process.off('SIGTERM',interrupted)
      if (error) reject(error)
      else resolve()
    }
    child.once('error',finish)
    child.once('close',code=>finish(cause || code!==0 ? new Error(cause || 'Codex exited with code '+code+'. Check the checkout and your claim.') : null))
    child.stdin.on('error',err=>{if(err.code!=='EPIPE') stop('Failed to deliver the task brief.')})
    child.stdin.end(brief)
  })
}
