import {test,expect} from './fixtures.mjs'
import {observeWebGL,expectPortrait,expectPoster} from './portrait.mjs'

// Do not inherit the Chromium executable or SwiftShader launch flags.
test.use({browserName:'firefox',launchOptions:{},reducedMotion:'no-preference'})

test('Firefox renders the portrait itself across multiple frames',async({page})=>{
  await page.addInitScript(observeWebGL)
  await page.goto('./')
  const supported=await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2'))
  if(!supported) {
    await expectPoster(page)
    test.skip(true,'Firefox has no WebGL2 context on this host. The static poster was verified.')
  }
  await expectPortrait(page)
})

test('Firefox keeps the poster when WebGL2 is disabled',async({page})=>{
  await page.addInitScript(()=>{
    const getContext=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...options) {
      if(type==='webgl2')return null
      return getContext.call(this,type,...options)
    }
  })
  await page.goto('./')
  await expectPoster(page)
})

test('Firefox keeps the upper head behind the right pigeon at icon sizes',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('./')
  const src=await page.locator('link[rel=icon]').getAttribute('href')
  await expect(page.locator('.wordmark img')).toHaveAttribute('src',src)
  await expect(page.locator('.foot-brand img')).toHaveAttribute('src',src)
  for(const size of [16,23,32,43]) {
    // Rasterize the SVG as an actual image at each size. Drawing the SVG
    // straight to canvas uses Firefox's default intrinsic aspect ratio.
    await page.evaluate(async ({src,size})=>{
      const icon=new Image(size,size)
      icon.src=src
      document.body.replaceChildren(icon)
      await icon.decode()
    },{src,size})
    const png=await page.locator('img').screenshot({scale:'css'})
    const result=await page.evaluate(async bytes=>{
      const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const {width,height}=image
      const ctx=new OffscreenCanvas(width,height).getContext('2d')
      ctx.drawImage(image,0,0)
      const pixels=ctx.getImageData(0,0,width,height).data
      const regions={upper:0,left:0,right:0,protrusion:0}
      for(let i=0;i<pixels.length;i+=4) {
        const [r,g]=[pixels[i],pixels[i+1]]
        if(g<130 || g-r<25)continue
        const x=((i/4)%width+.5)/width, y=(Math.floor(i/4/width)+.5)/height
        if(y<.3)regions.upper++
        if(y>.45 && x<.4)regions.left++
        if(y>.45 && x>.6)regions.right++
        // The gap just above the right bird was filled by the rear head.
        if(x>.73 && y>.32 && y<.39)regions.protrusion++
      }
      return regions
    },new Uint8Array(png))
    expect(Math.min(result.upper,result.left,result.right),size+'px mark').toBeGreaterThan(0)
    expect(result.protrusion,size+'px upper-right gap').toBe(0)
  }
})
