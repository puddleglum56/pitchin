import {MINUTES, replay, stageFor, taskBrief} from '../lib/protocol.mjs'
import {currentTasks, eventsFor, snapshot} from '../lib/github.mjs'

export const help = `Pitchin · one task at a time

  pitchin list [--json]                    Show the project board
  pitchin show NUMBER [--minutes 20]       Read a reviewed brief offline
  pitchin status NUMBER [--json]           Check the live issue and reservation
  pitchin join NUMBER [--minutes 20]       Reserve a task and prepare a clean checkout
  pitchin release NUMBER                   Let another contributor take over
  pitchin handoff NUMBER PR_NUMBER         Link your open pull request and release

Join options
  --agent manual|codex     Print the brief (default) or start local Codex
  --minutes 10|20|30|45|60 Reservation length and optional Codex run limit
  --plan                   Show the plan without making changes or running a model
  --yes                    Confirm the public comment and any requested local run

GitHub writes use your own signed-in gh account. Read the license and review
the brief before proceeding. No commit, push, merge or agent transcript upload.`

export function parse(argv) {
  const [command = 'help', ...args] = argv
  if (['help','-h','--help'].includes(command)) return {command:'help'}
  if (!['list','show','status','join','release','handoff'].includes(command)) throw new Error('Unknown command. Run pitchin help.')
  const flags = {agent:'manual'}
  const positional = []
  const allowed = {
    list:['--json'], show:['--minutes','--json'], status:['--json'],
    join:['--agent','--minutes','--yes','--plan'], release:['--yes'], handoff:['--yes']
  }[command]
  while (args.length) {
    const arg = args.shift()
    if (!arg.startsWith('-')) { positional.push(arg); continue }
    if (!allowed.includes(arg)) throw new Error('Unknown option for ' + command + '.')
    const key = arg.slice(2)
    if (key === 'minutes') {
      const minutes = Number(args.shift())
      if (!MINUTES.includes(minutes)) throw new Error('Choose a time limit of ' + MINUTES.join(', ') + ' minutes.')
      flags.minutes = minutes
    } else if (key === 'agent') {
      flags.agent = args.shift()
      if (!['manual','codex'].includes(flags.agent)) throw new Error('Choose manual or codex.')
    } else flags[key] = true
  }
  const n = command === 'list' ? 0 : command === 'handoff' ? 2 : 1
  if (positional.length !== n || positional.some(x=> !/^[1-9]\d{0,8}$/.test(x))) {
    throw new Error('Expected ' + n + ' positive issue or PR numbers. Run pitchin help.')
  }
  return {command, number:Number(positional[0]), pr:Number(positional[1]), ...flags}
}

export async function live(task, io) {
  const route = 'issues/' + task.number
  const issue = await io.read(route)
  const stage = stageFor(task, issue)
  const events = task.stage === 'ready' ? await eventsFor(io.read, task.number) : []
  return {stage, ...replay(events, io.now())}
}

function line(task) {
  return `#${task.number} [${task.stage}] ${task.title}` + (task.active ? ' · @' + task.active.login : '')
}

async function confirm(io, args, message) {
  if (!args.yes && !await io.confirm(message)) throw new Error('Cancelled before posting.')
}

export async function execute(board, args, io) {
  const {command,number,pr,agent} = args
  if (command === 'help') return help
  if (command === 'list') {
    const tasks = currentTasks(board, await snapshot(board, io.read), io.now())
    return args.json ? tasks : tasks.map(line).join('\n')
  }
  const task = board.tasks.find(t => t.number === number)
  if (!task) throw new Error('This task is not in the reviewed project manifest.')
  const minutes = args.minutes ?? task.minutes
  const brief = task.stage === 'ready' ? taskBrief(board, task, minutes) : [line(task),task.summary,...task.checks].join('\n')
  if (command === 'show') return args.json ? task : brief
  if (command === 'join' && task.stage !== 'ready') throw new Error('This request is not approved for agents.')
  if (args.plan) return brief + '\n\nPlan only. No account, files, models or public comments were touched.'
  const lease = await live(task, io)
  if (command === 'status') {
    const result = {...task,...lease,stage:lease.active && lease.stage === 'ready' ? 'claimed' : lease.stage}
    return args.json ? result : line(result) + (result.active ? ' until ' + new Date(result.active.until).toISOString() : '')
  }
  if (command === 'join' && (lease.stage!=='ready' || lease.active)) {
    throw new Error('This task is no longer available. Run pitchin list.')
  }
  const me = await io.me()
  if (me.type !== 'User' || !Number.isSafeInteger(me.id)) throw new Error('Use a personal GitHub account.')
  const post = text => io.post('issues/' + number + '/comments', text)
  if (command !== 'join') {
    if (lease.active?.user !== me.id) throw new Error('There is no active claim by your account.')
    if (command === 'handoff') {
      const pull = await io.read('pulls/' + pr)
      if (pull.state!=='open' || pull.user?.id!==me.id || pull.base?.repo?.full_name!==board.repository) {
        throw new Error('Link your own open pull request in this repository.')
      }
    }
    const body = command==='handoff' ? '/pitchin handoff #' + pr : '/pitchin release'
    await confirm(io,args,`Post “${body}” on #${number} as @${me.login}?`)
    // Verify ownership again after an interactive delay.
    if ((await live(task,io)).active?.id !== lease.active.id) throw new Error('Your original claim ended. Nothing posted.')
    return (await post(body)).html_url
  }
  const message = [
    brief, '',
    `Reserve #${number} for ${minutes} minutes by posting a public comment as @${me.login}.`,
    'Create a separate checkout of https://github.com/' + board.repository + '.',
    agent === 'codex' ? 'Start the local Codex CLI. This can consume your plan or API budget.' : 'No model will start. Use your preferred agent in the new checkout.',
    'Only continue on a trusted machine with a project you have reviewed. Proceed?'
  ].join('\n')
  await confirm(io,args,message)
  const revision = await io.prepare(task,agent)
  const fresh = await live(task, io)
  if (fresh.stage !=='ready' || fresh.active) throw new Error('Another contributor or maintainer changed this task. No reservation was posted.')
  const today = Math.floor(io.now()/86_400_000)
  const used = fresh.history.filter(e=>e.user===me.id && e.action==='claim' && Math.floor(e.time/86_400_000)===today)
    .reduce((sum,event)=>sum+event.minutes,0)
  if (used + minutes > 60) throw new Error('The per-account reservation limit is 60 minutes per task per UTC day.')
  const claim = await post('/pitchin claim ' + minutes)
  io.log('Public claim · ' + claim.html_url)
  const verified = await live(task,io)
  if (verified.stage!=='ready' || verified.active?.id!==claim.id || verified.active?.user!==me.id) {
    throw new Error('Could not verify that your claim won. No agent started. Check the issue before retrying.')
  }
  io.log('Reservation ends ' + new Date(verified.active.until).toISOString() + '. Release early with pitchin release ' + number + '.')
  const path = await io.checkout(revision, task)
  io.log('Checkout · ' + path)
  io.log('Inspect your changes before sharing them. This command never pushes to GitHub.')
  if (agent === 'manual') return brief
  const remaining = Math.min(minutes * 60_000, verified.active.until - io.now())
  if (remaining < 1000) throw new Error('Reservation expired before the run could start.')
  await io.run(path, brief, remaining)
  return 'Agent stopped. Review the local diff and release the reservation when done.'
}
