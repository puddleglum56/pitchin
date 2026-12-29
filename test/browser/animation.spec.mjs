import {test,expect} from './fixtures.mjs'
import {observeWebGL,expectPortrait,expectPoster} from './portrait.mjs'

test.use({reducedMotion:'no-preference'})

async function rendererURL(page) {
  return page.locator('.illustration').evaluate(el=>new URL(el.dataset.renderer,document.baseURI).href)
}

test('WebGL point cloud changes actual pixels and pause stops drawing until resumed',async({page,network})=>{
  await page.addInitScript(observeWebGL)
  await page.goto('./')
  await expectPortrait(page)
  expect(network.local).toContain(await rendererURL(page))
  const pause=page.getByRole('button',{name:'Pause Pitcheon animation'})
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

test('a silent portrait draw failure leaves the poster visible even with working WebGL',async({page})=>{
  await page.addInitScript(observeWebGL,true)
  await page.goto('./')
  await expect.poll(()=>page.evaluate(()=>window.cloud.dropped)).toBeGreaterThan(0)
  await expectPoster(page)
})
