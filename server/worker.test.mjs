import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash, randomBytes} from 'node:crypto'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import board from '../project/board.json' with {type:'json'}
import {registry} from './registry.mjs'
import {createHandler} from './worker.mjs'
import {openDatabase, localServer} from './local.mjs'

const random = () => randomBytes(32).toString('hex')
const site = 'https://pitchin.example'
const project = '/v1/projects/pitchin'
const task = project + '/tasks/2/'
const second = '/v1/projects/second'
const root = 'https://api.github.com/repos/' + board.repository
const alice = {type:'User', id:42, login:'alice'}
const bob = {type:'User', id:99, login:'bob'}
const label = {name:'pitchin:ready'}

function fixture(t) {
  const projects = registry({pitchin:board, second:{...board, repository:'another/test'}})
  const db = openDatabase()
  t.after(() => db.close())
  const env = {DB:db}
  const gh = new Map()
  const issue = {number:2, state:'open', labels:[label]}
  gh.set(root + '/issues/2', issue)
  let now = Date.parse('2026-01-01T12:00:00Z')
  const advance = ms => { now += ms }
  const handle = createHandler({projects, read:async url => gh.get(url), clock:() => now})
  async function request(path, {body, token, origin = site, headers = {}, method} = {}) {
    const init = {
      method:method ?? (body === undefined ? 'GET' : 'POST'),
      headers:{'Content-Type':'application/json', ...headers},
      body:body === undefined ? undefined : JSON.stringify(body)
    }
    if (token) init.headers.Authorization = 'Bearer ' + token
    const res = await handle(new Request(origin + path, init), env)
    return {status:res.status, data:await res.json(), headers:res.headers}
  }
  function proof(user = alice, commentId = 1) {
    const secret = random()
    const digest = createHash('sha256').update(site + '\npitchin\n' + secret).digest('hex')
    const time = new Date(now).toISOString()
    const comment = {user, id:commentId, created_at:time, updated_at:time,
      issue_url:root + '/issues/2', body:'/pitchin login ' + digest}
    gh.set(root + '/issues/comments/' + commentId, comment)
    return {comment, input:{project:'pitchin', number:2, secret, commentId}}
  }
  async function login(user = alice, commentId = user.id) {
    const {input} = proof(user, commentId)
    const {data, status} = await request('/v1/session', {body:input})
    assert.equal(status, 201)
    assert.equal(data.login, user.login)
    assert.match(data.token, /^pit_[a-f0-9]{64}$/)
    return data.token
  }
  const post = (action, token, body) => request(task + action, {token, body})
  return {request, gh, login, proof, post, env, issue, advance}
}

test('public, read-only discovery and task scopes are approved at deployment', async t => {
  const {request} = fixture(t)
  const index = await request('/v1/projects')
  assert.equal(index.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(index.data.projects.map(p => p.id), ['pitchin', 'second'])
  const {data} = await request(project)
  assert.equal(data.project.repository, board.repository)
  assert.deepEqual(data.tasks, board.tasks.map(t => ({...t, lease:null})))
  for (const path of [task + 'messages', task + 'claim', task + 'release', task + 'handoff']) {
    const response = await request(path, {body:{}})
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
  }
  assert.equal((await request(project + '/tasks/111/messages')).status, 404)
  assert.equal((await request(project, {method:'DELETE'})).status, 405)
  assert.equal((await request('/v1/projects/unknown')).status, 404)
  assert.throws(() => registry({test:board, alias:board}))
})

test('proof is origin-bound, single-use, fresh, scoped and never exposes credentials', async t => {
  const {request, proof, advance, env} = fixture(t)
  const {input} = proof()
  const login = options => request('/v1/session', {body:input, ...options})
  assert.equal((await login({origin:'https://another.example'})).status, 401)
  assert.equal((await login({body:{...input, secret:random()}})).status, 401)
  assert.equal((await login({token:'ghp_do_not_send'})).status, 400)
  const response = await login()
  assert.equal(response.status, 201)
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  const {token} = response.data
  assert.equal((await login()).status, 409)
  const me = await request('/v1/me?project=pitchin', {token})
  assert.equal(me.data.login, 'alice')
  assert.equal(me.headers.get('access-control-allow-origin'), null)
  assert.equal((await request('/v1/me?project=second', {token})).status, 401)
  const session = JSON.stringify(env.DB.prepare('SELECT * FROM sessions').bind().all())
  assert.ok(!session.includes(token) && !session.includes(input.secret))
  advance(86_400_000)
  assert.equal((await request('/v1/me?project=pitchin', {token})).status, 401)
  assert.equal((await login()).status, 401)
})

test('login rejects bots, edited or misplaced proofs, old comments and exhausted limits', async t => {
  const {request, proof, advance, env, login} = fixture(t)
  for (const change of [{user:{...alice,type:'Bot'}},{updated_at:'later'},{issue_url:root + '/issues/3'},{id:888}]) {
    const {comment, input} = proof()
    Object.assign(comment, change)
    assert.equal((await request('/v1/session', {body:input})).status, 401)
  }
  const {input} = proof()
  advance(300_001)
  assert.equal((await request('/v1/session', {body:input})).status, 401)
  for (let i = 1; i <= 6; i++) await login(alice, i)
  assert.equal((await request('/v1/session', {body:proof(alice, 7).input})).status, 409)
  env.LOGIN_LIMITER = {limit:async () => ({success:false})}
  assert.equal((await request('/v1/session', {body:input})).status, 429)
})

test('claims must pass the manifest, live GitHub labels and duration rules', async t => {
  const {issue, login, post, request} = fixture(t)
  const token = await login()
  assert.equal((await post('claim', token, {minutes:11})).status, 400)
  assert.equal((await request(project + '/tasks/4/claim', {token,body:{minutes:10}})).status, 409)
  for (const patch of [{locked:true},{state:'closed'},{labels:[label,{name:'pitchin:review'}]},
    {labels:[]},{pull_request:{}}]) {
    const old = {...issue}
    Object.assign(issue, patch)
    assert.equal((await post('claim', token, {minutes:20})).status, 409)
    delete issue.pull_request
    delete issue.locked
    Object.assign(issue, old)
  }
})

test('separate SQLite writers racing for one task produce one durable winner', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'pitchin-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const file = join(dir, 'shared.sqlite')
  openDatabase(file).close()
  const gate = new SharedArrayBuffer(4)
  const now = Date.now()
  const results = await Promise.all([1, 2].map(async author => {
    const worker = new Worker(new URL('./fixtures/contender.mjs', import.meta.url), {
      workerData:{gate, author, file, now}
    })
    return (await once(worker, 'message'))[0]
  }))
  assert.equal(results.filter(Boolean).length, 1)
  const db = openDatabase(file)
  t.after(() => db.close())
  assert.equal(db.prepare('SELECT * FROM events').bind().all().results.length, 1)
})

test('expired leases never resurrect, stale IDs cannot end newer work and the UTC cap persists', async t => {
  const {request, post, login, advance} = fixture(t)
  const token = await login()
  const other = await login(bob)
  const a = (await post('claim', token, {minutes:10})).data.lease
  assert.equal(a.login, 'alice')
  assert.equal((await post('claim', other, {minutes:10})).status, 409)
  assert.equal((await post('release', other, {leaseId:a.id})).status, 409)
  const current = async () => (await request(project)).data.tasks.find(t => t.number === 2).lease
  advance(599_999)
  assert.deepEqual(await current(), a)
  advance(1)
  assert.equal(await current(), null)
  const b = (await post('claim', token, {minutes:45})).data.lease
  assert.equal((await post('release', token, {leaseId:a.id})).status, 409)
  assert.equal((await post('release', token, {leaseId:b.id})).status, 200)
  assert.equal((await post('claim', token, {minutes:10})).status, 409)
  advance(12 * 3600_000)
  assert.equal((await post('claim', token, {minutes:60})).status, 200)
})

test('a handoff requires an open PR in the project by the authenticated lease holder', async t => {
  const {gh, login, request, post} = fixture(t)
  const token = await login()
  const {id:leaseId} = (await post('claim', token, {minutes:20})).data.lease
  const handoff = () => post('handoff', token, {leaseId, pr:17})
  const pull = {number:17, user:alice, state:'open', base:{repo:{full_name:board.repository}}}
  for (const invalid of [{state:'closed'},{user:bob},{base:{repo:{full_name:'another/test'}}}]) {
    gh.set(root + '/pulls/17', {...pull, ...invalid})
    assert.equal((await handoff()).status, 403)
  }
  gh.set(root + '/pulls/17', pull)
  assert.equal((await handoff()).status, 200)
  assert.equal((await handoff()).status, 409)
  const {data} = await request(project)
  assert.equal(data.tasks.find(t => t.number === 2).lease, null)
  assert.equal(data.events[0].pr, 17)
  assert.deepEqual(data.credits, [{login:'alice', claims:1, handoffs:1, messages:0}])
  assert.deepEqual((await request(second)).data.events, [])
})

test('messages are attributed, task-scoped, paginated and rate limited per account', async t => {
  const {post, login, request, advance} = fixture(t)
  const token = await login()
  const other = await login(bob)
  const message = {kind:'question', body:'   Is this tested on a phone?  ', login:'forged'}
  const {id} = (await post('messages', token, message)).data.message
  const reply = {kind:'answer', body:'Yes. See the PR.', replyTo:id}
  assert.equal((await request(project + '/tasks/3/messages', {token, body:reply})).status, 409)
  assert.equal((await post('messages', other, reply)).status, 200)
  const {data} = await request(task + 'messages')
  assert.equal(data.messages.length, 2)
  assert.equal(data.messages[0].replyTo, id)
  assert.equal(data.messages[0].login, 'bob')
  assert.equal(data.messages[1].login, 'alice')
  assert.equal(data.messages[1].body, message.body.trim())
  assert.deepEqual((await request(second)).data.messages, [])
  for (let i = 0; i < 5; i++) assert.equal((await post('messages', token, message)).status, 200)
  assert.equal((await post('messages', token, message)).status, 409)
  for (let i = 0; i < 96; i++) {
    if (i % 6 === 0) advance(60_000)
    assert.equal((await post('messages', token, message)).status, 200)
  }
  const state = (await request(project)).data
  assert.equal(state.messages.length, 50)
  assert.equal(state.events.length, 100)
  const cursor = state.messages.at(-1).id
  const page = (await request(task + 'messages?before=' + cursor)).data.messages
  assert.equal(page.length, 50)
  assert.ok(page.every(m => m.id < cursor))
  assert.equal((await request(task + 'messages?before=-1')).status, 400)
})

test('global write limits still apply when many accounts share a project', async t => {
  const {post, login, advance} = fixture(t)
  let token
  for (let i = 0; i < 100; i++) {
    if (i % 6 === 0) token = await login({...alice, id:i + 1, login:'user-' + i})
    assert.equal((await post('messages', token, {kind:'update', body:'Testing.'})).status, 200)
  }
  assert.equal((await post('messages', token, {kind:'update', body:'Over limit.'})).status, 409)
  advance(60_000)
  assert.equal((await post('messages', token, {kind:'update', body:'Testing.'})).status, 200)
})

test('write validation rejects control characters, long bodies and likely secrets', async t => {
  const {post, login, request, env} = fixture(t)
  const token = await login()
  for (const body of ['', '\t', 'name\u202e', token, 'a'.repeat(1001)]) {
    assert.equal((await post('messages', token, {kind:'update', body})).status, 400)
  }
  assert.equal((await post('messages', token, {kind:'run',body:'untrusted'})).status, 400)
  assert.equal((await post('messages', token, {kind:'update', body:'a'.repeat(9000)})).status, 413)
  assert.equal((await request(task + 'messages', {token, headers:{'Content-Type':'text/plain'}, body:{}})).status, 415)
  env.PITCHIN_OPERATOR_TOKEN = 'ghp_' + random()
  assert.equal((await post('messages', env.PITCHIN_OPERATOR_TOKEN, {kind:'update', body:'No.'})).status, 401)
})

test('local HTTP adapter supports an explicitly enabled operator without a GitHub identity', async t => {
  const DB = openDatabase()
  const token = 'pit_' + random()
  const server = localServer({DB, PITCHIN_OPERATOR_TOKEN:token})
  t.after(() => {
    server.close()
    DB.close()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const headers = {Authorization:'Bearer ' + token, 'Content-Type':'application/json'}
  const response = await fetch(origin + '/v1/me?project=pitchin', {headers})
  assert.deepEqual(await response.json(), {login:'local:operator', expiresAt:null})
  const write = body => ({method:'POST', headers, body:JSON.stringify(body)})
  const created = await fetch(origin + task + 'messages', write({kind:'update',body:'Local run.'}))
  assert.equal((await created.json()).message.login, 'local:operator')
  const noauth = await fetch(origin + task + 'handoff', write({leaseId:1,pr:42}))
  assert.equal(noauth.status, 403)
  const snapshot = await fetch(origin + project)
  assert.equal((await snapshot.json()).messages[0].body, 'Local run.')
})
