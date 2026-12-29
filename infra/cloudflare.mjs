import {execFileSync} from 'node:child_process'
import {lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {dirname, join, relative, sep} from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const generated = join(here, '.generated')
const placeholder = '00000000-0000-0000-0000-000000000000'
const name = /^[a-z][a-z0-9-]{0,61}[a-z0-9]$/
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const commands = ['config','dry-run','bootstrap','migrate','deploy']

export function configure(action, env) {
  if (!commands.includes(action)) throw new Error('Choose one of ' + commands.join(', ') + '.')
  const dry = action === 'dry-run'
  const worker = env.PITCHIN_WORKER ?? (dry ? 'pitchin-check' : '')
  const database = env.PITCHIN_D1_NAME ?? (dry ? 'pitchin-check' : '')
  const id = env.PITCHIN_D1_ID ?? (dry ? placeholder : '')
  if (!name.test(worker) || !name.test(database)) {
    throw new Error('Set PITCHIN_WORKER and PITCHIN_D1_NAME to lowercase names with optional hyphens.')
  }
  const basics = {name:worker, compatibility_date:'2026-01-15'}
  if (action === 'bootstrap') {
    if (id) throw new Error('D1 ID already supplied. Reuse the existing database.')
    return basics
  }
  if (!uuid.test(id) || (!dry && id === placeholder)) throw new Error('Set PITCHIN_D1_ID to the D1 UUID.')
  return {
    ...basics, main:'../edge.mjs',
    d1_databases:[{binding:'DB', database_name:database, database_id:id}],
    workers_dev:true, preview_urls:false, upload_source_maps:false,
    observability:{enabled:false},
    assets:{directory:'../../dist', run_worker_first:['/v1/*'], not_found_handling:'none'}
  }
}

export function argumentsFor(action, env) {
  const config = configure(action, env)
  if (action === 'config') return {config}
  const remote = action !== 'dry-run'
  if (remote && !/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID || '')) {
    throw new Error('Set CLOUDFLARE_ACCOUNT_ID to identify the intended account for remote changes.')
  }
  const args = {
    'dry-run':['deploy','--dry-run','--outdir','bundle'],
    bootstrap:['d1','create',env.PITCHIN_D1_NAME,'--no-update-config'],
    migrate:['d1','execute','DB','--remote','--file','../../server/schema.sql'],
    deploy:['deploy']
  }[action]
  return {config, args:[...args, '--config', action + '.json'], remote}
}

// Never mix a GitHub-only board, a test endpoint or an old bundle with a
// production registry. The canonical Worker origin ships in the pinned CLI.
export function checkBuild(config, manifest, published, html, files, revision) {
  const origin = manifest.registry
  if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(origin) ||
      new URL(origin).hostname.split('.')[0] !== config.name ||
      !html.includes('name="pitchin-registry" content="' + origin + '"') ||
      !isDeepStrictEqual(manifest, published) || !html.includes('name="pitchin-revision" content="' + revision + '"')) {
    throw new Error('Build the current revision with the approved workers.dev registry in project/board.json.')
  }
  for (const file of files) {
    if (!/^(?:index\.html|board\.json|LICENSE\.txt|\.nojekyll|assets\/[\w.-]+\.(?:svg|png|jpg|avif|webp|woff2|LICENSE\.txt)|assets\/app-[0-9a-f]{12}\.(?:css|js))$/.test(file) ||
        (/\.(?:css|js)$/.test(file) && !html.includes(file))) {
      throw new Error('Unrecognized or stale public asset. Build in a clean checkout before deployment.')
    }
  }
}

const mirrorPath = 'git/pitchin/'
const branch = 'refs/heads/main'

export function checkMirror(files, read, revision) {
  if (!files.length) return
  const expected = new Set(['HEAD', 'info/refs', 'objects/info/packs'])
  const packs = read('objects/info/packs').trim().split('\n')
  if (read('HEAD').trim() !== 'ref: ' + branch || read('info/refs').trim() !== revision + '\t' + branch) {
    throw new Error('The Git mirror must publish only the current main revision.')
  }
  for (const line of packs) {
    const match = /^P (pack-[a-f0-9]{40})\.pack$/.exec(line)
    if (!match) throw new Error('Invalid Git pack manifest.')
    for (const ext of ['pack','idx']) expected.add('objects/pack/' + match[1] + '.' + ext)
  }
  if (files.length !== expected.size || files.some(file => !expected.has(file))) {
    throw new Error('Incomplete or unexpected Git mirror files.')
  }
}

export function inspectAssets(directory, revision) {
  const site = []
  const mirror = []
  if (!lstatSync(directory).isDirectory()) throw new Error('Expected a local build directory.')
  for (const entry of readdirSync(directory, {recursive:true, withFileTypes:true})) {
    if (entry.isDirectory()) continue
    if (!entry.isFile()) throw new Error('Unexpected link in public assets.')
    const path = join(entry.parentPath, entry.name)
    const file = relative(directory, path).split(sep).join('/')
    if (lstatSync(path).size > 25 * 1024 * 1024) throw new Error('Asset exceeds 25 MiB: ' + file)
    if (file.startsWith(mirrorPath)) mirror.push(file.slice(mirrorPath.length))
    else if (file.startsWith('git/')) throw new Error('Unexpected Git export.')
    else site.push(file)
  }
  checkMirror(mirror, file => readFileSync(join(directory, mirrorPath, file), 'utf8'), revision)
  return site
}

function verifyDistribution(config, production) {
  const read = path => readFileSync(join(root, path), 'utf8')
  const revision = execFileSync('git', ['rev-parse','HEAD'], {cwd:root, encoding:'utf8'}).trim()
  const files = inspectAssets(join(root, 'dist'), revision)
  if (production) checkBuild(config, JSON.parse(read('project/board.json')), JSON.parse(read('dist/board.json')),
    read('dist/index.html'), files, revision)
}

function run(action) {
  const {config, args, remote} = argumentsFor(action, process.env)
  if (action === 'deploy' || action === 'dry-run') verifyDistribution(config, remote)
  mkdirSync(generated, {recursive:true})
  const file = join(generated, action + '.json')
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n')
  console.log('Generated', file)
  if (!args) return
  const env = {PATH:process.env.PATH, WRANGLER_SEND_METRICS:'false', WRANGLER_HIDE_BANNER:'true',
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false'}
  if (remote) {
    for (const key of ['HOME','CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_API_TOKEN','XDG_CONFIG_HOME']) {
      if (process.env[key]) env[key] = process.env[key]
    }
  } else {
    env.HOME = join(generated, 'local')
    env.CI = 'true'
  }
  execFileSync(process.env.WRANGLER || 'wrangler', args, {cwd:generated, env, stdio:'inherit'})
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node infra/cloudflare.mjs ' + commands.join('|'))
    run(process.argv[2])
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
