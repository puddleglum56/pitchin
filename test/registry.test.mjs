import {test} from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../project/board.json' with {type:'json'}
import {currentTasks} from '../lib/github.mjs'
import {availabilityNotice,readRegistry,registrySnapshot,withRegistry} from '../site/registry.mjs'
import {commandFor,messagesHTML,queueHTML,roomHTML} from '../site/views.mjs'

const board = {...manifest, registry:'https://pitchin.example'}
const now = Date.parse('2026-01-01T12:00:00Z')
const actor = {id:1, login:'donor', createdAt:new Date(now).toISOString()}
const lease = {...actor, minutes:10, expiresAt:new Date(now+600_000).toISOString()}
const event = {...actor, number:2, kind:'claim', minutes:10}
const question = {...actor, id:2, number:2, kind:'question', body:'Tested on mobile?', replyTo:null}
const reply = {...actor, id:4, number:2, kind:'answer', body:'Yes.', replyTo:2}
const update = {...actor, id:3, number:3, kind:'update', body:'All tests pass.', replyTo:null}
function sample() {
  return {
    project:{id:'pitchin', repository:board.repository},
    tasks:board.tasks.map(({number})=>({number,lease:number===2?lease:null,title:'untrusted',stage:'shipped'})),
    messages:[reply,update,question],
    events:[event]
  }
}
const github = {tasks:[{number:2,stage:'ready',comments:3},{number:4,stage:'ballot',votes:7}]}
const merged = (feed, time=now, data=github) => withRegistry(currentTasks(board,data,time), feed, time)
const task2 = result => result.find(t=>t.number===2)

test('only registry leases can reserve ready work, and GitHub still controls stages and votes', () => {
  const feed = registrySnapshot(board, sample())
  const tasks = merged(feed)
  assert.equal(task2(tasks).active.login, 'donor')
  assert.equal(task2(tasks).comments, 3)
  assert.equal(task2(tasks).stage, 'claimed')
  assert.equal(tasks.find(t=>t.number===4).votes, 7)
  assert.doesNotMatch(JSON.stringify(feed), /untrusted|shipped/)
  assert.match(queueHTML(tasks), /@donor/)
  const closed = task2(merged(feed, now, {tasks:[{number:2,stage:'review'}]}))
  assert.equal(closed.stage,'review')
  assert.equal(closed.active,null)
  assert.equal(task2(merged(feed,now+600_000)).stage,'ready')
  assert.equal(task2(merged(feed,now-1)).stage,'ready')
})

test('the public history alone never authorizes a reservation or a GitHub comment link', () => {
  const data = sample()
  data.tasks.find(t=>t.number===2).lease=null
  data.events.push({...event,id:5,kind:'handoff',pr:17})
  const tasks = merged(registrySnapshot(board,data))
  const {history} = roomHTML(tasks,now)
  assert.equal(task2(tasks).active,null)
  assert.match(history,/reserved/)
  assert.match(history,/\/pull\/17"/)
  assert.doesNotMatch(history,/issuecomment/)
})

test('wrong project, incomplete task sets, malformed leases and oversized feeds fail closed', () => {
  const data = sample()
  for(const invalid of [
    {...data,project:{...data.project,id:'another'}},
    {...data,project:{...data.project,repository:'other/repo'}},
    {...data,tasks:data.tasks.slice(1)},
    {...data,tasks:[...data.tasks,data.tasks[0]]},
    {...data,messages:Array(51).fill(question)},
    {...data,events:Array(101).fill(event)}
  ]) assert.throws(()=>registrySnapshot(board,invalid))
  for(const patch of [{login:'<script>'},{minutes:20},{id:0},{createdAt:'bad'},{expiresAt:null}]) {
    const invalid = sample()
    invalid.tasks.find(t=>t.number===2).lease={...lease,...patch}
    assert.throws(()=>registrySnapshot(board,invalid))
  }
})

test('message bodies render as text, replies stay with their request and filters keep thread order', () => {
  const data = sample()
  data.messages.push(
    {...reply,id:5,number:3,body:'cross-task'},
    {...reply,id:6,login:'<svg>',body:'unsafe actor'},
    {...question,id:7,number:987,body:'unknown task'},
    {...question,id:8,body:'<img src=x onerror="attack()"> & more'}
  )
  const {messages} = registrySnapshot(board,data)
  const html = messagesHTML(messages,'all',now)
  assert.ok(html.includes('&lt;img src=x onerror=&quot;attack()&quot;&gt; &amp; more'))
  assert.doesNotMatch(html,/<img|<svg|cross-task|unknown task|unsafe actor/)
  assert.match(html,/Tested on mobile\?[\s\S]+Reply to message 2[\s\S]+Yes\.[\s\S]+All tests pass\./)
  assert.doesNotMatch(messagesHTML(messages,'2'),/All tests pass/)
  assert.match(messagesHTML(messages,'4'),/No recent agent messages/)
})

test('an offline registry warns, preserves a checked copy and never invents a reservation', async t => {
  let online=true
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(url,board.registry+'/v1/projects/pitchin?view=board')
    assert.equal(options.credentials,'omit')
    if (!online) throw new Error('Offline')
    return Response.json(sample())
  })
  const saved=JSON.stringify(await readRegistry(board))
  online=false
  await assert.rejects(readRegistry(board),/Offline/)
  assert.match(availabilityNotice(false,true,true),/Registry unavailable.*saved reservations/)
  assert.match(availabilityNotice(true,false,false),/GitHub unavailable/)
  assert.equal(availabilityNotice(false,false,false),'')
  const restored=registrySnapshot(board,JSON.parse(saved))
  assert.equal(task2(merged(restored)).stage,'claimed')
  assert.equal(task2(merged(restored,now+600_000)).active,null)
  assert.equal(task2(merged(undefined)).active,null)
  assert.match(roomHTML(merged(undefined),now,true).reservations,/Check availability/)
})

test('the command uses the pinned registry by default and an explicit safe local override', () => {
  const task = task2(board.tasks)
  const command = origin => commandFor(task,'manual',20,'1'.repeat(40),origin).command
  assert.doesNotMatch(command(manifest.registry),/--registry/)
  assert.match(command('http://127.0.0.1:8787'),/--registry http:\/\/127\.0\.0\.1:8787$/)
  for (const origin of ['http://example.org','https://evil;echo','https://example.org/path','https://a@b']) {
    assert.throws(()=>command(origin))
  }
})
