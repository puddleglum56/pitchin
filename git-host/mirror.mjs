import {execFileSync} from 'node:child_process'
import {existsSync,linkSync,mkdirSync,mkdtempSync,readdirSync,realpathSync,renameSync,rmSync,statSync} from 'node:fs'
import {devNull} from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const main='refs/heads/main'

// Do not inherit credentials, Git directory overrides, URL rewrites or tracing.
export const gitEnv={
  PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,
  GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:devNull,GIT_ALLOW_PROTOCOL:'file',
  GIT_NO_LAZY_FETCH:'1',GIT_NO_REPLACE_OBJECTS:'1',GIT_TERMINAL_PROMPT:'0'
}

function git(cwd,...args) {
  return execFileSync('git',['--git-dir=.',...args],{
    cwd,env:gitEnv,encoding:'utf8',stdio:['ignore','pipe','pipe']
  }).trim()
}

export function checkMirror(path) {
  const dir=realpathSync(path)
  if(git(dir,'rev-parse','--is-bare-repository')!=='true' ||
     git(dir,'config','--local','--get','pitchin.mirror')!=='true' ||
     git(dir,'symbolic-ref','HEAD')!==main ||
     git(dir,'for-each-ref','--format=%(refname)')!==main)
    throw new Error('Expected a dedicated Pitchin public mirror with only main.')
  return dir
}

function fetchMain(dir,source) {
  git(dir,'-c','fetch.fsckObjects=true','-c','fetch.unpackLimit=1','fetch',
    '--no-tags','--no-recurse-submodules','--no-write-fetch-head','--no-auto-maintenance',
    '--atomic','--',source,main+':'+main)
}

// Stage and verify before touching a live mirror. A bundle can contain objects
// outside the requested ref, and a rejected fetch can leave objects behind.
function stage(source,temp) {
  const dir=join(temp,'repository')
  mkdirSync(dir)
  git(dir,'init','--bare','--initial-branch=main','--template=')
  const stat=statSync(source)
  if(stat.isFile())git(dir,'bundle','verify',source)
  else if(!stat.isDirectory())throw new Error('Choose a local Git directory or a bundle file.')
  fetchMain(dir,source)
  const tip=git(dir,'rev-parse','--verify',main+'^{commit}')
  if(git(dir,'for-each-ref','--format=%(refname)')!==main ||
     git(dir,'rev-parse','--is-shallow-repository')!=='false' ||
     git(dir,'fsck','--strict','--full','--unreachable'))
    throw new Error('Expected complete history with only objects reachable from main.')
  return {dir,tip}
}

function staticFiles(dir,temp,output) {
  git(dir,'update-server-info')
  const files=join(temp,'public')
  const packs=readdirSync(join(dir,'objects/pack')).filter(name=>/^pack-[0-9a-f]{40}\.pack$/.test(name))
  if(!packs.length)throw new Error('No Git pack to publish.')
  const paths=['HEAD','info/refs','objects/info/packs']
  for(const name of packs)paths.push('objects/pack/'+name,'objects/pack/'+name.replace(/\.pack$/,'.idx'))
  for(const path of paths) {
    mkdirSync(dirname(join(files,path)),{recursive:true})
    renameSync(join(dir,path),join(files,path))
  }
  renameSync(files,output)
}

export function mirror(command,from,to) {
  if(!['sync','export','static'].includes(command)||!from||!to)
    throw new Error('Usage: node git-host/mirror.mjs <sync|export|static> <local-source> <destination>')
  const source=command==='sync'?realpathSync(from):checkMirror(from)
  const output=resolve(to)
  const existing=existsSync(output)
  if(existing && command!=='sync')throw new Error('Choose a new destination.')
  if(existing)checkMirror(output)
  mkdirSync(dirname(output),{recursive:true})
  const temp=mkdtempSync(join(dirname(output),'.pitchin-'))
  try {
    if(command==='export') {
      const file=join(temp,'main.bundle')
      git(source,'bundle','create',file,main,'HEAD')
      const {tip}=stage(file,temp)
      linkSync(file,output)
      return tip
    }
    const {dir,tip}=stage(source,temp)
    if(command==='static')staticFiles(dir,temp,output)
    else if(existing) {
      const previous=git(output,'rev-parse',main)
      if(previous===tip)return tip
      try {
        git(dir,'merge-base','--is-ancestor',previous,tip)
      }catch{
        throw new Error('Refusing to replace main. The update must be a fast-forward.')
      }
      fetchMain(output,dir)
    }else{
      git(dir,'config','pitchin.mirror','true')
      renameSync(dir,output)
    }
    return tip
  }finally{
    rmSync(temp,{recursive:true,force:true})
  }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    console.log(mirror(...process.argv.slice(2)))
  }catch(error) {
    console.error(error.message)
    process.exitCode=1
  }
}
