import {createHash,randomBytes} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {mkdirSync,lstatSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {validateBoard} from '../lib/protocol.mjs'
import {confirm} from './commands.mjs'

const hash = text=>createHash('sha256').update(text).digest('hex')
const tokenPattern = /^pit_[a-f0-9]{64}$/

export function originFor(value) {
  let url
  try { url = new URL(value) } catch { throw new Error('Cannot read the registry address as a URL.') }
  const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
  if ((!local && !/^[a-z0-9.-]+$/i.test(url.hostname)) || url.username || url.password || url.pathname!=='/' || url.search || url.hash ||
      (url.protocol!=='https:' && !(local && url.protocol==='http:'))) {
    throw new Error('Give the registry address as scheme and host, with no login, path, query or fragment. Use HTTPS unless the host is loopback.')
  }
  return url.origin
}

function credentials(origin,project,repository) {
  const folder = join(homedir(),'.pitchin')
  const file = join(folder,hash([origin,project,repository].join('\n'))+'.token')
  function check(path,dir) {
    const stat = lstatSync(path)
    if (!(dir ? stat.isDirectory() : stat.isFile()) ||
        (process.getuid && (stat.uid!==process.getuid() || (stat.mode & 0o077)))) {
      throw new Error('Check ~/.pitchin: the directory and token files must belong to you, with no group or other access.')
    }
  }
  return {
    prepare() {
      mkdirSync(folder,{recursive:true,mode:0o700})
      check(folder,true)
    },
    save(token) {
      if (!tokenPattern.test(token)) throw new Error('The registry returned a token in an unexpected format.')
      check(folder,true)
      const temp = file+'.'+randomBytes(12).toString('hex')
      writeFileSync(temp,token,{mode:0o600,flag:'wx'})
      renameSync(temp,file)
    },
    read() {
      const {PITCHIN_TOKEN,PITCHIN_REGISTRY,PITCHIN_PROJECT='pitchin'} = process.env
      if (PITCHIN_TOKEN) {
        if (!PITCHIN_REGISTRY || originFor(PITCHIN_REGISTRY)!==origin || PITCHIN_PROJECT!==project) {
          throw new Error('PITCHIN_TOKEN needs an explicit PITCHIN_REGISTRY and the matching project. Unset the token to use your saved login.')
        }
        if (!tokenPattern.test(PITCHIN_TOKEN)) throw new Error('PITCHIN_TOKEN doesn’t look like a Pitchin token.')
        return PITCHIN_TOKEN
      }
      try {
        check(folder,true)
        check(file,false)
        const token = readFileSync(file,'utf8')
        if (tokenPattern.test(token)) return token
      } catch (error) { if (error.code!=='ENOENT') throw error }
      throw Object.assign(new Error('No saved login here. Use pitchin login ISSUE_NUMBER --registry '+origin+' --project '+project+' first.'),{status:401})
    }
  }
}

function reservation(lease) {
  if (lease===null) return null
  const until = Date.parse(lease?.expiresAt)
  if (!Number.isSafeInteger(lease?.id) || !lease.login || !Number.isFinite(until)) throw new Error('The registry sent a reservation without a valid number, owner or expiry.')
  return {...lease,user:lease.login,until}
}

export function registryClient(args) {
  const origin = originFor(args.registry)
  const project = args.project
  const base = '/v1/projects/'+project
  const path = number => base+'/tasks/'+number
  let session,board,initial,offset = 0
  const now = ()=>Date.now()+offset
  async function request(route,body,auth=false) {
    const headers = {'Accept':'application/json'}
    if (auth) headers.Authorization = 'Bearer '+session.read()
    if (body) headers['Content-Type'] = 'application/json'
    const started = Date.now()
    const response = await fetch(origin+route,{redirect:'error',signal:AbortSignal.timeout(15_000),
      method:body?'POST':'GET',body:JSON.stringify(body),headers})
    const date = Date.parse(response.headers.get('date'))
    if (Number.isFinite(date)) offset = date-started
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body ?? []) {
      bytes += chunk.length
      if (bytes > 4*1024*1024) throw new Error('The registry reply exceeds 4 MiB.')
      chunks.push(chunk)
    }
    let data
    try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) }
    catch { throw new Error('The registry reply isn’t JSON.') }
    if (!response.ok) {
      const message = String(data?.error || 'The registry gave no reason for this error.').slice(0,240).replace(/pit_[\da-f]{64}/g,'[redacted]')
      throw Object.assign(new Error('Registry '+response.status+' · '+message),{status:response.status})
    }
    return data
  }
  async function read() {
    const data = await request(base)
    const info = data.project
    if (info?.id !== project || typeof info.repository !== 'string' || !/^[a-z\d-]+\/[a-z\d_.-]+$/i.test(info.repository) ||
        /\/(?:\.|\.\.)$/.test(info.repository)) throw new Error('The registry returned a different project ID or an invalid repository.')
    const manifest = validateBoard({...info,tasks:data.tasks.map(({lease,...task})=>task)})
    if (board && !isDeepStrictEqual(board,manifest)) throw new Error('The manifest changed while the command was running. Read the current brief before continuing.')
    board = manifest
    return data.tasks.map(({lease,...task})=>{
      const active = reservation(lease)
      return {...task,active,stage:active && task.stage==='ready' ? 'claimed' : task.stage}
    })
  }
  async function me() {
    const {login} = await request('/v1/me?project='+project,undefined,true)
    if (!login || typeof login!=='string') throw new Error('No account name in the registry reply.')
    return {login,id:login}
  }
  return {
    origin,now,
    async me(task,io) {
      try { return await me() }
      catch (error) {
        if (args.command!=='join' || args.yes || error.status!==401 || process.env.PITCHIN_TOKEN) throw error
        io.log(await this.communicate(task,{...args,command:'login'},io))
        return me()
      }
    },
    async projects() {
      const {projects} = await request('/v1/projects')
      return args.json ? projects : projects.map(p=>p.id+' · '+p.name+' · '+p.repository).join('\n')
    },
    async board() {
      initial = await read()
      session = credentials(origin,project,board.repository)
      return board
    },
    list:()=>initial,
    async live(task) {
      const current = (await read()).find(t=>t.number===task.number)
      return {active:current.active,stage:task.stage}
    },
    async claim(task,minutes) {
      const {lease} = await request(path(task.number)+'/claim',{minutes},true)
      return reservation(lease).id
    },
    async finish(task,leaseId,pr) {
      const action = pr ? 'handoff' : 'release'
      await request(path(task.number)+'/'+action,pr?{leaseId,pr}:{leaseId},true)
      return (pr?'Recorded PR #'+pr+' and freed':'Freed')+' #'+task.number+'.'
    },
    async communicate(task,args,io) {
      const {command,number,kind,body,replyTo,before} = args
      const route = path(number)+'/messages'
      if (command==='messages') {
        const {messages} = await request(route+(before?'?before='+before:''))
        if (args.json) return messages
        return messages.map(m=>'#'+m.id+' · @'+m.login+' · '+m.kind+(m.replyTo?' → #'+m.replyTo:'')+' · '+m.createdAt+'\n  '+m.body.replaceAll('\n','\n  ')).join('\n') || 'No notes on this page.'
      }
      const target = board.repository+'#'+number+' on '+origin+'/'+project
      if (command==='message') {
        const actor = await me()
        await confirm(io,args,'Anyone can read this note for '+target+'. Leave out credentials and private logs.\n'+body+'\nPublish as @'+actor.login+' ('+kind+(replyTo?', reply to #'+replyTo:'')+')?')
        const {message} = await request(route,{kind,body,replyTo},true)
        return 'Published note #'+message.id+' for issue #'+number+'.'
      }
      const actor = await io.me()
      if (actor.type!=='User') throw new Error('Sign in to gh with your own GitHub user account.')
      await confirm(io,args,'Registry: '+origin+', project: '+project+'. Your GitHub token stays with gh. The sign-in comment stays public even if you decline the reservation.\nPost a public sign-in comment as @'+actor.login+' on '+board.repository+'#'+number+' and save the session token in ~/.pitchin?')
      session.prepare()
      const secret = randomBytes(32).toString('hex')
      const proof = hash([origin,project,secret].join('\n'))
      const comment = await io.post('issues/'+number+'/comments','/pitchin login '+proof)
      io.log('Public sign-in comment: '+comment.html_url)
      const result = await request('/v1/session',{project,number,commentId:comment.id,secret})
      if (result.login!==actor.login) throw new Error('The registry session belongs to a different GitHub login.')
      session.save(result.token)
      return 'Session for @'+actor.login+' until '+result.expiresAt+'.'
    }
  }
}
