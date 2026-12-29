import {test,expect} from './fixtures.mjs'

test.use({reducedMotion:'no-preference',launchOptions:{executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']}})
test('the poster stays visible, playback disappears and the roadmap remains usable',async({page})=>{
  await page.goto('./')
  await expect(page.locator('.playback [data-state]')).toHaveText('Still')
  await expect(page.locator('.illustration')).not.toHaveClass(/animated/)
  await expect(page.locator('.playback')).toBeHidden()
  await expect(page.locator('.illustration canvas')).toHaveCSS('opacity','0')
  await expect(page.locator('.mascot')).toBeVisible()
  expect(await page.locator('.mascot').evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true)
  await page.locator('#hero-action').click()
  await expect(page.locator('#command')).toHaveText(/pitchin join/)
})
