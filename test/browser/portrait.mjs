import {expect} from './fixtures.mjs'

// Read portrait pixels immediately after the large POINTS batch. The later
// mist and screen effects can animate even when the portrait is all black.
export function observeWebGL(dropPortrait=false) {
  const monitor = window.cloud = {frames:0,dropped:0,portraits:[],screens:[]}
  if(!window.WebGL2RenderingContext)return
  const prototype = WebGL2RenderingContext.prototype
  const draw = prototype.drawArrays
  const sampleAt = new Set([0,3,12])
  function sample(gl) {
    const [x,y,width,height]=gl.getParameter(gl.VIEWPORT)
    const pixels = new Uint8Array(width*height*4)
    gl.readPixels(x,y,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    let hash=0,green=0
    for(let i=1;i<pixels.length;i+=4) {
      hash=Math.imul(hash,31)+pixels[i]
      if(pixels[i]>64 && pixels[i]>pixels[i-1]+12)green++
    }
    return {hash,coverage:green/(width*height)}
  }
  prototype.drawArrays = function(mode,first,count) {
    const portrait = mode===this.POINTS && count>10_000
    if(dropPortrait && portrait) {
      monitor.dropped++
      return
    }
    draw.call(this,mode,first,count)
    const measure=sampleAt.has(monitor.frames)
    if(portrait && measure) monitor.portraits.push({count,...sample(this)})
    if(mode===this.TRIANGLES && !this.getParameter(this.FRAMEBUFFER_BINDING)) {
      if(measure) monitor.screens.push(sample(this))
      monitor.frames++
    }
  }
}

export async function expectPortrait(page) {
  await expect(page.locator('.illustration.animated canvas')).toBeVisible({timeout:15_000})
  await expect(page.locator('.illustration canvas')).toHaveCSS('opacity','1')
  await expect.poll(()=>page.evaluate(()=>window.cloud.screens.length),{timeout:10_000}).toBe(3)
  const {portraits,screens}=await page.evaluate(()=>window.cloud)
  expect(portraits.length).toBeGreaterThanOrEqual(3)
  // A sparse mist alone covers below 1%. A portrait lights a substantial
  // fraction of the viewport, both offscreen and in the final visible pass.
  for(const pass of portraits) {
    expect(pass.count).toBeGreaterThan(10_000)
    expect(pass.coverage,'Green portrait coverage before mist').toBeGreaterThan(.01)
  }
  for(const frame of screens) expect(frame.coverage,'Green screen coverage').toBeGreaterThan(.01)
  expect(new Set(portraits.map(p=>p.hash)).size).toBeGreaterThan(1)
  expect(new Set(screens.map(s=>s.hash)).size).toBeGreaterThan(1)
}

export async function expectPoster(page) {
  await expect(page.locator('.playback [data-state]')).toHaveText(/still/i,{timeout:10_000})
  await expect(page.locator('.illustration')).not.toHaveClass(/animated/)
  await expect(page.locator('.playback')).toBeHidden()
  await expect(page.locator('.illustration canvas')).toHaveCSS('opacity','0')
  const poster=page.locator('.mascot')
  await expect(poster).toBeVisible()
  await expect(poster).toHaveCSS('opacity','1')
  expect(await poster.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true)
}
