import {test,expect} from './fixtures.mjs'

test.use({reducedMotion:'no-preference'})

async function rendererURL(page) {
  return page.locator('.illustration').evaluate(el=>new URL(el.dataset.renderer,document.baseURI).href)
}

// Read back real pixels before Chromium discards the drawing buffer. Observe
// existing draw calls without scheduling frames or changing the GL context.
function observeWebGL() {
  const prototype = WebGL2RenderingContext.prototype
  const draw = prototype.drawArrays
  const monitor = window.cloud = {frames:0,largestBatch:0,samples:[]}
  prototype.drawArrays = function(mode,first,count) {
    draw.call(this,mode,first,count)
    if(mode===this.POINTS) monitor.largestBatch=Math.max(monitor.largestBatch,count)
    if(mode!==this.TRIANGLES || this.getParameter(this.FRAMEBUFFER_BINDING)) return
    monitor.frames++
    if(monitor.samples.length>=3)return
    const pixels = new Uint8Array(96*96*4)
    const x = (this.drawingBufferWidth-96)/2, y = (this.drawingBufferHeight-96)/2
    this.readPixels(x,y,96,96,this.RGBA,this.UNSIGNED_BYTE,pixels)
    let hash=0,lit=0
    for(let i=1;i<pixels.length;i+=4) {
      hash=Math.imul(hash,31)+pixels[i]
      if(pixels[i]>40)lit++
    }
    monitor.samples.push({hash,lit})
  }
}

test('WebGL point cloud changes actual pixels and pause stops drawing until resumed',async({page,network})=>{
  await page.addInitScript(observeWebGL)
  await page.goto('./')
  await expect(page.locator('.illustration.animated canvas')).toBeVisible({timeout:15_000})
  await expect(page.locator('.illustration canvas')).toHaveCSS('opacity','1')
  expect(network.local).toContain(await rendererURL(page))
  const pause=page.getByRole('button',{name:'Pause Pitcheon animation'})
  await expect(pause).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>window.cloud.samples.length),{timeout:10_000}).toBe(3)
  const {largestBatch,samples} = await page.evaluate(()=>window.cloud)
  expect(largestBatch).toBeGreaterThan(10_000)
  expect(Math.min(...samples.map(s=>s.lit))).toBeGreaterThan(10)
  expect(new Set(samples.map(s=>s.hash)).size).toBeGreaterThan(1)
  await pause.click()
  const play=page.getByRole('button',{name:'Play Pitcheon animation'})
  await expect(play).toBeVisible()
  const count=()=>page.evaluate(()=>window.cloud.frames)
  const frozen=await count()
  // Give the compositor enough time for several frames at the lowest rate.
  await page.evaluate(async()=>{
    const until=performance.now()+350
    while(performance.now()<until) await new Promise(requestAnimationFrame)
  })
  expect(await count()).toBe(frozen)
  await play.click()
  await expect.poll(count).toBeGreaterThan(frozen)
})

test('reduced motion keeps the static poster and skips the renderer until explicit opt-in',async({page,network})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('./')
  const play=page.getByRole('button',{name:'Play Pitcheon animation'})
  await expect(play).toBeVisible()
  await expect(page.locator('.mascot')).toBeVisible()
  const url=await rendererURL(page)
  expect(network.local).not.toContain(url)
  await expect(page.locator('.illustration')).not.toHaveClass(/animated/)
  await play.press('Enter')
  await expect(page.locator('.illustration.animated canvas')).toBeVisible({timeout:15_000})
  expect(network.local.filter(item=>item===url)).toHaveLength(1)
  await expect(page.getByRole('button',{name:'Pause Pitcheon animation'})).toBeVisible()
})
