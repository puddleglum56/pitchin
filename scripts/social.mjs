// Render the project-level social image from the same SVG and type as the page.
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
try {
  const page=await browser.newPage({viewport:{width:1200,height:630}})
  const font=(await readFile('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2')).toString('base64')
  const svg=async name=>'data:image/svg+xml;base64,'+(await readFile('site/assets/'+name+'.svg')).toString('base64')
  await page.setContent(`<!doctype html><style>
    @font-face{font-family:dm;src:url(data:font/woff2;base64,${font})}
    *{box-sizing:border-box}body{margin:0;color:#24203a;font:normal 29px/1.35 dm;background:linear-gradient(110deg,#f3efff,#ded3ff);padding:76px 72px}
    header{display:flex;gap:10px;align-items:center;font-size:40px;letter-spacing:-2.1px;font-weight:840}
    h1{font-size:88px;line-height:1.03;letter-spacing:-5px;margin:82px 0 25px;font-weight:820}
    h1 span{color:#633bd4}p{margin:0;width:520px;color:#51476f}
    .bird{position:absolute;right:38px;top:50px;width:540px}
    .field{position:absolute;inset:0 0 0 47%;background:radial-gradient(#7954c635 1.8px,transparent 2px) 0 0/23px 23px;mask-image:linear-gradient(90deg,transparent,black)}
    </style><div class="field"></div><header><img alt="" width="55" src="${await svg('mark')}">Pitchin</header><h1>Let's build<br><span>Pitchin.</span></h1><p>Pick a priority. Lend a coding agent.<br>Help ship the change.</p><img class="bird" alt="" src="${await svg('pitcheon')}">`)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:'site/assets/social.png'})
} finally {await browser.close()}
