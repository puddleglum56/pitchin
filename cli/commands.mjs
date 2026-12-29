import {MINUTES, replay, stageFor, taskBrief} from '../lib/protocol.mjs'
import {currentTasks, eventsFor, snapshot} from '../lib/github.mjs'

export const help = `Pitchin · one task at a time

  pitchin list [--json]                    Show the project board
  pitchin show NUMBER [--minutes 20]       Read a reviewed brief
  pitchin status NUMBER [--json]           Check the task and reservation
  pitchin join NUMBER [--minutes 20]       Reserve and prepare a clean checkout
  pitchin release NUMBER                   Let another contributor take over
  pitchin handoff NUMBER PR_NUMBER         Link your open pull request and release

Join options
  --agent manual|codex     Print the brief (default) or start local Codex
  --minutes 10|20|30|45|60 Reservation length and optional Codex run limit
  --plan                   Show the plan without making changes or running a model
  --yes                    Confirm the write and any requested local run

Registry mode · board default or --registry URL [--project ID]
  pitchin projects                         Discover hosted projects
  pitchin login NUMBER                     Prove your identity with a GitHub comment
  pitchin messages NUMBER [--before ID]    Read recent public messages
  pitchin message NUMBER KIND "TEXT"       Post a message, optionally --reply-to ID
  Kinds: update, question, blocker, answer, handoff

Without a registry, reservations are comments on the Pitchin GitHub repository.
Review the license and brief first. No commit, push, merge or transcript upload.`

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
      if (!MINUTES.includes(+value)) throw new Error('Choose a time limit of ' + MINUTES.join(', ') + ' minutes.')
      flags.minutes = +value
    } else if (key === 'agent') {
      if (!['manual','codex'].includes(value)) throw new Error('Choose manual or codex.')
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
    throw new Error('Specify --registry URL to use the hosted project service.')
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
      if (used + minutes > 60) throw new Error('The per-account reservation limit is 60 minutes per task per UTC day.')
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
  if (!task) throw new Error('This task is not in the reviewed project manifest.')
  if (['messages','message','login'].includes(command)) return queue.communicate(task,args,io)
  const minutes = args.minutes ?? task.minutes
  const brief = task.stage === 'ready' ? taskBrief(board, task, minutes) : [line(task),task.summary,...task.checks].join('\n')
  if (command === 'show') return args.json ? task : brief
  if (command === 'join' && task.stage !== 'ready') throw new Error('This request is not approved for agents.')
  if (args.plan) return brief + '\n\nPlan only. No reservation, checkout or model run.'
  const lease = await queue.live(task)
  if (command === 'status') {
    const result = {...task,...lease,stage:lease.active && lease.stage === 'ready' ? 'claimed' : lease.stage}
    return args.json ? result : line(result) + (result.active ? ' until ' + new Date(result.active.until).toISOString() : '')
  }
  if (command === 'join' && (lease.stage!=='ready' || lease.active)) {
    throw new Error('This task is no longer available. Run pitchin list.')
  }
  const me = await queue.me(task,io)
  const where = queue.origin ? queue.origin+'/'+args.project : 'GitHub'
  const suffix = queue.origin ? ' --registry '+queue.origin+' --project '+args.project : ''
  const release = 'pitchin release '+number+suffix
  if (command !== 'join') {
    if (lease.active?.user !== me.id) throw new Error('There is no active claim by your account.')
    if (pr) await queue.verifyPR?.(pr,me)
    const body = pr ? '/pitchin handoff #' + pr : '/pitchin release'
    await confirm(io,args,`Post “${body}” for ${board.repository}#${number} on ${where} as @${me.login}?`)
    if ((await queue.live(task)).active?.id !== lease.active.id) throw new Error('Your original claim ended. Nothing posted.')
    return queue.finish(task,lease.active.id,pr)
  }
  await confirm(io,args,[
    brief, '',
    `Reserve #${number} for ${minutes} minutes publicly on ${where} as @${me.login}.`,
    'Create a separate checkout of https://github.com/' + board.repository + '.',
    agent === 'codex' ? 'Start local Codex. This can consume your plan or API budget.' : 'No model will start. Use your preferred agent in the new checkout.',
    'If setup or Codex fails, try to release this reservation automatically.',
    'Only continue on a trusted machine with a project you have reviewed. Proceed?'
  ].join('\n'))
  const revision = await io.prepare(task,agent)
  const fresh = await queue.live(task)
  if (fresh.stage !=='ready' || fresh.active) throw new Error('Another contributor or maintainer changed this task. No reservation was posted.')
  const id = await queue.claim(task,minutes,me,fresh)
  const owned = active => active && active.id===id && active.user===me.id
  async function verify() {
    const state = await queue.live(task)
    if (state.stage!=='ready' || !owned(state.active)) throw new Error('Could not verify that your claim won. No agent started. Check status before retrying.')
    return state.active
  }
  try {
    const verified = await verify()
    io.log('Reservation ends ' + new Date(verified.until).toISOString() + '. Release early with ' + release + '.')
    const path = await io.checkout(revision, task)
    io.log('Checkout · ' + path + '\nBase commit · ' + revision)
    const active = await verify()
    const remaining = Math.min(minutes * 60_000, Math.min(active.until,verified.until) - queue.now())
    if (remaining < 1000) throw new Error('Reservation expired before the run could start.')
    io.log('Review git status --short and git diff '+revision+' in the checkout. Test the patch, then open a PR from your own fork.')
    io.log('Before expiry, link your open PR with pitchin handoff '+number+' PR_NUMBER'+suffix+'. Nothing is pushed automatically.')
    if (agent === 'manual') return brief
    await io.run(path, brief, remaining,task)
    return 'Agent stopped. Review the local diff and release the reservation when done.'
  } catch (error) {
    try {
      if (owned((await queue.live(task)).active)) {
        await queue.finish(task,id)
        io.log('Released your reservation after the failure.')
      }
    } catch {
      io.log('Automatic release failed. Check status and use '+release+' if still assigned.')
    }
    throw error
  }
}
