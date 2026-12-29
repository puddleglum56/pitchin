import board from '../project/board.json' with {type:'json'}
import {currentTasks,requestURL,snapshot} from '../lib/github.mjs'
import {ballotHTML,commandFor,esc,lendView,matchTitle,newView,order,queueHTML,relative,requestView,roomHTML,voteView} from './views.mjs'

const $ = s => document.querySelector(s)
const $$ = s => Array.from(document.querySelectorAll(s))
const dialog = $('#detail')
const revision = $('meta[name=pitchin-revision]').content
const cacheKey='pitchin-v1-'+revision
let data=JSON.parse($('#snapshot').textContent)
let tasks, lastFocused, lastView, parentPage='roadmap', messageTimer, inFlight, lastFetch=0
let offline=false
const draft={}
const mode={agent:'manual',minutes:undefined}
const dialogViews=['new','lend','request','voting']

function notify(message) {
  clearTimeout(messageTimer)
  const el=$('#toast')
  el.textContent=message
  messageTimer=setTimeout(()=>{el.textContent=''},3500)
}

function draw(){
  tasks = currentTasks(board,data)
  const filter = $('#filter').value
  const visible = order(tasks).filter(t=>filter==='all'||(filter==='working'
    ? ['building','claimed','review'].includes(t.stage) : t.stage===filter))
  $('#queue-count').textContent=visible.length
  $('#queue').innerHTML=queueHTML(visible)
  $('#candidates').innerHTML=ballotHTML(tasks)
  $('#stars').textContent=data?.stars??'–'
  const any=tasks.some(t=>t.stage==='ready')
  $('#hero-action').href=any?'#lend':'#workroom'
  $('#hero-action').childNodes[1].textContent=any?'Lend an agent ':'Open workroom '
  const age=Date.now()-(data?.time??0)
  $('#freshness').textContent=offline?'Offline · Retry':!data?.time?'Refresh from GitHub':
    age<60_000?'Updated just now':age<3_600_000?'Updated '+relative(data.time):'Snapshot · Refresh'
  const room=roomHTML(tasks)
  $('#reservations').innerHTML=room.reservations
  $('#history').innerHTML=room.history
}

async function api(path) {
  const response=await fetch('https://api.github.com/repos/'+board.repository+(path?'/'+path:''),{
    credentials:'omit',signal:AbortSignal.timeout(7000),cache:'no-store'
  })
  if(!response.ok) throw new Error('GitHub returned '+response.status)
  return response.json()
}

async function refresh(interactive=false) {
  if(inFlight) return
  if(interactive && Date.now()-lastFetch<5000) return notify('Just checked GitHub. Try again in a few seconds.')
  if(!interactive && Date.now()-Math.max(lastFetch,data?.time??0)<180_000 && !offline) return
  inFlight=true
  lastFetch=Date.now()
  const buttons=[$('#refresh'),$('#room-refresh')]
  for(const btn of buttons) btn.setAttribute('aria-busy','true')
  try{
    const next=await snapshot(board,api)
    data=next
    offline=false
    try {localStorage.setItem(cacheKey,JSON.stringify(next))} catch { /* Storage is optional. */ }
    if(interactive) notify('Updated from GitHub.')
  } catch {
    offline=true
    if(interactive) notify('GitHub is unavailable. Showing the last saved board.')
  } finally {
    inFlight=false
    for(const btn of buttons) btn.removeAttribute('aria-busy')
    draw()
    // Never discard a draft or unexpectedly switch the selected task.
    if(dialog.open && lastView==='request') renderRoute(false)
  }
}

function setCommand() {
  const task=tasks.find(t=>t.number===Number($('#job').value))
  if (!task || task.stage!=='ready') {
    $('#runner-hint').textContent='Availability changed. Check the workroom for another task.'
    $('#command').textContent=''
    $('[data-copy=command]').disabled=true
    return
  }
  mode.agent=$('#runner').value
  mode.minutes=Number($('#minutes').value)
  const output=commandFor(task,mode.agent,mode.minutes,revision)
  $('#command').textContent=output.command
  $('#brief').textContent=output.brief
  $('[data-copy=command]').disabled=false
  $('#runner-hint').textContent=mode.agent==='codex'
    ?'After confirmation, starts your local Codex CLI and stops it at the deadline. Model usage can cost money. Review the local diff yourself.'
    :'Prepares a checkout and prints the brief for Claude Code, OpenCode or another agent. The reservation expires automatically. You control when your agent stops.'
}

function showMatch() {
  const match=matchTitle($('#composer').elements.title.value,tasks)
  $('#similar').hidden=!match
  if(match) $('#similar').innerHTML=`Similar request · <a href="#request/${match.number}">${esc(match.title)}</a>`
}

function saveDraft() {
  const form=$('#composer')
  if (!form) return
  for (const [name,value] of new FormData(form)) draft[name]=value
  $('#problem-label').textContent=draft.kind==='bug'?'What happened? Include steps to reproduce.':'What do you want to do?'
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
      $('#form-error').textContent='Fill in all three fields to prepare a draft.'
      form.elements[problem].focus()
      return
    }
    const url=requestURL(board,draft.kind,draft.title,draft.problem,draft.outcome)
    if(url.length>7000) {
      $('#form-error').textContent='Please shorten your description before continuing.'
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
  let title={roadmap:'Community roadmap',guide:'How it works',workroom:'Workroom'}[parentPage]
  if (opened) {
    let html
    if(page==='new') html=newView()
    if(page==='voting') html=voteView()
    if(page==='lend') html=lendView(tasks,id)
    if(page==='request') {
      const t=tasks.find(task=>task.number===id)
      html=t?requestView(t):'<h2 id="detail-title">Request unavailable</h2><p>This request isn’t on the approved board.</p><a href="#roadmap" class="text-link">Back to the board</a>'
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
    dialog.append(el)
    el.select()
    let ok=false
    try {ok=document.execCommand('copy')} catch {}
    if(!ok) {el.setAttribute('aria-label','Select and copy this text');return}
    el.remove()
  }
  const old=button.innerHTML
  button.textContent='Copied!'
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

// Only cache a normalized public read model, scoped to the pinned deployment.
try {
  const previous=JSON.parse(localStorage.getItem(cacheKey))
  if(previous?.version===1 && Array.isArray(previous.tasks) &&
    previous.repository===board.repository && previous.time>(data?.time??0) && previous.time<=Date.now()+60_000) data=previous
} catch { /* The generated board also works with storage disabled. */ }
draw()
renderRoute()
refresh()
setInterval(()=>{
  if (document.hidden) return
  if(!dialog.open && !$('#queue').contains(document.activeElement) && !$('#workroom').contains(document.activeElement))draw()
  if (parentPage==='workroom' && !dialog.open)refresh()
},60_000)
