// The initial view always has a pre-rendered frame. Download WebGL only if
// the scope is on screen and the visitor actually wants motion.
export function monitor(scope,dialog) {
  const canvas=scope.querySelector('canvas'), toggle=scope.querySelector('button')
  const hint=scope.querySelector('[data-state]')
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  let paused=reduce.matches||!!navigator.connection?.saveData, visible=false, lost=false
  let drawing=null,requested=false,frame=0,last=0,elapsed=0,size=512
  let aimX=0,aimY=0,x=0,y=0,slow=0,budget=1000/24
  const mayPlay=()=>!paused&&!document.hidden&&visible&&!dialog.open&&!lost

  function unavailable(){
    cancelAnimationFrame(frame)
    lost=true
    scope.classList.remove('animated')
    toggle.hidden=true
    hint.textContent='Still image'
  }
  function tick(stamp) {
    if(!mayPlay()) return
    frame=requestAnimationFrame(tick)
    if(last&&stamp-last<budget-1.8)return
    const delta=last?stamp-last:0
    if(delta>88)slow++
    else slow=Math.max(0,slow-1)
    if(slow>5) {
      budget=1000/15
      size=Math.min(368,size)
      slow=0
    }
    elapsed+=Math.min(100,delta)*.001
    last=stamp
    x+=(aimX-x)*.125
    y+=(aimY-y)*.125
    try {drawing(elapsed,x,y,size)} catch {return unavailable()}
    if(!scope.classList.contains('animated'))scope.classList.add('animated')
  }
  function resize(){
    const pixels=canvas.clientWidth*Math.max(1.22,Math.min(devicePixelRatio,1.75))
    size=budget<50?Math.max(320,Math.min(672,Math.ceil(pixels/16)*16)):368
  }
  async function sync() {
    if(lost)return
    cancelAnimationFrame(frame)
    last=0
    toggle.hidden=false
    toggle.setAttribute('aria-label',paused?'Play the portrait of Pitcheon':'Pause the portrait of Pitcheon')
    toggle.classList.toggle('paused',paused)
    hint.textContent=paused?'Play':'Pause'
    if(!mayPlay())return
    if(drawing) frame=requestAnimationFrame(tick)
    else if(!requested){
      requested=true
      try{
        const {renderer}=await import(new URL(scope.dataset.renderer,document.baseURI).href)
        if(lost)return
        drawing=renderer(canvas)
        resize()
        sync()
      }catch{unavailable()}
    }
  }
  toggle.addEventListener('click',()=>{paused=!paused;sync()})
  reduce.addEventListener('change',()=>{paused=reduce.matches;sync()})
  document.addEventListener('visibilitychange',sync)
  new MutationObserver(sync).observe(dialog,{attributes:true,attributeFilter:['open']})
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas)
  new ResizeObserver(resize).observe(canvas)
  canvas.addEventListener('webglcontextlost',unavailable)
  scope.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch'||!mayPlay())return
    const box=canvas.getBoundingClientRect()
    aimX=1-2*(e.clientX-box.left)/box.width
    aimY=2*(e.clientY-box.top)/box.height-1
  },{passive:true})
  scope.addEventListener('pointerleave',()=>{aimX=aimY=0})
}
