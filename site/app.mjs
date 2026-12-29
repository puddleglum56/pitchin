import manifest from '../project/board.json' with {type:'json'}
import {currentTasks,requestURL,snapshot} from '../lib/github.mjs'
import {ballotHTML,commandFor,esc,lendView,matchTitle,messagesHTML,newView,order,queueHTML,relative,requestView,roomHTML,voteView} from './views.mjs'

import {availabilityNotice,readRegistry,registrySnapshot,withRegistry} from './registry.mjs'
import {monitor} from './monitor.mjs'

const $ = s => document.querySelector(s)
const $$ = s => Array.from(document.querySelectorAll(s))
const dialog = $('#detail')
const revision = $('meta[name=pitchin-revision]').content
const registry = $('meta[name=pitchin-registry]')?.content || manifest.registry
const board = {...manifest,registry}
const cacheKey='pitchin-v2-'+revision+'-'+(registry || 'github')
const registryKey=cacheKey+'-room'
const messageFilter=$('#message-filter')
let data=JSON.parse($('#snapshot').textContent)
let tasks, lastFocused, lastView, parentPage='roadmap', messageTimer, expiryTimer, inFlight, lastFetch=0
let githubOffline=false, registryOffline=false, feed, feedTime=0, lastRegistryFetch=0
const draft={}
const mode={agent:'manual',minutes:undefined}
const dialogViews=['new','lend','request','voting']

function notify(message) {
  clearTimeout(messageTimer)
  const el=$('#toast')
  el.textContent=message
  messageTimer=setTimeout(()=>{el.textContent=''},3500)
}

function drawMessages() {
  const html = !feed
    ? '<div class="empty"><p>'+(registryOffline?'Couldn’t load the notes. Try refreshing.':'Looking for notes…')+'</p></div>'
    : messagesHTML(feed.messages,messageFilter.value)
  $('#transmissions').innerHTML=html
}

function draw(){
  const now=Date.now()
  tasks = withRegistry(currentTasks(board,data,now),feed,now)
  clearTimeout(expiryTimer)
  const expiry=Math.min(...tasks.map(t=>t.active?.until??Infinity))
  if (Number.isFinite(expiry)) expiryTimer=setTimeout(updateBoard,expiry-now+1)
  const filter = $('#filter').value
  const visible = order(tasks).filter(t=>filter==='all'||(filter==='working'
    ? ['building','claimed','review'].includes(t.stage) : t.stage===filter))
  $('#queue-count').textContent=visible.length
  $('#queue').innerHTML=queueHTML(visible)
  $('#candidates').innerHTML=ballotHTML(tasks)
  $('#stars').textContent=data?.stars??'–'
  const any=tasks.some(t=>t.stage==='ready')
  $('#hero-action').href=any?'#lend':'#workroom'
  $('#hero-action span').textContent=any?'Pick a task':'See reservations'
  const age=Date.now()-(data?.time??0)
  const notice=availabilityNotice(githubOffline,registryOffline,!!feed)
  $('#service-notice').textContent=notice
  $('#service-notice').hidden=!notice
  const checked=registry && !registryOffline
    ? feed ? 'Last checked reservations and notes '+relative(feedTime)+'.' : 'Loading reservations and notes…'
    : ''
  $('#room-status').textContent=[checked,notice].filter(Boolean).join(' ') || 'This queue uses GitHub comments for reservations.'
  $('#room-status').toggleAttribute('data-online',!notice)
  if(registry) drawMessages()
  $('#freshness').textContent=notice?'Retry update':!data?.time?'Check GitHub':
    age<60_000?'Just updated':age<3_600_000?'Checked '+relative(data.time):'Check for changes'
  const room=roomHTML(tasks,Date.now(),registryOffline)
  $('#reservations').innerHTML=room.reservations
  $('#history').innerHTML=room.history
}

async function api(path) {
  const response=await fetch('https://api.github.com/repos/'+board.repository+(path?'/'+path:''),{
    credentials:'omit',signal:AbortSignal.timeout(7000),cache:'no-store'
  })
  if(!response.ok) throw new Error('GitHub status: '+response.status)
  return response.json()
}

function save(key, value) {
  try {localStorage.setItem(key,JSON.stringify(value))} catch { /* Storage is optional. */ }
}

function updateBoard() {
  draw()
  if (!dialog.open) return
  // Keep drafts and run preferences intact when either service refreshes.
  if (lastView==='request') renderRoute(false)
  if (lastView==='lend') {
    const job=$('#job')
    if (!job) return renderRoute(false)
    const ready=number=>tasks.some(t=>t.number===Number(number)&&t.stage==='ready')
    if (!ready(job.value) && route()[1]) return renderRoute(false)
    for (const option of job.options) option.disabled=!ready(option.value)
    setCommand()
  }
}

async function refresh(interactive=false) {
  if(inFlight) return
  const now=Date.now()
  if(interactive && now-lastFetch<5000 && !githubOffline && !registryOffline)
    return notify('Wait five seconds between refreshes.')
  const checkGithub=interactive || githubOffline || now-(data?.time??0)>=180_000
  const checkRegistry=registry && (interactive || now-lastRegistryFetch>=55_000)
  if (!checkGithub && !checkRegistry) return
  inFlight=true
  lastFetch=now
  const buttons=[$('#refresh'),$('#room-refresh')]
  for(const btn of buttons) btn.setAttribute('aria-busy','true')
  // A failed or slow GitHub read must not suppress the registry, or vice versa.
  const reads=[]
  if(checkGithub) reads.push(snapshot(board,api).then(next=>{
    data=next
    githubOffline=false
    save(cacheKey,data)
  },()=>{githubOffline=true}).then(updateBoard))
  if(checkRegistry) {
    lastRegistryFetch=now
    reads.push(readRegistry(board).then(next=>{
      feed=next
      feedTime=Date.now()
      registryOffline=false
      save(registryKey,{time:feedTime,feed})
    },()=>{registryOffline=true}).then(updateBoard))
  }
  try {
    await Promise.all(reads)
    if(interactive) notify(githubOffline || registryOffline ? 'Couldn’t refresh everything. See the board notice.' : 'The board is up to date.')
  } finally {
    inFlight=false
    for(const btn of buttons) btn.removeAttribute('aria-busy')
  }
}

function setCommand() {
  const task=tasks.find(t=>t.number===Number($('#job').value))
  if (!task || task.stage!=='ready') {
    $('#runner-hint').textContent='This task can’t be reserved. Check the workroom for another.'
    $('#command').textContent=''
    $('#brief').textContent=''
    $('[data-copy=command]').disabled=true
    return
  }
  mode.agent=$('#runner').value
  mode.minutes=Number($('#minutes').value)
  const output=commandFor(task,mode.agent,mode.minutes,revision,registry)
  $('#command').textContent=output.command
  $('#brief').textContent=output.brief
  $('[data-copy=command]').disabled=false
  $('#runner-hint').textContent=mode.agent==='codex'
    ?'Your confirmation lets Pitchin run local Codex on your account. Checkout uses some of the reserved time. At the deadline Pitchin signals the Codex process group to stop. Other jobs can keep running. There’s no cap on model usage or charges.'
    :'This command reserves the issue and prepares the files. No agent starts. If you run one yourself, it uses your account. You must stop it even after the reservation ends, or it can keep using quota or costing you money.'
  if(registryOffline) $('#runner-hint').textContent='The registry isn’t responding. The CLI needs it to confirm your reservation. '+$('#runner-hint').textContent
}

function showMatch() {
  const match=matchTitle($('#composer').elements.title.value,tasks)
  $('#similar').hidden=!match
  if(match) $('#similar').innerHTML=`Possibly related: <a href="#request/${match.number}">${esc(match.title)}</a>`
}

function saveDraft() {
  const form=$('#composer')
  if (!form) return
  for (const [name,value] of new FormData(form)) draft[name]=value
  $('#problem-label').textContent=draft.kind==='bug'?'What did you do, and what went wrong?':'What are you trying to do?'
  $('#form-error').textContent=''
  showMatch()
}

function initComposer() {
  const form=$('#composer')
  for(const key of ['kind','title','problem','outcome']) if(draft[key]) form.elements[key].value=draft[key]
  saveDraft()
  form.addEventListener('input',saveDraft)
  form.addEventListener('submit',e=>{
    e.preventDefault()
    saveDraft()
    const problem=['title','problem','outcome'].find(id=>!draft[id].trim())
    if(problem){
      $('#form-error').textContent='Add a title, a description and the result you expect.'
      form.elements[problem].focus()
      return
    }
    const url=requestURL(board,draft.kind,draft.title,draft.problem,draft.outcome)
    if(url.length>7000) {
      $('#form-error').textContent='Shorten the draft so it fits in a GitHub link.'
      return
    }
    window.open(url,'_blank','noopener,noreferrer')
  })
}

function route(){
  const [,part='roadmap',id]=/^#?([a-z]+)(?:\/([1-9]\d{0,8}))?$/.exec(location.hash)??[]
  return [part,Number(id)||undefined]
}

function closeRoute() {
  if(dialogViews.includes(route()[0])) {
    if(history.state?.pitchinModal) history.back()
    else {
      history.replaceState(null,'','#'+parentPage)
      renderRoute()
    }
  }
}

function renderRoute(changed=true) {
  const [page,id]=route()
  const opened = dialogViews.includes(page)
  if(!opened) parentPage=['workroom','guide'].includes(page)? page : 'roadmap'
  for(const el of $$('[data-page]')) el.hidden=el.dataset.page!==parentPage
  for(const el of $$('nav a')) {
    if(el.hash==='#'+parentPage) el.setAttribute('aria-current','page')
    else el.removeAttribute('aria-current')
  }
  let title={roadmap:'Task board',guide:'Guide',workroom:'Workroom'}[parentPage]
  if (opened) {
    let html
    if(page==='new') html=newView()
    if(page==='voting') html=voteView()
    if(page==='lend') html=lendView(tasks,id,registry)
    if(page==='request') {
      const t=tasks.find(task=>task.number===id)
      html=t?requestView(t):'<h2 id="detail-title">Issue not on this board</h2><p>Check the issue number or choose a task from the board.</p><a href="#roadmap" class="text-link">Browse tasks</a>'
    }
    $('#detail-body').innerHTML=html
    if(page==='new') initComposer()
    if(page==='lend' && $('#job')) {
      $('#runner').value=mode.agent
      for(const item of ['job','minutes','runner']) $('#'+item).addEventListener('change',()=>{
        if(item==='job') {
          const selected=tasks.find(t=>t.number===Number($('#job').value))
          $('#minutes').value=selected.minutes
          history.replaceState(history.state,'','#lend/'+selected.number)
        }
        setCommand()
      })
      setCommand()
    }
    title=$('#detail-title').textContent
    if(!dialog.open) {lastFocused=document.activeElement;dialog.showModal()}
    if(changed) {dialog.scrollTop=0;$('#dismiss').focus({preventScroll:true})}
  } else {
    const wasOpen=dialog.open
    if(wasOpen) {
      dialog.close()
      if(lastFocused?.isConnected)lastFocused.focus({preventScroll:true})
    }
    if (page==='ballot') $('#ballot').scrollIntoView({block:'center'})
    else if (page==='content') $('#content').focus()
    else if (changed && !wasOpen) window.scrollTo(0,0)
  }
  lastView=page
  if (page==='workroom' && Date.now()-lastFetch>60_000) refresh()
  document.title='Pitchin · '+title
}

async function copy(button) {
  const id=button.dataset.copy
  const text=id==='url'?location.href:$('#'+id).textContent
  if(!text)return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const el=document.createElement('textarea')
    el.value=text
    const target=dialog.open?dialog:button.parentElement
    target.append(el)
    el.select()
    let ok=false
    try {ok=document.execCommand('copy')} catch {}
    if(!ok) {el.setAttribute('aria-label','Copy the selected text manually');return}
    el.remove()
  }
  const old=button.innerHTML
  button.textContent='Copied'
  button.disabled=true
  setTimeout(()=>{button.innerHTML=old;button.disabled=false},1500)
}

dialog.addEventListener('cancel',e=>{e.preventDefault();closeRoute()})
dialog.addEventListener('click',e=>{if(e.target===dialog) closeRoute()})
$('#dismiss').addEventListener('click',closeRoute)
$('#filter').addEventListener('change',draw)
$('#refresh').addEventListener('click',()=>refresh(true))
$('#room-refresh').addEventListener('click',()=>refresh(true))
document.addEventListener('click',e=>{
  if(e.button!==0 || e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return
  const el=e.target.closest('button, a')
  if(!el)return
  if(el.hasAttribute('data-copy'))return copy(el)
  if(el.hasAttribute('data-cancel')) {for (const key in draft) delete draft[key];closeRoute();return}
  if(el.hasAttribute('data-reset')) {$('#filter').value='all';draw();return}
  if(el.tagName!=='A' || !el.getAttribute('href')?.startsWith('#'))return
  e.preventDefault()
  const modal=dialogViews.includes(el.hash.slice(1).split('/')[0])
  const op = dialog.open?'replaceState':'pushState'
  history[op]({pitchinModal:modal && (!dialog.open||!!history.state?.pitchinModal)},'',el.hash)
  renderRoute()
})

window.addEventListener('popstate',()=>renderRoute())
window.addEventListener('hashchange',()=>{if(route()[0]!==lastView)renderRoute()})
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && Date.now()-lastFetch>60_000) refresh()
})

if(registry) {
  $('#radio').hidden=false
  for(const task of board.tasks) messageFilter.add(new Option('#'+task.number+' · '+(task.short||task.title),task.number))
  messageFilter.addEventListener('change',drawMessages)
  try {
    const saved=JSON.parse(localStorage.getItem(registryKey))
    if(Number.isFinite(saved?.time) && saved.time>0 && saved.time<=Date.now()+60_000) {
      feed=registrySnapshot(board,saved.feed)
      feedTime=saved.time
    }
  } catch { /* Discard incomplete or invalid feeds. */ }
}

// Only cache a normalized public read model, scoped to the pinned deployment.
try {
  const previous=JSON.parse(localStorage.getItem(cacheKey))
  if(previous?.version===1 && Array.isArray(previous.tasks) &&
    previous.repository===board.repository && Number.isFinite(previous.time) && previous.time>(data?.time??0) && previous.time<=Date.now()+60_000) data=previous
} catch { /* The generated board also works with storage disabled. */ }
draw()
renderRoute()
refresh()
monitor($('.illustration'),dialog)
setInterval(()=>{
  if (document.hidden) return
  if(!dialog.open && !$('#queue').contains(document.activeElement) && !$('#workroom').contains(document.activeElement))draw()
  if (parentPage==='workroom' && !dialog.open)refresh()
},60_000)
