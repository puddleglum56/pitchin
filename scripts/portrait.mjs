// Recreate the static reduced-motion poster directly from the WebGL model.
// Usage: node scripts/portrait.mjs [output.png] [seconds] [size]
import {chromium} from 'playwright'
import {build} from 'esbuild'
import {writeFile} from 'node:fs/promises'
const [file='dist/pitcheon.png',second='0',extent='720']=process.argv.slice(2)
const bundle=await build({entryPoints:['site/hydra/renderer.mjs'],bundle:true,write:false,globalName:'Hydra',format:'iife'})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text())})
  await page.setContent('<canvas></canvas>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const png=await page.evaluate(([time,size])=>{
    const c=document.querySelector('canvas')
    window.Hydra.renderer(c)(time,0,0,size)
    const gl=c.getContext('webgl2')
    if(gl.getError()) throw new Error('WebGL render error')
    return c.toDataURL()
  },[Number(second),Number(extent)])
  await writeFile(file,Buffer.from(png.split(',')[1],'base64'))
}finally{await browser.close()}
