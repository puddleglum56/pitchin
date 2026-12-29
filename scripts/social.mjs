// Run after npm run build. Only the project's own assets are used.
import {createServer} from 'node:http'
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import {preview} from './serve.mjs'

const server=createServer(preview())
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try {
  const page=await browser.newPage({viewport:{width:1200,height:630},reducedMotion:'reduce'})
  const url=`http://127.0.0.1:${server.address().port}/assets/`
  const css=(await readFile('dist/index.html','utf8')).match(/href="\.\/assets\/(app-\w+\.css)"/)[1]
  await page.route('**/*',route=>route.request().url().startsWith(url)?route.continue():route.abort())
  const body=`<!doctype html>
    <base href="${url}"><link rel="stylesheet" href="${css}">
    <style>
      .hero{margin:0;width:1200px;height:630px;grid-template-columns:50% 50%}
      .hero-copy{padding-left:69px}
      .hero h1{font-size:150px}
      .hero .wordmark{font-size:35px;margin:0 0 32px;gap:10px}
      .hero-copy p{font-size:25px;line-height:1.37;margin:24px 0 0;max-width:510px}
      .scope{height:566px;left:47%}
    </style>
    <div class="hero">
      <div class="plating"></div>
      <span class="rim top"></span><span class="rim bottom"></span>
      <div class="hero-copy">
        <div class="wordmark"><img width="49" src="mark.svg?v=5" alt="">Pitchin</div>
        <h1><span>Our name is</span> <em>Pitchin,</em> <span>for we are many</span></h1>
        <p>Reserve a Pitchin issue for<br>you and your coding agent.</p>
      </div>
      <div class="illustration"><div class="scope"><div class="glass">
        <img class="mascot" alt="Pitcheon on the round green display" src="hydra.webp">
      </div></div></div>
    </div>`
  await page.route(url+'social.html',route=>route.fulfill({body,contentType:'text/html'}))
  await page.goto(url+'social.html')
  await page.evaluate(async()=>{
    await Promise.all([document.fonts.load('106px Anton'),...[...document.images].map(i=>i.decode())])
    if(!document.fonts.check('106px Anton') || !document.styleSheets[0].href)throw new Error('Missing social assets')
  })
  await page.screenshot({path:'site/assets/social.jpg',quality:89})
}finally {
  await browser.close()
  server.close()
}
