import {MINUTES} from '../lib/protocol.mjs'

const id = n => Number.isSafeInteger(n) && n > 0
const actor = row => id(row?.id) && typeof row.login === 'string' &&
  /^(?:local:operator|[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)$/i.test(row.login) &&
  typeof row.createdAt === 'string' && row.createdAt.length<=30 && Number.isFinite(Date.parse(row.createdAt))

// The registry supplies occupancy and public messages. Titles, scope, links,
// commands and stage transitions always come from the reviewed site and GitHub.
export function registrySnapshot(board, payload) {
  const {project, tasks, events, messages} = payload
  if (project?.id !== 'pitchin' || project.repository !== board.repository ||
      !Array.isArray(tasks) || tasks.length > 100 ||
      !Array.isArray(events) || events.length > 100 ||
      !Array.isArray(messages) || messages.length > 50) throw new Error('Invalid project feed.')
  const numbers = new Set(board.tasks.map(t => t.number))
  const leases = []
  const seen = new Set()
  for (const {number, lease} of tasks) {
    if (!numbers.has(number)) continue
    if (seen.has(number)) throw new Error('Duplicate task.')
    seen.add(number)
    if (lease === null) {
      leases.push({number, lease:null})
      continue
    }
    if (!actor(lease) || !MINUTES.includes(lease.minutes) || typeof lease.expiresAt !== 'string' || lease.expiresAt.length>30 ||
        Date.parse(lease.expiresAt) - Date.parse(lease.createdAt) !== lease.minutes * 60_000) {
      throw new Error('Invalid reservation.')
    }
    const {id,login,createdAt,expiresAt,minutes} = lease
    leases.push({number, lease:{id,login,createdAt,expiresAt,minutes}})
  }
  if (seen.size !== numbers.size) throw new Error('Incomplete board.')
  const relevant = row => actor(row) && numbers.has(row.number)
  const actions = events.filter(row => relevant(row) &&
    (row.kind === 'release' || (row.kind === 'claim' && MINUTES.includes(row.minutes)) ||
     (row.kind === 'handoff' && id(row.pr))))
  const taskByMessage = new Map(messages.filter(relevant).map(m=>[m.id,m.number]))
  const notes = messages.filter(row => relevant(row) &&
    ['update','question','blocker','answer','handoff'].includes(row.kind) &&
    typeof row.body === 'string' && row.body.trim() && row.body.length <= 1000 &&
    (row.replyTo == null || (id(row.replyTo) && row.replyTo < row.id &&
      (!taskByMessage.has(row.replyTo) || taskByMessage.get(row.replyTo) === row.number))))
  return {
    project:{id:'pitchin',repository:board.repository}, tasks:leases,
    events:actions.map(({id,number,login,kind,createdAt,minutes,pr}) => ({
      id,number,login,kind,createdAt,minutes:kind === 'claim' ? minutes : null,pr:kind === 'handoff' ? pr : null
    })),
    messages:notes.map(({id,number,login,kind,body,createdAt,replyTo}) =>
      ({id,number,login,kind,body,createdAt,replyTo}))
  }
}

export function withRegistry(tasks, feed, now = Date.now()) {
  if (!feed) return tasks
  return tasks.map(task => {
    const lease = feed.tasks.find(t => t.number === task.number)?.lease
    const until = Date.parse(lease?.expiresAt)
    const active = task.stage === 'ready' && Date.parse(lease?.createdAt) <= now && now < until
      ? {id:lease.id, login:lease.login, until} : null
    // The event window can start after a reservation. Never replay it to
    // infer occupancy. Only an explicit unexpired lease can mark work taken.
    const history = feed.events.filter(e => e.number === task.number).map(e => ({
      id:e.id, time:Date.parse(e.createdAt), action:e.kind, login:e.login, pr:e.pr, minutes:e.minutes, hosted:true
    }))
    return {...task, active, history, stage:active ? 'claimed' : task.stage}
  })
}

export async function readRegistry(board) {
  const response = await fetch(board.registry + '/v1/projects/pitchin?view=board', {
    credentials:'omit', redirect:'error', signal:AbortSignal.timeout(7000)
  })
  if (!response.ok) throw new Error('Registry unavailable.')
  return registrySnapshot(board, await response.json())
}

export function availabilityNotice(githubOffline, registryOffline, saved) {
  const messages = []
  if (registryOffline) messages.push('Registry unavailable.',
    saved ? 'Showing saved reservations and messages.' : 'Reservations and messages could not be checked.',
    'The CLI checks availability before starting.')
  if (githubOffline) messages.push('GitHub unavailable. Showing the last saved board.')
  return messages.join(' ')
}
