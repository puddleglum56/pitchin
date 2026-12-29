import {eventFromComment, replay, stageFor, tally} from './protocol.mjs'

// Only project-approved text is rendered. Public API responses supply counts,
// task states and structured handoffs. No raw issue or comment is persisted.
export async function listPages(read, route, maxPages = 10) {
  const rows = []
  for (let page = 1; page <= maxPages; page++) {
    const result = await read(route + (route.includes('?') ? '&' : '?') + 'per_page=100&page=' + page)
    if (!Array.isArray(result)) throw new Error('Invalid GitHub list.')
    rows.push(...result)
    if (result.length < 100) return rows
  }
  throw new Error('Too many records to verify this request. Check GitHub directly.')
}

export async function eventsFor(read, number) {
  const items = await listPages(read, 'issues/' + number + '/comments')
  return items.map(eventFromComment).filter(Boolean)
}

export async function snapshot(board, read) {
  const [repo, issues] = await Promise.all([read(''), read('issues?state=all&per_page=100')])
  if (!Array.isArray(issues) || repo.full_name?.toLowerCase() !== board.repository.toLowerCase()) {
    throw new Error('Unexpected GitHub repository.')
  }
  const votes = []
  const tasks = await Promise.all(board.tasks.map(async task => {
    const number = task.number
    const issue = issues.find(x => x.number === number) ?? await read('issues/' + number)
    const stage = stageFor(task, issue)
    const comments = Math.max(0, Number(issue.comments) || 0)
    const likes = Math.max(0, Number(issue.reactions?.['+1']) || 0)
    const events = comments && task.stage === 'ready' ? await eventsFor(read, number) : []
    if (stage === 'ballot') {
      const reactions = likes ? await listPages(read, 'issues/' + number + '/reactions?content=%2B1') : []
      votes.push({number, reactions})
    }
    const closed = Date.parse(issue.closed_at)
    return {number, stage, comments, likes, events, opened: Date.parse(issue.created_at) || 0,
      closed: Number.isFinite(closed) ? closed : null}
  }))
  const counts = tally(votes)
  return {version:1, repository:board.repository, time:Date.now(),
    stars:Math.max(0, Number(repo.stargazers_count) || 0),
    tasks:tasks.map(t => ({...t, votes:counts[t.number] ?? null}))}
}

export function currentTasks(board, data, now=Date.now()) {
  return board.tasks.map(task => {
    const result = data?.tasks?.find(t => t.number === task.number)
    const {active,history} = replay(result?.events ?? [], now)
    const stage = result?.stage ?? task.stage
    return {...task, comments:result?.comments ?? null, votes:result?.votes ?? null,
      likes:result?.likes ?? null, opened:result?.opened, closed:result?.closed, history,
      active:stage === 'ready' ? active : null, stage:stage === 'ready' && active ? 'claimed' : stage}
  })
}

export function requestURL(board, type, title, problem, outcome) {
  const url = new URL('https://github.com/' + board.repository + '/issues/new')
  url.searchParams.set('title', (type === 'bug' ? '[Bug] ' : '[Idea] ') + title.trim())
  url.searchParams.set('body', [
    type === 'bug' ? '## What happened?' : '## What I want to do',
    problem.trim(), '## How to check it', outcome.trim()
  ].join('\n\n'))
  return url.href
}
