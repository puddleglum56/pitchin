import {MINUTES, replay, stageFor, taskBrief} from '../lib/protocol.mjs'
import {currentTasks, eventsFor, snapshot} from '../lib/github.mjs'

export const help = `Pitchin CLI

  pitchin list [--json]                    List tasks and who holds them
  pitchin show NUMBER [--minutes 20]       Read the scope and checks
  pitchin status NUMBER [--json]           Check who holds a task and until when
  pitchin join NUMBER [--minutes 20]       Reserve a task and check out the code
  pitchin release NUMBER                   End your reservation
  pitchin handoff NUMBER PR_NUMBER         Link your open PR and end the reservation

Join options
  --agent manual|codex     Print the brief (default) or start local Codex
  --minutes 10|20|30|45|60 Set the reservation length, including checkout time
  --plan                   Read the brief offline. No reservation or model run.
  --yes                    Skip confirmation for the public write and any Codex run

Registry commands · use the board default or --registry URL [--project ID]
  pitchin projects                         List projects and repositories
  pitchin login NUMBER                     Post a public login proof on a GitHub issue
  pitchin messages NUMBER [--before ID]    Read up to 50 public messages
  pitchin message NUMBER KIND "TEXT"       Post publicly. Add --reply-to ID to reply.
  Kinds: update, question, blocker, answer, handoff

Reservations are public. Without a registry, Pitchin posts GitHub issue comments.
Check the brief and license before joining. The timer cannot cap model charges.
Pitchin does not commit, push, merge or upload your transcript.`

const kinds = ['update','question','blocker','answer','handoff']
function validId(value) {
  return /^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value)
}

export function parse(argv,env={},board={}) {
  const [command = 'help', ...args] = argv
  if (['help','-h','--help'].includes(command)) return {command:'help'}
  const options = {
    list:['json'], show:['minutes','json'], status:['json'],
    join:['agent','minutes','yes','plan'], release:['yes'], handoff:['yes'],
    projects:['json'], login:['yes'], messages:['before','json'], message:['reply-to','yes']
  }
  if (!Object.hasOwn(options,command)) throw new Error('Unknown command. Run pitchin help.')
  const flags = {agent:'manual',registry:env.PITCHIN_REGISTRY ?? board.registry,project:env.PITCHIN_PROJECT}
  const positional = []
  const seen = new Set()
  while (args.length) {
    const arg = args.shift()
    if (!arg.startsWith('-')) { positional.push(arg); continue }
    const key = arg.slice(2)
    if (!arg.startsWith('--') || ![...options[command],'registry','project'].includes(key) || seen.has(key)) {
      throw new Error('Unknown or repeated option for ' + command + '.')
    }
    seen.add(key)
    if (['plan','yes','json'].includes(key)) { flags[key]=true; continue }
    const value = args.shift()
    if (!value || value.startsWith('-')) throw new Error('Missing value for '+arg+'.')
    if (key === 'minutes') {
      if (!MINUTES.includes(+value)) throw new Error('Set --minutes to ' + MINUTES.join(', ') + '.')
      flags.minutes = +value
    } else if (key === 'agent') {
      if (!['manual','codex'].includes(value)) throw new Error('Use --agent manual or --agent codex.')
      flags.agent = value
    } else if (key === 'before' || key === 'reply-to') {
      if (!validId(value)) throw new Error('Expected a positive message ID.')
      flags[key==='before'?'before':'replyTo'] = +value
    } else flags[key] = value
  }
  if (flags.registry!==undefined && (typeof flags.registry!=='string' || !flags.registry.trim())) {
    throw new Error('A configured registry must be a valid URL.')
  }
  if (!flags.registry && (env.PITCHIN_TOKEN || flags.project || ['projects','login','messages','message'].includes(command))) {
    throw new Error('No registry configured. Supply --registry URL.')
  }
  flags.project ??= 'pitchin'
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(flags.project)) throw new Error('Invalid project ID.')
  if (command==='message') {
    if (positional.length !== 3 || !kinds.includes(positional[1])) throw new Error('Expected NUMBER KIND "TEXT". Run pitchin help.')
    flags.body = positional.pop().trim()
    flags.kind = positional.pop()
    if (!flags.body || flags.body.length>1000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(flags.body)) throw new Error('Use 1–1000 characters of plain text.')
    if (/(?:pit_|gh[pousr]_|github_pat_)[a-z0-9_]{16,}/i.test(flags.body)) throw new Error('Remove credentials from the message.')
  }
  const n = ['list','projects'].includes(command) ? 0 : command === 'handoff' ? 2 : 1
  if (positional.length !== n || positional.some(x=> !/^[1-9]\d{0,8}$/.test(x))) {
    throw new Error('Expected ' + n + ' positive issue or PR numbers. Run pitchin help.')
  }
  return {command, number:Number(positional[0]), pr:Number(positional[1]), ...flags}
}

export async function live(task, io) {
  const issue = await io.read('issues/' + task.number)
  const events = task.stage === 'ready' ? await eventsFor(io.read, task.number) : []
  return {stage:stageFor(task, issue), ...replay(events, io.now())}
}

function githubQueue(board,io) {
  const post = (task,text) => io.post('issues/' + task.number + '/comments', text)
  return {
    now:io.now,
    list:async()=>currentTasks(board,await snapshot(board,io.read),io.now()),
    live:task=>live(task,io),
    async me() {
      const me = await io.me()
      if (me.type !== 'User' || !Number.isSafeInteger(me.id)) throw new Error('Use a personal GitHub account.')
      return me
    },
    async claim(task,minutes,me,fresh) {
      const today = Math.floor(io.now()/86_400_000)
      const used = fresh.history.filter(e=>e.user===me.id && e.action==='claim' && Math.floor(e.time/86_400_000)===today)
        .reduce((sum,event)=>sum+event.minutes,0)
      if (used + minutes > 60) throw new Error('This claim would exceed 60 minutes for this task today. The limit resets at midnight UTC.')
      const claim = await post(task,'/pitchin claim ' + minutes)
      io.log('Public claim · ' + claim.html_url)
      return claim.id
    },
    async finish(task,lease,pr) {
      return (await post(task,pr ? '/pitchin handoff #' + pr : '/pitchin release')).html_url
    },
    async verifyPR(pr,me) {
      const pull = await io.read('pulls/' + pr)
      if (pull.state!=='open' || pull.user?.id!==me.id || pull.base?.repo?.full_name!==board.repository) {
        throw new Error('Link your own open pull request in this repository.')
      }
    }
  }
}

function line(task) {
  return `#${task.number} [${task.stage}] ${task.title}` + (task.active ? ' · @' + task.active.login : '')
}

export async function confirm(io, args, message) {
  if (!args.yes && !await io.confirm(message)) throw new Error('Cancelled before posting.')
}

export async function execute(board, args, io) {
  const {command,number,pr,agent} = args
  if (command === 'help') return help
  const queue = io.registry ?? githubQueue(board,io)
  if (command === 'list') {
    const tasks = await queue.list()
    return args.json ? tasks : tasks.map(line).join('\n')
  }
  const task = board.tasks.find(t => t.number === number)
  if (!task) throw new Error('Task #'+number+' is missing from the reviewed board. Run pitchin list.')
  if (['messages','message','login'].includes(command)) return queue.communicate(task,args,io)
  const minutes = args.minutes ?? task.minutes
  const brief = task.stage === 'ready' ? taskBrief(board, task, minutes) : [line(task),task.summary,...task.checks].join('\n')
  if (command === 'show') return args.json ? task : brief
  if (command === 'join' && task.stage !== 'ready') throw new Error('Task #'+number+' is not approved for agents.')
  if (args.plan) return brief + '\n\nPlan only. No reservation, checkout or model run.'
  const lease = await queue.live(task)
  if (command === 'status') {
    const result = {...task,...lease,stage:lease.active && lease.stage === 'ready' ? 'claimed' : lease.stage}
    return args.json ? result : line(result) + (result.active ? ' until ' + new Date(result.active.until).toISOString() : '')
  }
  if (command === 'join' && (lease.stage!=='ready' || lease.active)) {
    throw new Error('Task #'+number+' is no longer available. Run pitchin list.')
  }
  const me = await queue.me(task,io)
  const where = queue.origin ? queue.origin+'/'+args.project : 'GitHub'
  const suffix = queue.origin ? ' --registry '+queue.origin+' --project '+args.project : ''
  const release = 'pitchin release '+number+suffix
  if (command !== 'join') {
    if (lease.active?.user !== me.id) throw new Error('You have no active claim on #'+number+'.')
    if (pr) await queue.verifyPR?.(pr,me)
    const action = pr ? 'Link PR #' + pr + ' and release' : 'Release'
    await confirm(io,args,`This action is public on ${where}.\n${action} ${board.repository}#${number} as @${me.login}?`)
    if ((await queue.live(task)).active?.id !== lease.active.id) throw new Error('Your original claim ended. Nothing posted.')
    return queue.finish(task,lease.active.id,pr)
  }
  await confirm(io,args,[
    brief, '',
    `Reserve #${number} for ${minutes} minutes as @${me.login}. The reservation is public on ${where}.`,
    'Check out https://github.com/' + board.repository + ' in a temporary directory.',
    agent === 'codex' ? 'Start local Codex on your account. The time limit cannot cap charges.' : 'Print the brief. No model will start.',
    'If setup or the run fails, Pitchin will try to release this reservation publicly.',
    'Use a trusted machine and review the repository first. Proceed?'
  ].join('\n'))
  const revision = await io.prepare(task,agent)
  const fresh = await queue.live(task)
  if (fresh.stage !=='ready' || fresh.active) throw new Error('Task availability changed. No reservation posted.')
  const id = await queue.claim(task,minutes,me,fresh)
  const owned = active => active && active.id===id && active.user===me.id
  async function verify() {
    const state = await queue.live(task)
    if (state.stage!=='ready' || !owned(state.active)) throw new Error('Could not verify your reservation. No agent started. Run pitchin status '+number+suffix+' before retrying.')
    return state.active
  }
  try {
    const verified = await verify()
    io.log('Reservation ends ' + new Date(verified.until).toISOString() + '. To release it early, run\n  ' + release)
    const path = await io.checkout(revision, task)
    io.log('Checkout · ' + path + '\nBase commit · ' + revision)
    const active = await verify()
    const remaining = Math.min(minutes * 60_000, Math.min(active.until,verified.until) - queue.now())
    if (remaining < 1000) throw new Error('Reservation expired before the run could start.')
    io.log('Pitchin does not push changes. Check the diff and untracked files in the checkout.\n  git status --short\n  git diff '+revision)
    io.log('Test the patch. If you open a PR from your fork, link it before the reservation ends.\n  pitchin handoff '+number+' PR_NUMBER'+suffix)
    if (agent === 'manual') return brief
    await io.run(path, brief, remaining,task)
    return 'Codex stopped. Review the diff, then link a PR or release the task.'
  } catch (error) {
    try {
      if (owned((await queue.live(task)).active)) {
        await queue.finish(task,id)
        io.log('Released your reservation after the failure.')
      }
    } catch {
      io.log('Could not confirm release. Check your reservation before retrying.\n  pitchin status '+number+suffix+'\nIf you still hold it, run\n  '+release)
    }
    throw error
  }
}
