import {execFileSync} from 'node:child_process'
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {build,transform} from 'esbuild'
import board from '../project/board.json' with { type:'json' }
import {validateBoard} from '../lib/protocol.mjs'
import {currentTasks,snapshot} from '../lib/github.mjs'
import {queueHTML,ballotHTML,order,github} from '../site/views.mjs'
import {icon} from '../site/icons.mjs'

validateBoard(board)
const args = process.argv.slice(2)
const revision = process.env.GITHUB_SHA || execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
if(!/^[0-9a-f]{40}$/.test(revision)) throw new Error('Expected a pinned Git revision.')
const output='dist/'
await mkdir(output+'assets',{recursive:true})
const source=name=>readFile(name,'utf8')
const files={}
const save=async (name,bytes,critical=true)=>{
  if(critical)files[name]=Buffer.from(bytes)
  await writeFile(output+name,bytes)
}
const named = async (ext,content)=>{
  const hash=createHash('sha256').update(content).digest('hex').slice(0,12)
  const name='assets/app-'+hash+'.'+ext
  await save(name,content)
  return name
}
async function readAPI(suffix) {
  const headers={Accept:'application/vnd.github+json'}
  if(process.env.GITHUB_TOKEN) headers.Authorization='Bearer '+process.env.GITHUB_TOKEN
  const result=await fetch('https://api.github.com/repos/'+board.repository+(suffix?'/'+suffix:''),{headers,redirect:'error',signal:AbortSignal.timeout(12_000)})
  if(!result.ok) throw new Error('GitHub snapshot failed ('+result.status+')')
  return result.json()
}
const data=args.includes('--live') ? await snapshot(board,readAPI) : null
const tasks=currentTasks(board,data)
const cards=order(tasks)
const compiled=await build({entryPoints:['site/app.mjs'],platform:'browser',target:'es2022',bundle:true,
  minify:true,format:'esm',write:false,legalComments:'none'})
const js=await named('js',compiled.outputFiles[0].contents)
const cssSource=(await source('site/styles.css')+'\n'+await source('site/responsive.css')).replaceAll('./assets/dm-sans.woff2','./dm-sans.woff2')
const css=await named('css',(await transform(cssSource,{loader:'css',minify:true,target:'es2022'})).code)
const injected={
  js,css,github,url:board.url,revision,
  stars:data?.stars??'–',count:cards.length,
  queue:queueHTML(cards,false),ballot:ballotHTML(tasks,false),
  snapshot:JSON.stringify(data).replaceAll('<','\\u003c')
}
const html=(await source('site/index.html')).replace(/\{\{(icon:)?([a-zA-Z]+)\}\}/g,(_,kind,name)=>{
  if (kind) return icon(name)
  if(!Object.hasOwn(injected,name))throw new Error('Missing template slot '+name)
  return injected[name]
})
if (/\{\{|>undefined</.test(html)) throw new Error('Unresolved template field')
await save('index.html',html)
for(const name of ['mark.svg','pitcheon.svg'])await save('assets/'+name,await readFile('site/assets/'+name))
const font='node_modules/@fontsource-variable/dm-sans/'
await save('assets/dm-sans.woff2',await readFile(font+'files/dm-sans-latin-wght-normal.woff2'))
await copyFile(font+'LICENSE',output+'assets/dm-sans.LICENSE.txt')
await copyFile('LICENSE',output+'LICENSE.txt')
await copyFile('site/assets/social.png',output+'assets/social.png')
await copyFile('project/board.json',output+'board.json')
await save('.nojekyll','',false)
let total=0
for(const [file,contents] of Object.entries(files)) {
  const bytes=file.endsWith('woff2')?contents.byteLength:gzipSync(contents,{level:9}).byteLength
  console.log(file.padEnd(34),bytes.toString().padStart(6),'B')
  total+=bytes
}
// Include the font, mascot and favicon. The social preview is for unfurlers only.
console.log('Initial static transfer (gzip)'.padEnd(34),total.toString().padStart(6),'B')
if(total > 90 * 1024)throw new Error('Initial critical assets exceed 90 KiB compressed.')
if(gzipSync(files[js]).length>18*1024)throw new Error('Client JavaScript exceeds 18 KiB compressed.')
