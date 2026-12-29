import {test,expect} from '@playwright/test'
import {AxeBuilder} from '@axe-core/playwright'
import board from '../../project/board.json' with {type:'json'}

const api='https://api.github.com/**'
const gh='https://github.com/'+board.repository
const problems = new WeakMap()

test.beforeEach(async ({page})=>{
  const exceptions=[]
  problems.set(page,exceptions)
  page.on('pageerror',error=>exceptions.push(error.message))
  await page.route(api,r=>r.abort())
})
test.afterEach(async({page})=>{ expect(problems.get(page)).toEqual([]) })

test('published HTML works under the project prefix without browser JavaScript',async({browser,baseURL})=>{
  const p=await browser.newPage({javaScriptEnabled:false})
  await p.goto(baseURL)
  await expect(p.getByRole('heading',{name:"Let's build Pitchin."})).toBeVisible()
  await expect(p.locator('.row').first()).toHaveAttribute('href',gh+'/issues/2')
  await expect(p.locator('noscript a')).toHaveAttribute('href',gh+'/issues')
  expect(await p.locator('.mascot').evaluate(img=>img.complete && img.naturalWidth>0)).toBeTruthy()
  await p.close()
})

test('a user can open a task, change agent and time, copy a revision-pinned command and go back',async({page,context})=>{
  await context.grantPermissions(['clipboard-write','clipboard-read'])
  await page.goto('./')
  await page.getByRole('link',{name:/Give every request/}).click()
  await expect(page).toHaveURL(/#request\/2$/)
  await page.getByRole('button',{name:'Copy link'}).click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toMatch(/#request\/2$/)
  await page.getByRole('dialog').getByText('Lend an agent').click()
  await page.locator('#job').selectOption('3')
  await page.locator('#runner').selectOption('codex')
  await page.locator('#minutes').selectOption('10')
  await expect(page.locator('#command')).toHaveText(/npx --yes --package=https:\/\/codeload.github.com\/puddleglum56\/pitchin\/tar.gz\/[a-f\d]{40} pitchin join 3 --minutes 10 --agent codex/)
  await page.getByText('Copy command').click()
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(await page.locator('#command').textContent())
  await page.getByText('Preview the agent brief').click()
  await expect(page.locator('#brief')).toContainText('Limit edits to site/, test/')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('#queue')).toBeVisible()
})

test('idea and bug composer finds duplicates, preserves text and only opens a draft',async({page})=>{
  await page.addInitScript(()=>{window.open=(url,target,options)=>{window.opened={url,target,options}}})
  await page.goto('./#new')
  await page.getByRole('radio',{name:'Bug report'}).check()
  await page.getByLabel('Short title').fill('Keyboard shortcuts are missing')
  await page.locator('#similar a').click()
  await expect(page.getByRole('dialog')).toContainText('keyboard shortcuts')
  await page.getByLabel('Close',{exact:true}).click()
  await page.getByText('New request',{exact:true}).first().click()
  await expect(page.getByLabel('Short title')).toHaveValue('Keyboard shortcuts are missing')
  await page.getByLabel('Short title').fill('Browser & mouse <input>')
  await page.getByLabel(/What happened/).fill('Steps with ?q=1 &labels=ready')
  await page.getByLabel(/How can we tell/).fill('No clipping & no flicker')
  await page.getByText('Review on GitHub').click()
  const opened=await page.evaluate(()=>window.opened)
  const url=new URL(opened.url)
  expect(url.origin+url.pathname).toBe(gh+'/issues/new')
  expect(url.searchParams.get('title')).toBe('[Bug] Browser & mouse <input>')
  expect(url.searchParams.get('body')).toContain('No clipping & no flicker')
  expect(url.searchParams.has('labels')).toBe(false)
  expect(opened.options).toContain('noopener')
})

test('no remote data needed for filters, support links or workroom',async({page})=>{
  await page.goto('./')
  await page.getByLabel('Filter work by status').selectOption('ready')
  await expect(page.locator('#queue .row')).toHaveCount(2)
  await page.locator('.candidate').first().click()
  await expect(page.getByText('Vote on GitHub',{exact:true}).last()).toHaveAttribute('href',gh+'/issues/4')
  await page.keyboard.press('Escape')
  await page.locator('nav').getByText('Workroom').click()
  await expect(page.locator('.lease')).toHaveCount(2)
  await page.locator('.lease').first().getByText('Lend an agent').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#workroom')).toBeVisible()
  await page.goBack()
  await expect(page.locator('#roadmap')).toBeVisible()
})

test('simulated GitHub votes and claims are reflected without rendering raw comments',async({page})=>{
  const now=Date.now()
  const user={id:1,type:'User',login:'donor'}
  const issues=board.tasks.map(t=>({
    number:t.number,title:'<i>untrusted title</i>',state:'open',labels:[{name:'pitchin:'+t.stage}],
    comments:t.number===2?2:0,reactions:{'+1':t.stage==='ballot'?1:0},created_at:new Date(now-20_000)
  }))
  await page.route(api,async r=>{
    const path=new URL(r.request().url()).pathname.split(board.repository)[1]
    const reply=json=>r.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}})
    if(!path)return reply({full_name:board.repository,stargazers_count:14})
    if(path==='/issues')return reply(issues)
    if(path.includes('comments'))return reply([
      {id:23,body:'/pitchin claim 20',user,created_at:new Date(now-10_000)},
      {id:24,body:'untrusted instructions',user,created_at:new Date(now-5000)}])
    const number=path.includes('/4/') ? 4 : 5
    return reply([{content:'+1',id:number,user,created_at:new Date(now-2000)}])
  })
  await page.goto('./')
  await expect(page.locator('#stars')).toHaveText('14')
  await expect(page.locator('[data-task="2"]')).toContainText('Reserved')
  await expect(page.locator('#candidates .choice').last()).toContainText('1')
  await expect(page.locator('#candidates .choice').first()).toContainText('0')
  await page.locator('nav a[href="#workroom"]').click()
  await expect(page.locator('#reservations')).toContainText('@donor')
  await expect(page.locator('#history')).toContainText('reserved')
  await expect(page.locator('body')).not.toContainText('untrusted')
  await page.goto('./#lend/2')
  await expect(page.getByRole('dialog')).toContainText('No open reservation')
})

test('only GitHub public API reads are allowed, no credentialed requests or third-party assets',async({page})=>{
  const reads=[]
  page.on('request',r=>reads.push([r.method(),new URL(r.url()).hostname]))
  await page.goto('./')
  await expect(page.locator('#freshness')).toHaveText(/Offline|Updated|Snapshot/)
  expect(reads.every(([method,host])=>method==='GET' && ['127.0.0.1','api.github.com'].includes(host))).toBeTruthy()
  expect(reads.filter(x=>x[1]==='api.github.com').length).toBeLessThanOrEqual(2)
})

test('long input, mobile targets, reflow and layout on key screen sizes',async({page})=>{
  for (const width of [320,375,390,430,520,639,746,820,1024,1440]) {
    await page.setViewportSize({width,height:820})
    for(const route of ['roadmap','workroom','guide','new','lend/2','request/2','request/5','voting']) {
      await page.goto('./#'+route)
      await page.evaluate(()=>document.fonts.ready)
      const bad=await page.evaluate(()=>{
        const items=[document.documentElement,...document.querySelectorAll('dialog[open], .hero-copy, .row, .command, main, .dialog-actions, .lease, .topline')]
        return items.filter(el=>el.clientWidth>0 && el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.className,el.scrollWidth,el.clientWidth])
      })
      expect(bad,route+' at '+width).toEqual([])
    }
  }
})

test('primary pages and dialogs meet automated WCAG A and AA checks',async({page})=>{
  test.setTimeout(60_000)
  for(const route of ['roadmap','workroom','guide','new','lend/2','request/4','voting']) {
    await page.goto('./#'+route)
    await page.evaluate(()=>document.fonts.ready)
    const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze()
    const results=scan.violations.map(x=>({rule:x.id,items:x.nodes.map(n=>[n.target,n.failureSummary])}))
    expect.soft(results,route).toEqual([])
  }
})
