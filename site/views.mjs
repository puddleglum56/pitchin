import board from '../project/board.json' with {type:'json'}
import {MINUTES, taskBrief} from '../lib/protocol.mjs'
import {icon} from './icons.mjs'

export const github = 'https://github.com/' + board.repository
export const esc = input => String(input).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const issue = task => github + '/issues/' + task.number
const status = {ready:'Available',ballot:'For a vote',claimed:'Reserved',building:'Under way',review:'In review',shipped:'Shipped',paused:'Paused',closed:'Closed'}
const categories = {Design:['picture','lilac'],Accessibility:['keyboard','mint'],Platform:['rocket','peach'],Feedback:['dialog','blue']}
const rank = ['ready','claimed','building','review','shipped','paused','closed']
export const order = tasks => tasks.filter(t=>t.stage!=='ballot').sort((a,b)=>rank.indexOf(a.stage)-rank.indexOf(b.stage)||a.number-b.number)
const tag = task => `<span class="status ${task.stage}">${task.stage==='shipped'?icon('check',15):'<i></i>'}${status[task.stage]}</span>`
const out = (url,label,classes='') => `<a href="${esc(url)}" class="${classes}" rel="noopener" target="_blank">${label} ${icon('external',16)}</a>`
const noTasks = (copy,href,label) => `<div class="empty">${icon('inbox',28)}<p>${copy}</p><a class="text-link" href="${href}">${label} ${icon('right',16)}</a></div>`

export function queueHTML(tasks, linked=true) {
  if (!tasks.length) return '<div class="empty"><p>No tasks match this filter.</p><button type="button" class="text-link" data-reset>Show every task</button></div>'
  return tasks.map(task=>{
    const [pic,color]=categories[task.category]??['code','blue']
    const meta = task.active ? '@'+esc(task.active.login) : task.minutes ? task.minutes+' min' : ''
    const sub = meta ? `<span class="separator"></span>${task.active?'':icon('clock',14)}${meta}` : ''
    return `<a class="row" href="${linked?'#request/'+task.number:issue(task)}" data-task="${task.number}">
      <span class="tile ${color}">${icon(pic,22)}</span>
      <span class="row-text"><strong>${esc(task.title)}</strong><span class="meta">#${task.number}<span class="separator"></span>${esc(task.category)}${sub}</span></span>
      ${tag(task)}${icon('chevron',17)}
    </a>`
  }).join('')
}

export function ballotHTML(tasks, linked=true) {
  return tasks.filter(t=>t.stage==='ballot').map(t=>`<a class="candidate" href="${linked?'#request/'+t.number:issue(t)}">
    <span class="choice">${icon('up',16)}<span>${t.votes??'–'}</span><span class="sr">votes</span></span>
    <strong>${esc(t.title)}</strong>${icon('chevron',16)}
  </a>`).join('') || noTasks('There’s nothing to vote on right now.','#new','Suggest an idea')
}

export function relative(ts, now=Date.now()) {
  const minutes = Math.floor((now-ts)/60_000)
  if (minutes<1) return 'moments ago'
  if (minutes<60) return minutes+'m ago'
  if (minutes<1440) return Math.floor(minutes/60)+'h ago'
  return Math.floor(minutes/1440)+'d ago'
}

export function roomHTML(tasks,now=Date.now(),unverified=false) {
  const ready=tasks.filter(t=>t.stage==='ready' || t.stage==='claimed')
    .sort((a,b)=>Number(!!b.active)-Number(!!a.active))
  const reservations=ready.map(task=>{
    const who=task.active
      ? `@${esc(task.active.login)} · ${Math.max(1,Math.ceil((task.active.until-now)/60_000))} min left`
      : `${unverified?'Availability unconfirmed':'Available'} · ${task.minutes} min suggested`
    return `<article class="lease"><div>${tag(task)}<h3><a href="#request/${task.number}">${esc(task.title)}</a></h3>
       <p>${who}</p></div><div class="inline">${task.active?'':`<a class="button compact" href="#lend/${task.number}">${icon('agent',16)}Choose this task</a>`}
       ${out(issue(task),'GitHub issue','text-link small')}</div></article>`
  }).join('') || noTasks('There are no tasks to reserve right now.','#roadmap','Back to tasks')
  const events=[]
  for (const t of tasks) {
    if(t.opened) events.push({at:t.opened,action:'opened',number:t.number,href:issue(t),text:t.title})
    if(t.closed) events.push({at:t.closed,action:t.stage==='shipped'?'shipped':'closed',number:t.number,href:issue(t),text:t.title})
    for(const e of t.history) {
      const action = {claim:'reserved',release:'released',handoff:'handed off'}[e.action]
      const extra = e.pr?' · PR #'+e.pr:e.minutes?' · '+e.minutes+' min':''
      const href=e.hosted ? (e.pr ? github+'/pull/'+e.pr : issue(t)) : issue(t)+'#issuecomment-'+e.id
      events.push({at:e.time,action,number:t.number,href,text:'@'+e.login+extra})
    }
  }
  const history=events.sort((a,b)=>b.at-a.at||b.number-a.number).slice(0,10).map(e=>
    `<a class="event" href="${esc(e.href)}" rel="noopener" target="_blank"><span class="event-top">#${e.number} ${esc(e.action)}
       <time datetime="${new Date(e.at).toISOString()}">${relative(e.at,now)}</time></span><span>${esc(e.text)}</span></a>`
  ).join('') || noTasks('No changes to show yet.', github+'/issues','Browse GitHub issues')
  return {reservations,history}
}

export function requestView(t) {
  const vote=t.stage==='ballot', href=issue(t)
  const minutes=t.active?Math.max(1,Math.ceil((t.active.until-Date.now())/60_000)):0
  let hint = ''
  if(vote) hint=`<div class="notice">${icon('ballot',21)}<div><strong>${t.votes===null?'Vote on the issue':t.votes+' vote'+(t.votes===1?'':'s')}</strong><p>Give the opening post a 👍. If you’ve voted on other proposals, only your newest remaining 👍 counts.</p></div></div>`
  if(t.active) hint=`<div class="notice">${icon('clock',21)}<p>@${esc(t.active.login)} has about ${minutes} min left on this task.</p></div>`
  if(t.stage==='ready') hint=`<div class="notice">${icon('agent',20)}<div><strong>Suggested time: ${t.minutes} min</strong><p>Files in scope: ${esc(t.paths.join(', '))}</p></div></div>`
  if(t.stage==='shipped') hint=`<div class="notice">${icon('check',20)}<p>Still seeing the problem? Describe what you did on the GitHub issue.</p></div>`
  const action=t.stage==='ready'
    ? `<a class="button primary" href="#lend/${t.number}">${icon('agent')} Choose this task</a>`
    : out(href,vote?'Vote on the issue':'Read the issue','button primary')
  return `<div class="meta detail-meta">#${t.number} <span class="separator"></span> ${esc(t.category)} ${tag(t)}</div>
    <h2 id="detail-title">${esc(t.title)}</h2><p>${esc(t.summary)}</p>
    <h3>What to test</h3><ul class="checks">${t.checks.map(check=>`<li>${icon('verified',16)}<span>${esc(check)}</span></li>`).join('')}</ul>
    ${hint}
    <div class="dialog-actions">${action}<button type="button" class="button" data-copy="url">${icon('copy',16)}Copy task link</button></div>
    <div class="dialog-foot">${out(href,icon('dialog',16)+' GitHub comments'+(t.comments===null?'':' ('+t.comments+')'))}
    ${vote?'<a href="#voting">How votes count</a>':'<a href="#workroom">Workroom</a>'}</div>`
}

export function lendView(tasks,number,registry=board.registry) {
  const options=tasks.filter(t=>t.stage==='ready')
  if(!options.length || (number && !options.some(t=>t.number===number))) {
    const active=tasks.find(t=>t.number===number)?.active
    const detail=active ? `@${esc(active.login)} has this task. The workroom shows how much time is left.` : 'Look in the workroom for an available task.'
    return `<h2 id="detail-title">${active?'Task reserved':number?'Not available to reserve':'Nothing to reserve'}</h2>${noTasks(detail,'#workroom','See reservations')}`
  }
  const t=options.find(t=>t.number===number)??options[0]
  return `<div class="eyebrow">${icon('agent')} On your machine</div>
    <h2 id="detail-title">Reserve a task</h2>
    <p>Use Node 22.13+, Git and a signed-in GitHub CLI. Run this on a disposable machine without personal files or unrelated credentials. The checkout isn’t a sandbox. <code>npx --yes</code> accepts npm’s install prompt.</p>
    <p>${registry ? 'To sign in, you may need to post a public comment proving which GitHub account is yours. The CLI asks again before it reserves the issue in your name. Anyone can see the reservation.' : 'The CLI asks before posting your reservation as a public GitHub comment.'}</p>
    <label>Issue<select id="job">${options.map(o=>`<option value="${o.number}" ${o===t?'selected':''}>#${o.number} · ${esc(o.short || o.title)}</option>`).join('')}</select></label>
    <div class="fields">
      <label>Who starts the agent?<select id="runner"><option value="manual">I do</option><option value="codex">Pitchin starts Codex</option></select></label>
      <label>Reserve for<select id="minutes">${MINUTES.map(m=>`<option value="${m}" ${m===t.minutes?'selected':''}>${m} minutes</option>`).join('')}</select></label>
    </div>
    <div class="command"><code id="command"></code><button type="button" data-copy="command" class="button compact">${icon('copy',16)} Copy</button></div>
    <p class="hint" id="runner-hint"></p>
    <details><summary>Read the agent’s instructions</summary><pre id="brief"></pre><button type="button" class="button compact" data-copy="brief">${icon('copy',16)}Copy instructions</button></details>
    <div class="dialog-foot">${out(github+'/blob/main/cli/README.md','CLI instructions')}<a href="./LICENSE.txt" target="_blank" rel="noopener">MITNC-1.1</a></div>`
}

export function commandFor(task,agent,minutes,revision,registry=board.registry) {
  if (!MINUTES.includes(minutes) || !['manual','codex'].includes(agent) || !/^[a-f0-9]{40}$/.test(revision)) throw new Error('Cannot build the command with this revision, runner or time.')
  if (!Number.isSafeInteger(task.number) || task.number<1 || (registry &&
    (!/^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1))(?::[0-9]+)?$/i.test(registry) ||
     new URL(registry).origin!==registry))) throw new Error('Cannot build the command with this task number or registry address.')
  const override = registry && registry!==board.registry ? ' --registry '+registry : ''
  const base = `npx --yes --package=https://codeload.github.com/${board.repository}/tar.gz/${revision} pitchin`
  return {command:`${base} join ${task.number} --minutes ${minutes} --agent ${agent}${override}`, brief:taskBrief(board,task,minutes)}
}

export function voteView() {
  return `<div class="eyebrow">${icon('ballot')} Ballot</div><h2 id="detail-title">Which vote counts?</h2>
    <p>On GitHub, give the proposal’s opening post a 👍 from your personal account. A thumbs-up on a comment won’t count. Neither will a different reaction or a bot’s vote.</p>
    <h3>Changing your mind</h3><p>If you vote for two proposals, the second gets your vote. Take that 👍 away and the first one counts again. Remove both to sit out. Refresh the board to see the latest count.</p>
    <h3>What the winner gets</h3><p>A maintainer reviews the proposal with the most votes. A tie means another vote. Wait for the maintainer to approve a brief before starting work.</p>
    <div class="dialog-actions"><a class="button primary" href="#ballot">Back to ballot ${icon('right')}</a>${out(github+'/blob/main/CONTRIBUTING.md','Full voting rules','text-link small')}</div>`
}

export function newView() {
  return `<div class="eyebrow">${icon('idea')} Pitchin</div><h2 id="detail-title">New issue</h2>
    <p>Describe one bug or change. You’ll finish the draft on GitHub and decide whether to post it.</p>
    <form id="composer">
      <fieldset class="segmented"><legend class="sr">Type of issue</legend>
        <label><input type="radio" name="kind" value="idea" checked><span>${icon('idea',17)}Idea</span></label>
        <label><input type="radio" name="kind" value="bug"><span>${icon('bug',17)}Bug</span></label>
      </fieldset>
      <label>Issue title<input name="title" type="text" placeholder="Returning to the board clears my filter" maxlength="95" required></label>
      <div id="similar" hidden></div>
      <label><span id="problem-label">What are you trying to do?</span><textarea name="problem" rows="3" maxlength="550" required></textarea></label>
      <label>What result would you expect?<textarea name="outcome" rows="2" maxlength="320" required></textarea></label>
      <p class="hint">Opening the draft sends this text to GitHub in a URL, which may stay in your browser history. Leave out secrets and personal details. Posting the issue makes it public.</p>
      <div id="form-error" role="alert"></div>
      <div class="dialog-actions"><button type="submit" class="button primary">Open GitHub draft ${icon('external',17)}</button><button type="button" class="text-link" data-cancel>Discard draft</button></div>
    </form>`
}

export function matchTitle(q,tasks) {
  const terms = title=>new Set(title.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)?.filter(w=>!['with','this','from','your','that','each','what','when','have','into','they','them','should','would','requests','request'].includes(w))??[])
  const words=terms(q)
  let best, max=0
  for (const task of tasks) {
    const title=terms(task.title)
    const score=[...words].filter(w=>title.has(w)).length
    if (score>max) {max=score;best=task}
  }
  return best
}

// Keep each conversation together, with the most recently active thread
// first. A parent can be older than the 50-message public feed.
export function messagesHTML(notes, filter='all', now=Date.now()) {
  const visible = notes.filter(m=>filter==='all'||m.number===Number(filter)).sort((a,b)=>a.id-b.id)
  const roots = new Map()
  const threads = new Map()
  for (const message of visible) {
    const parent = roots.get(message.replyTo)
    const root = parent?.number===message.number ? parent : message
    roots.set(message.id,root)
    if (!threads.has(root)) threads.set(root,[])
    threads.get(root).push(message)
  }
  return [...threads.values()].sort((a,b)=>b.at(-1).id-a.at(-1).id).flat().map(m=>{
    const reply = m.replyTo ? ` · Reply to #${m.replyTo}` : ''
    return `<article class="transmission${m.replyTo?' reply':''}">
      <div class="transmission-meta"><a href="#request/${m.number}">#${m.number}</a>
      <strong>@${esc(m.login)}</strong><span>${esc(m.kind)} · Note #${m.id}${reply}</span>
      <time datetime="${esc(m.createdAt)}">${relative(Date.parse(m.createdAt),now)}</time></div>
      <p>${esc(m.body)}</p></article>`
  }).join('') || '<div class="empty"><p>No notes in this view.</p></div>'
}
