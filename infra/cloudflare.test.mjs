import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync, rmSync, truncateSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {argumentsFor, checkBuild, checkMirror, configure, inspectAssets} from './cloudflare.mjs'
import {edge, loginLimiter} from './edge.mjs'

const env = {
  PITCHIN_WORKER:'pitchin', PITCHIN_D1_NAME:'pitchin-db',
  PITCHIN_D1_ID:'12345678-1111-2222-3333-123456789abc',
  CLOUDFLARE_ACCOUNT_ID:'1'.repeat(32), CLOUDFLARE_API_TOKEN:'private-token',
  PITCHIN_OPERATOR_TOKEN:'no-server-operator'
}

test('configuration includes one D1 database and an asset-first site without credentials', () => {
  const {config, args} = argumentsFor('config', env)
  assert.equal(args, undefined)
  assert.deepEqual(config.d1_databases, [{binding:'DB', database_name:'pitchin-db', database_id:env.PITCHIN_D1_ID}])
  assert.deepEqual(config.assets.run_worker_first, ['/v1/*'])
  assert.equal(config.preview_urls, false)
  for (const value of [env.CLOUDFLARE_ACCOUNT_ID, env.CLOUDFLARE_API_TOKEN, env.PITCHIN_OPERATOR_TOKEN]) {
    assert.ok(!JSON.stringify(config).includes(value))
  }
  assert.throws(() => configure('config', {...env, PITCHIN_D1_NAME:'../invalid'}))
  assert.throws(() => configure('config', {...env, PITCHIN_D1_ID:'placeholder'}))
})

test('dry-run works without an account, remote operations are separate and explicit', () => {
  const local = argumentsFor('dry-run', {})
  assert.equal(local.remote, false)
  assert.ok(local.args.includes('--dry-run'))
  assert.throws(() => argumentsFor('deploy', {...env, CLOUDFLARE_ACCOUNT_ID:undefined}))
  assert.throws(() => argumentsFor('bootstrap', env))
  const init = argumentsFor('bootstrap', {...env, PITCHIN_D1_ID:undefined})
  assert.deepEqual(init.args.slice(0, 3), ['d1','create','pitchin-db'])
  const migration = argumentsFor('migrate', env)
  assert.deepEqual(migration.args.slice(0, 6), ['d1','execute','DB','--remote','--file','../../server/schema.sql'])
  assert.equal(argumentsFor('deploy', env).args[0], 'deploy')
  assert.throws(() => argumentsFor('delete', env))
})

test('deploy rejects mixed queues, outdated builds and extra private assets', () => {
  const registry = 'https://pitchin.example.workers.dev'
  const config = configure('deploy', env)
  const board = {registry}
  const html = '<meta name="pitchin-revision" content="123"><meta name="pitchin-registry" content="' +
    registry + '"> assets/app-0123456789ab.js'
  const files = ['index.html', 'board.json', 'assets/app-0123456789ab.js', 'assets/anton.LICENSE.txt']
  checkBuild(config, board, board, html, files, '123')
  for (const manifest of [{}, {registry:'https://elsewhere.example.workers.dev'}]) {
    assert.throws(() => checkBuild(config, manifest, manifest, html, files, '123'))
  }
  // A canonical link can still contain the right URL even when a local test
  // override accidentally points the site's live reads at another queue.
  const override = html.replace(registry, 'http://localhost:8787') + '<link rel="canonical" href="' + registry + '/">'
  assert.throws(() => checkBuild(config, board, board, override, files, '123'))
  assert.throws(() => checkBuild(config, board, {}, html, files, '123'))
  assert.throws(() => checkBuild(config, board, board, html, files, '456'))
  for (const file of ['.env', 'db.sqlite', 'assets/app-222222222222.js']) {
    assert.throws(() => checkBuild(config, board, board, html, [...files, file], '123'))
  }
})

test('login attempts are bounded before upstream verification', () => {
  let now = 0
  const limiter = loginLimiter(() => now)
  for (let index = 0; index < 5; index++) assert.ok(limiter.limit({key:'a'}).success)
  assert.equal(limiter.limit({key:'a'}).success, false)
  assert.ok(limiter.limit({key:'b'}).success)
  now = 60_000
  assert.ok(limiter.limit({key:'a'}).success)
})

test('only explicit anonymous board summaries use the edge cache', async t => {
  const cache = new Map()
  const original = globalThis.caches
  t.after(() => {
    if (original) globalThis.caches = original
    else delete globalThis.caches
  })
  globalThis.caches = {default:{
    match:async key => cache.get(key.url)?.clone(),
    put:async (key, response) => cache.set(key.url, response)
  }}
  let calls = 0
  const api = edge(async (request, bindings) => {
    assert.equal(bindings.PITCHIN_OPERATOR_TOKEN, undefined)
    return Response.json({calls:++calls})
  })
  const path = 'https://pitchin.example.workers.dev/v1/projects/pitchin'
  const board = path + '?view=board'
  const get = (url, init) => api(new Request(url, init), env, {waitUntil() {}})
  assert.match((await get(board)).headers.get('Cache-Control'), /s-maxage=15/)
  assert.equal((await (await get(board)).json()).calls, 1)
  assert.equal((await (await get(path)).json()).calls, 2)
  await get(board, {headers:{Authorization:'Bearer ignored'}})
  await get(board, {headers:{Cookie:'auth=ignored'}})
  await get(board, {method:'POST'})
  await get(path + '/tasks/2/messages?view=board')
  assert.equal(calls, 6)
  assert.equal(cache.size, 1)
  assert.equal((await get('https://pitchin.example.workers.dev/missing')).status, 404)
})

test('only the complete main mirror and its advertised packs are permitted', () => {
  const sha = 'a'.repeat(40)
  const pack = 'pack-' + 'b'.repeat(40)
  const data = {
    HEAD:'ref: refs/heads/main\n', 'info/refs':sha + '\trefs/heads/main\n',
    'objects/info/packs':'P ' + pack + '.pack\n\n'
  }
  const files = [...Object.keys(data), 'objects/pack/' + pack + '.pack', 'objects/pack/' + pack + '.idx']
  const read = key => data[key]
  checkMirror(files, read, sha)
  assert.throws(() => checkMirror([...files, 'config'], read, sha))
  assert.throws(() => checkMirror(files.slice(0, -1), read, sha))
  assert.throws(() => checkMirror(files, read, 'c'.repeat(40)))
  data['objects/info/packs'] = 'P ../invalid.pack\n'
  assert.throws(() => checkMirror(files, read, sha))
})

test('the upload guard enforces the static asset size cap on disk', t => {
  const directory = mkdtempSync(join(tmpdir(), 'pitchin-upload-'))
  t.after(() => rmSync(directory, {recursive:true, force:true}))
  const file = join(directory, 'example.png')
  writeFileSync(file, '')
  truncateSync(file, 25 * 1024 * 1024)
  assert.deepEqual(inspectAssets(directory), ['example.png'])
  truncateSync(file, 25 * 1024 * 1024 + 1)
  assert.throws(() => inspectAssets(directory), /25 MiB/)
})
