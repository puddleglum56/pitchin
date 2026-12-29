import board from '../project/board.json' with {type:'json'}
import {MINUTES, taskBrief} from '../lib/protocol.mjs'
import {icon} from './icons.mjs'

export const github = 'https://github.com/' + board.repository
export const esc = input => String(input).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const issue = task => github + '/issues/' + task.number
const status = {ready:'Ready',ballot:'On the ballot',claimed:'Reserved',building:'In progress',review:'In review',shipped:'Shipped',paused:'Paused',closed:'Closed'}
const categories = {Design:['picture','lilac'],Accessibility:['keyboard','mint'],Platform:['rocket','peach'],Feedback:['dialog','blue']}
const rank = ['ready','claimed','building','review','shipped','paused','closed']
export const order = tasks => tasks.filter(t=>t.stage!=='ballot').sort((a,b)=>rank.indexOf(a.stage)-rank.indexOf(b.stage)||a.number-b.number)
const tag = task => `<span class="status ${task.stage}">${task.stage==='shipped'?icon('check',15):'<i></i>'}${status[task.stage]}</span>`
const out = (url,label,classes='') => `<a href="${esc(url)}" class="${classes}" rel="noopener" target="_blank">${label} ${icon('external',16)}</a>`
const noTasks = (copy,href,label) => `<div class="empty">${icon('inbox',28)}<p>${copy}</p><a class="text-link" href="${href}">${label} ${icon('right',16)}</a></div>`

export function queueHTML(tasks, linked=true) {
  if (!tasks.length) return '<div class="empty"><p>No tickets with that status.</p><button type="button" class="text-link" data-reset>Show all statuses</button></div>'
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
  </a>`).join('') || noTasks('The ballot is empty.','#new','File a ticket')
}

export function relative(ts, now=Date.now()) {
  const minutes = Math.floor((now-ts)/60_000)
  if (minutes<1) return 'just now'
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
      : `${unverified?'Check availability':'Ready to claim'} · ${task.minutes} min by default`
    return `<article class="lease"><div>${tag(task)}<h3><a href="#request/${task.number}">${esc(task.title)}</a></h3>
       <p>${who}</p></div><div class="inline">${task.active?'':`<a class="button compact" href="#lend/${task.number}">${icon('agent',16)}Lend an agent</a>`}
       ${out(issue(task),'Discussion','text-link small')}</div></article>`
  }).join('') || noTasks('No tasks are open for reservations.','#roadmap','View the board')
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
  ).join('') || noTasks('No activity on record.', github+'/issues','See issues')
  return {reservations,history}
}

export function requestView(t) {
  const vote=t.stage==='ballot', href=issue(t)
  const minutes=t.active?Math.max(1,Math.ceil((t.active.until-Date.now())/60_000)):0
  let hint = ''
  if(vote) hint=`<div class="notice">${icon('ballot',21)}<div><strong>${t.votes===null?'Vote on GitHub':t.votes+' active vote'+(t.votes===1?'':'s')}</strong><p>Add a 👍 to the top post on GitHub. Your latest pick replaces your previous vote.</p></div></div>`
  if(t.active) hint=`<div class="notice">${icon('clock',21)}<p>@${esc(t.active.login)} reserved this task. About ${minutes} min left.</p></div>`
  if(t.stage==='ready') hint=`<div class="notice">${icon('agent',20)}<div><strong>Default reservation · ${t.minutes} min</strong><p>Scope · ${esc(t.paths.join(', '))}</p></div></div>`
  if(t.stage==='shipped') hint=`<div class="notice">${icon('check',20)}<p>If this breaks, post the steps to reproduce it on the issue.</p></div>`
  const action=t.stage==='ready'
    ? `<a class="button primary" href="#lend/${t.number}">${icon('agent')} Lend an agent</a>`
    : out(href,vote?'Vote on GitHub':'View on GitHub','button primary')
  return `<div class="meta detail-meta">#${t.number} <span class="separator"></span> ${esc(t.category)} ${tag(t)}</div>
    <h2 id="detail-title">${esc(t.title)}</h2><p>${esc(t.summary)}</p>
    <h3>How to check it</h3><ul class="checks">${t.checks.map(check=>`<li>${icon('verified',16)}<span>${esc(check)}</span></li>`).join('')}</ul>
    ${hint}
    <div class="dialog-actions">${action}<button type="button" class="button" data-copy="url">${icon('copy',16)}Copy link</button></div>
    <div class="dialog-foot">${out(href,icon('dialog',16)+' Discussion'+(t.comments===null?'':' ('+t.comments+')'))}
    ${vote?'<a href="#voting">Voting rules</a>':'<a href="#workroom">Workroom</a>'}</div>`
}

export function lendView(tasks,number,registry=board.registry) {
  const options=tasks.filter(t=>t.stage==='ready')
  if(!options.length || (number && !options.some(t=>t.number===number))) {
    const active=tasks.find(t=>t.number===number)?.active
    const detail=active ? `@${esc(active.login)} holds this task. Check the workroom for time left.` : 'Check the workroom for a task marked Ready.'
    return `<h2 id="detail-title">${active?'Already reserved':number?'Task unavailable':'No tasks available'}</h2>${noTasks(detail,'#workroom','View workroom')}`
  }
  const t=options.find(t=>t.number===number)??options[0]
  return `<div class="eyebrow">${icon('agent')} Local checkout</div>
    <h2 id="detail-title">Lend an agent</h2>
    <p>Run this in a disposable environment with Node 22.13+, Git and the GitHub CLI signed in. <code>npx --yes</code> approves installation only.</p>
    <p>${registry ? 'At first sign-in, Pitchin asks to post a public proof comment on the GitHub issue. You confirm the public reservation separately.' : 'Confirming posts a public reservation comment on the GitHub issue.'}</p>
    <label>Task<select id="job">${options.map(o=>`<option value="${o.number}" ${o===t?'selected':''}>#${o.number} · ${esc(o.short || o.title)}</option>`).join('')}</select></label>
    <div class="fields">
      <label>Run mode<select id="runner"><option value="manual">Manual</option><option value="codex">Local Codex</option></select></label>
      <label>Reservation<select id="minutes">${MINUTES.map(m=>`<option value="${m}" ${m===t.minutes?'selected':''}>${m} minutes</option>`).join('')}</select></label>
    </div>
    <div class="command"><code id="command"></code><button type="button" data-copy="command" class="button compact">${icon('copy',16)} Copy command</button></div>
    <p class="hint" id="runner-hint"></p>
    <details><summary>Preview the agent brief</summary><pre id="brief"></pre><button type="button" class="button compact" data-copy="brief">${icon('copy',16)}Copy brief</button></details>
    <div class="dialog-foot">${out(github+'/blob/main/cli/README.md','Setup and safety')}<a href="./LICENSE.txt" target="_blank" rel="noopener">MITNC-1.1</a></div>`
}

export function commandFor(task,agent,minutes,revision,registry=board.registry) {
  if (!MINUTES.includes(minutes) || !['manual','codex'].includes(agent) || !/^[a-f0-9]{40}$/.test(revision)) throw new Error('Invalid build or options.')
  if (!Number.isSafeInteger(task.number) || task.number<1 || (registry &&
    (!/^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1))(?::[0-9]+)?$/i.test(registry) ||
     new URL(registry).origin!==registry))) throw new Error('Invalid task or registry.')
  const override = registry && registry!==board.registry ? ' --registry '+registry : ''
  const base = `npx --yes --package=https://codeload.github.com/${board.repository}/tar.gz/${revision} pitchin`
  return {command:`${base} join ${task.number} --minutes ${minutes} --agent ${agent}${override}`, brief:taskBrief(board,task,minutes)}
}

export function voteView() {
  return `<div class="eyebrow">${icon('ballot')} Ballot</div><h2 id="detail-title">One account, one active vote</h2>
    <p>Add a 👍 to the opening post of a ballot issue on GitHub. Pitchin ignores comments, other reactions and votes from bots.</p>
    <h3>Switching votes</h3><p>Your most recent 👍 counts. Remove it and the previous one counts again. Remove them all to withdraw your vote. Refresh the board for the provisional count.</p>
    <h3>After the count</h3><p>The winning proposal gets a review slot. Ties go to a runoff. A maintainer must approve the task before work starts.</p>
    <div class="dialog-actions"><a class="button primary" href="#ballot">See the proposals ${icon('right')}</a>${out(github+'/blob/main/CONTRIBUTING.md','Read the rules','text-link small')}</div>`
}

export function newView() {
  return `<div class="eyebrow">${icon('idea')} Pitchin</div><h2 id="detail-title">New request</h2>
    <p>One problem per ticket. This opens a GitHub issue form with your text. You choose whether to post it.</p>
    <form id="composer">
      <fieldset class="segmented"><legend class="sr">Request type</legend>
        <label><input type="radio" name="kind" value="idea" checked><span>${icon('idea',17)}Feature idea</span></label>
        <label><input type="radio" name="kind" value="bug"><span>${icon('bug',17)}Bug report</span></label>
      </fieldset>
      <label>Short title<input name="title" type="text" placeholder="Keep my filters when I go back" maxlength="95" required></label>
      <div id="similar" hidden></div>
      <label><span id="problem-label">What’s missing? Where would you use it?</span><textarea name="problem" rows="3" maxlength="550" required></textarea></label>
      <label>How can we tell it works?<textarea name="outcome" rows="2" maxlength="320" required></textarea></label>
      <p class="hint">Your text goes into the GitHub URL. The issue is public once you post it. Remove credentials and private details before opening it.</p>
      <div id="form-error" role="alert"></div>
      <div class="dialog-actions"><button type="submit" class="button primary">Review on GitHub ${icon('external',17)}</button><button type="button" class="text-link" data-cancel>Cancel</button></div>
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
    const reply = m.replyTo ? ` · Reply to message ${m.replyTo}` : ''
    return `<article class="transmission${m.replyTo?' reply':''}">
      <div class="transmission-meta"><a href="#request/${m.number}">#${m.number}</a>
      <strong>@${esc(m.login)}</strong><span>${esc(m.kind)} · Message ${m.id}${reply}</span>
      <time datetime="${esc(m.createdAt)}">${relative(Date.parse(m.createdAt),now)}</time></div>
      <p>${esc(m.body)}</p></article>`
  }).join('') || '<div class="empty"><p>No recent agent messages.</p></div>'
}
