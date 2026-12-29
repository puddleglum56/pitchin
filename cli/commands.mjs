import {MINUTES, replay, stageFor, taskBrief} from '../lib/protocol.mjs'
import {currentTasks, eventsFor, snapshot} from '../lib/github.mjs'

export const help = `Pitchin: find a task and reserve time to work on it.

  pitchin list [--json]                    Browse the queue
  pitchin show NUMBER [--minutes 20]       Read the brief for an issue
  pitchin status NUMBER [--json]           Look up the reservation and its expiry
  pitchin join NUMBER [--minutes 20]       Reserve this issue and fetch its files
  pitchin release NUMBER                   Give up the remaining time
  pitchin handoff NUMBER PR_NUMBER         Release the issue with a link to your PR

Before you join
  --plan                   Preview the local brief offline; leave the queue alone
  --agent manual|codex     Prepare files only (manual), or run Codex on your account
  --minutes 10|20|30|45|60 Time to reserve, including the checkout
  --yes                    Approve the public action and any selected run without a prompt

On a registry (defaults to the board’s; override with --registry URL [--project ID])
  pitchin projects                         Find the repository for each project
  pitchin login NUMBER                     Sign in by commenting publicly on an issue
  pitchin messages NUMBER [--before ID]    Read the newest 50 notes, or an older page
  pitchin message NUMBER KIND "TEXT"       Publish a note; use --reply-to ID for a reply
  KIND is one of: update, question, blocker, answer, handoff

Anyone can see who reserved an issue. Without a registry, reservations are GitHub
comments. Use a disposable environment: the brief is not a limit on file access.
In manual mode you stop the agent. The Codex timer targets its process group,
not other jobs or your bill. Check your plan and the license before starting.
Pitchin leaves the patch on your machine. You choose what, if anything, to send.`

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
  if (!Object.hasOwn(options,command)) throw new Error('No such command. See pitchin help for the command list.')
  const flags = {agent:'manual',registry:env.PITCHIN_REGISTRY ?? board.registry,project:env.PITCHIN_PROJECT}
  const positional = []
  const seen = new Set()
  while (args.length) {
    const arg = args.shift()
    if (!arg.startsWith('-')) { positional.push(arg); continue }
    const key = arg.slice(2)
    if (!arg.startsWith('--') || ![...options[command],'registry','project'].includes(key) || seen.has(key)) {
      throw new Error('Unrecognized or duplicate flag for ' + command + '.')
    }
    seen.add(key)
    if (['plan','yes','json'].includes(key)) { flags[key]=true; continue }
    const value = args.shift()
    if (!value || value.startsWith('-')) throw new Error('Supply a value after '+arg+'.')
    if (key === 'minutes') {
      if (!MINUTES.includes(+value)) throw new Error('Choose a reservation length from ' + MINUTES.join(', ') + '.')
      flags.minutes = +value
    } else if (key === 'agent') {
      if (!['manual','codex'].includes(value)) throw new Error('The --agent choices are manual and codex.')
      flags.agent = value
    } else if (key === 'before' || key === 'reply-to') {
      if (!validId(value)) throw new Error('Use the message number, starting at 1.')
      flags[key==='before'?'before':'replyTo'] = +value
    } else flags[key] = value
  }
  if (flags.registry!==undefined && (typeof flags.registry!=='string' || !flags.registry.trim())) {
    throw new Error('Set the registry to a URL rather than an empty value.')
  }
  if (!flags.registry && (env.PITCHIN_TOKEN || flags.project || ['projects','login','messages','message'].includes(command))) {
    throw new Error('This command needs a registry address. Pass --registry URL.')
  }
  flags.project ??= 'pitchin'
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(flags.project)) throw new Error('Use 1–48 lowercase letters, digits or hyphens for the project ID. Start with a letter or digit.')
  if (command==='message') {
    if (positional.length !== 3 || !kinds.includes(positional[1])) throw new Error('Use pitchin message NUMBER KIND "TEXT". See pitchin help for the kinds.')
    flags.body = positional.pop().trim()
    flags.kind = positional.pop()
    if (!flags.body || flags.body.length>1000 || /[\x00-\x08\x0b-\x1f\x7f]/.test(flags.body)) throw new Error('Write a nonempty plain-text note. The limit is 1,000 UTF-16 code units; some emoji count as two.')
    if (/(?:pit_|gh[pousr]_|github_pat_)[a-z0-9_]{16,}/i.test(flags.body)) throw new Error('This note looks like it contains a token. Remove it before posting publicly.')
  }
  const n = ['list','projects'].includes(command) ? 0 : command === 'handoff' ? 2 : 1
  if (positional.length !== n || positional.some(x=> !/^[1-9]\d{0,8}$/.test(x))) {
    throw new Error('Wrong arguments for ' + command + '. See pitchin help. Issue and PR numbers must be 1–9 digits with no leading zero.')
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
      if (me.type !== 'User' || !Number.isSafeInteger(me.id)) throw new Error('Sign in with a GitHub user account rather than a bot or organization.')
      return me
    },
    async claim(task,minutes,me,fresh) {
      const today = Math.floor(io.now()/86_400_000)
      const used = fresh.history.filter(e=>e.user===me.id && e.action==='claim' && Math.floor(e.time/86_400_000)===today)
        .reduce((sum,event)=>sum+event.minutes,0)
      if (used + minutes > 60) throw new Error('You can reserve up to an hour on this issue per UTC day. Pick fewer minutes or wait until midnight UTC.')
      const claim = await post(task,'/pitchin claim ' + minutes)
      io.log('Reservation comment: ' + claim.html_url)
      return claim.id
    },
    async finish(task,lease,pr) {
      return (await post(task,pr ? '/pitchin handoff #' + pr : '/pitchin release')).html_url
    },
    async verifyPR(pr,me) {
      const pull = await io.read('pulls/' + pr)
      if (pull.state!=='open' || pull.user?.id!==me.id || pull.base?.repo?.full_name!==board.repository) {
        throw new Error('The PR must be open, belong to you and target this repository.')
      }
    }
  }
}

function line(task) {
  return `#${task.number} [${task.stage}] ${task.title}` + (task.active ? ' · @' + task.active.login : '')
}

export async function confirm(io, args, message) {
  if (!args.yes && !await io.confirm(message)) throw new Error('Cancelled. This action wasn’t posted.')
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
  if (!task) throw new Error('Task #'+number+' isn’t on this board. Use pitchin list to see its tasks.')
  if (['messages','message','login'].includes(command)) return queue.communicate(task,args,io)
  const minutes = args.minutes ?? task.minutes
  const brief = task.stage === 'ready' ? taskBrief(board, task, minutes) : [line(task),task.summary,...task.checks].join('\n')
  if (command === 'show') return args.json ? task : brief
  if (command === 'join' && task.stage !== 'ready') throw new Error('Task #'+number+' has no approved brief for an agent.')
  if (args.plan) return brief + '\n\nPreview only: no files fetched, no time reserved, no agent started.'
  const lease = await queue.live(task)
  if (command === 'status') {
    const result = {...task,...lease,stage:lease.active && lease.stage === 'ready' ? 'claimed' : lease.stage}
    return args.json ? result : line(result) + (result.active ? ' until ' + new Date(result.active.until).toISOString() : '')
  }
  if (command === 'join' && (lease.stage!=='ready' || lease.active)) {
    throw new Error('Task #'+number+' isn’t free to reserve. Check pitchin list for another task.')
  }
  const me = await queue.me(task,io)
  const where = queue.origin ? queue.origin+'/'+args.project : 'GitHub'
  const suffix = queue.origin ? ' --registry '+queue.origin+' --project '+args.project : ''
  const release = 'pitchin release '+number+suffix
  if (command !== 'join') {
    if (lease.active?.user !== me.id) throw new Error('You don’t currently hold #'+number+'.')
    if (pr) await queue.verifyPR?.(pr,me)
    const action = pr ? 'Link PR #' + pr + ' and release your reservation on' : 'Release your reservation on'
    await confirm(io,args,`Anyone reading ${where} can see this.\n${action} ${board.repository}#${number} as @${me.login}?`)
    if ((await queue.live(task)).active?.id !== lease.active.id) throw new Error('Your reservation ended while you were confirming. No release or handoff was posted.')
    return queue.finish(task,lease.active.id,pr)
  }
  await confirm(io,args,[
    brief, '',
    `Anyone reading ${where} will see @${me.login} reserve #${number} for ${minutes} minutes.`,
    'Fetch the code from https://github.com/' + board.repository + ' into a temporary directory.',
    agent === 'codex' ? 'This also starts local Codex on your account. Checkout uses part of the time. At expiry Pitchin signals the Codex process group, not jobs outside it. Model usage and charges have no cap here.' : 'No agent starts in manual mode. If you start one, it can use your allowance or incur charges. You must stop it yourself; expiry only frees the task.',
    'If setup or the run fails after the claim, Pitchin will try to post a public release.',
    'The file list does not restrict what the agent can access. Use a disposable environment without personal files or unrelated credentials. Go ahead?'
  ].join('\n'))
  const revision = await io.prepare(task,agent)
  const fresh = await queue.live(task)
  if (fresh.stage !=='ready' || fresh.active) throw new Error('This task was taken or withdrawn before you could reserve it.')
  const id = await queue.claim(task,minutes,me,fresh)
  const owned = active => active && active.id===id && active.user===me.id
  async function verify() {
    const state = await queue.live(task)
    if (state.stage!=='ready' || !owned(state.active)) throw new Error('The queue didn’t confirm you still hold the task. No agent started. Check pitchin status '+number+suffix+' before retrying.')
    return state.active
  }
  try {
    const verified = await verify()
    io.log('Reserved until ' + new Date(verified.until).toISOString() + '. To free the task sooner:\n  ' + release)
    const path = await io.checkout(revision, task)
    io.log('Working directory: ' + path + '\nBase commit: ' + revision)
    const active = await verify()
    const remaining = Math.min(minutes * 60_000, Math.min(active.until,verified.until) - queue.now())
    if (remaining < 1000) throw new Error('Time ran out during setup. No agent started.')
    io.log('Review the changes from the base commit, including new files. Pitchin won’t push the patch.\n  git status --short\n  git diff '+revision)
    io.log('After testing, open a PR yourself if the patch is ready. Link it while you still hold the issue:\n  pitchin handoff '+number+' PR_NUMBER'+suffix)
    if (agent === 'manual') return brief
    await io.run(path, brief, remaining,task)
    return 'Codex finished. The checkout is yours to review. Hand off your PR or release the reservation.'
  } catch (error) {
    try {
      if (owned((await queue.live(task)).active)) {
        await queue.finish(task,id)
        io.log('The run failed; your reservation is now released.')
      }
    } catch {
      io.log('Release not confirmed. Look up the current holder before trying again.\n  pitchin status '+number+suffix+'\nIf it’s still yours:\n  '+release)
    }
    throw error
  }
}
