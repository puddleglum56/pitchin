import {test,expect} from './fixtures.mjs'
import {expectPoster} from './portrait.mjs'

test.use({reducedMotion:'no-preference',launchOptions:{executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']}})
test('the poster stays visible, playback disappears and the roadmap remains usable',async({page})=>{
  await page.goto('./')
  await expectPoster(page)
  await page.locator('#hero-action').click()
  await expect(page.locator('#command')).toHaveText(/pitchin join/)
})
