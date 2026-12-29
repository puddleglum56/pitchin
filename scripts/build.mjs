import {execFileSync} from 'node:child_process'
import {readFile,writeFile,copyFile,mkdir,rm} from 'node:fs/promises'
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
const registry=process.env.PITCHIN_REGISTRY??board.registry??''
if (registry) {
  const url=new URL(registry)
  if(registry!==url.origin || !(url.protocol==='https:' || (url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname))))throw new Error('Expected a secure registry origin or loopback development URL.')
}
const output='dist/'
await rm(output,{recursive:true,force:true})
await mkdir(output+'assets',{recursive:true})
const source=name=>readFile(name,'utf8')
const files={}
const save=async (name,bytes,critical=true)=>{
  if(critical)files[name]=Buffer.from(bytes)
  await writeFile(output+name,bytes)
}
const named = async (ext,content,critical=true)=>{
  const hash=createHash('sha256').update(content).digest('hex').slice(0,12)
  const name='assets/app-'+hash+'.'+ext
  await save(name,content,critical)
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
const motion=(await build({entryPoints:['site/hydra/renderer.mjs'],platform:'browser',target:'es2022',bundle:true,
  minify:true,format:'esm',write:false,legalComments:'none'})).outputFiles[0].contents
const hydra=await named('js',motion,false)
const cssSource=await source('site/styles.css')+'\n'+await source('site/responsive.css')
const css=await named('css',(await transform(cssSource,{loader:'css',minify:true,target:'es2022'})).code)
const injected={
  js,hydra,css,github,url:board.url,revision,short:revision.slice(0,7),registry,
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
for(const name of ['mark.svg','grain.svg','wear.svg','hydra.avif','scope.svg','conduit.svg'])await save('assets/'+name,await readFile('site/assets/'+name))
await copyFile('site/assets/hydra.webp',output+'assets/hydra.webp')
const font='node_modules/@fontsource/anton/'
await save('assets/anton.woff2',await readFile(font+'files/anton-latin-400-normal.woff2'))
await copyFile(font+'LICENSE',output+'assets/anton.LICENSE.txt')
await copyFile('LICENSE',output+'LICENSE.txt')
await copyFile('site/assets/social.jpg',output+'assets/social.jpg')
await copyFile('project/board.json',output+'board.json')
await save('.nojekyll','',false)
let total=0
for(const [file,contents] of Object.entries(files)) {
  const bytes=/\.(woff2|avif)$/.test(file)?contents.byteLength:gzipSync(contents,{level:9}).byteLength
  console.log(file.padEnd(34),bytes.toString().padStart(6),'B')
  total+=bytes
}
// Include the font, mascot and favicon. The social preview is for unfurlers only.
console.log('Initial static transfer (gzip)'.padEnd(34),total.toString().padStart(6),'B')
if(total > 90 * 1024)throw new Error('Initial critical assets exceed 90 KiB compressed.')
if(gzipSync(files[js]).length>18*1024)throw new Error('Client JavaScript exceeds 18 KiB compressed.')
const motionSize=gzipSync(motion,{level:9}).length
console.log('Optional 3D renderer (gzip)'.padEnd(34),String(motionSize).padStart(6),'B')
if(motionSize>10*1024)throw new Error('3D renderer exceeds 10 KiB compressed.')
