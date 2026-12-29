import {test} from 'node:test'
import assert from 'node:assert/strict'
import board from '../project/board.json' with {type:'json'}
import {eventFromComment,replay,tally,stageFor,validateBoard} from '../lib/protocol.mjs'
import {requestURL,currentTasks,snapshot,listPages} from '../lib/github.mjs'

const now = Date.parse('2026-01-01T12:00:00Z')
const user = id=>({id,login:'user'+id,type:'User'})
function comment(body, id=1, author=1, after=0) {
  const date=new Date(now+after*60_000).toISOString()
  return {id,body,created_at:date,updated_at:date,user:user(author)}
}
const event = (...args)=>eventFromComment(comment(...args))

test('manifest is scoped, bounded and unambiguous',()=>{
  validateBoard(board)
  const ready=board.tasks.find(t=>t.stage==='ready')
  for (const paths of [['.git/'],['../../secrets'],['/etc/'],[],['site/../other/']]) {
    assert.throws(()=>validateBoard({...board,tasks:[{...ready,paths}]}))
  }
  assert.throws(()=>validateBoard({...board,tasks:[ready,ready]}))
})

test('only exact unedited commands from people count',()=>{
  const valid=comment('/pitchin claim 20')
  assert.equal(eventFromComment(valid).minutes,20)
  for(const body of ['/pitchin claim 0','/pitchin claim 330','/pitchin claim 1.5','/pitchin claim 20\nextra','> /pitchin claim 20','go /pitchin release','/pitchin handoff #-1','/pitchin handoff #1; echo nope','']) {
    assert.equal(event(body),undefined)
  }
  for(const bad of [{updated_at:'2026-01-01T12:00:01Z'},{user:{...user(1),type:'Bot'}},{user:{...user(1),login:'<button>'}},{id:null}]) {
    assert.equal(eventFromComment({...valid,...bad}),undefined)
  }
})

test('simultaneous claims use server time and ID, expired attempts do not queue',()=>{
  const first=event('/pitchin claim 20',4,3)
  const second=event('/pitchin claim 60',6,4)
  const rejected=event('/pitchin release',10,4,1)
  for (const queue of [[first,second,rejected],[rejected,second,first]]) {
    assert.equal(replay(queue,now+60_000).active.user,3)
    assert.equal(replay(queue,now+20*60_000).active,null)
    assert.equal(replay(queue,now+20*60_000).history.length,1)
  }
})

test('only holder releases or hands off, then a different person can claim',()=>{
  const events=[event('/pitchin claim 10'),event('/pitchin handoff #5',2,2,1),
    event('/pitchin handoff #7',3,1,2),event('/pitchin claim 30',4,2,3)]
  const result=replay(events,now+3*60_000)
  assert.equal(result.active.user,2)
  assert.equal(result.history[1].pr,7)
})

test('reservations cannot be rolled forever by one account',()=>{
  const events=[event('/pitchin claim 60'),event('/pitchin release',2,1,1),event('/pitchin claim 10',3,1,3)]
  assert.equal(replay(events,now+4*60_000).active,null)
  assert.equal(replay([...events,event('/pitchin claim 10',4,1,1440)],now+1440*60_000).active.id,4)
})

test('latest active thumbs-up wins per numeric GitHub user ID',()=>{
  const vote=(id,actor)=>({...comment('',id,actor),content:'+1'})
  const candidates=[{number:4,reactions:[vote(1,2),vote(3,8),{...vote(4,2),content:'heart'}]},
    {number:5,reactions:[{...vote(5,8),user:{...user(8),login:'renamed'}},{...vote(6,9),user:{...user(9),type:'Bot'}}]}]
  assert.deepEqual(tally(candidates),{4:1,5:1})
  assert.deepEqual(tally(candidates.reverse()),{4:1,5:1})
  candidates[0].reactions=[]
  assert.deepEqual(tally(candidates),{4:2,5:0})
})

test('a label alone never promotes a proposal, or a closed, locked or missing issue',()=>{
  const issue = {number:5,labels:[{name:'pitchin:ready'}],state:'open'}
  assert.equal(stageFor({number:5,stage:'ballot'},issue),'paused')
  const task={number:5,stage:'ready'}
  for (const patch of [{locked:true},{state:'closed'},{labels:[]},{pull_request:{}},{number:9}]) {
    assert.notEqual(stageFor(task,{...issue,...patch}),'ready')
  }
  assert.equal(stageFor(task,{...issue,labels:[{name:'pitchin:shipped'}],state:'closed'}),'shipped')
})

test('GitHub-only mode drops arbitrary comments and prose and computes the workroom',async()=>{
  const standalone={...board,registry:undefined}
  const issues=board.tasks.map(t=>({number:t.number,labels:[{name:'pitchin:'+t.stage}],state:t.stage==='shipped'?'closed':'open',comments:1,body:'private-text',title:'<b>unsafe</b>'}))
  const data=await snapshot(standalone,async route=>{
    if(!route) return {full_name:board.repository,stargazers_count:4}
    if(route.startsWith('issues?'))return issues
    return [comment('private-text'),comment('/pitchin claim 10',3)]
  })
  assert.doesNotMatch(JSON.stringify(data),/private-text|unsafe/)
  assert.equal(currentTasks(standalone,data,now).find(t=>t.number===2).stage,'claimed')
  assert.equal(currentTasks(standalone,data,now+600_000).find(t=>t.number===2).stage,'ready')
})

test('lists paginate without silently accepting partial results',async()=>{
  const pages=await listPages(async path=>path.endsWith('=1')?Array(100).fill({}):[{}],'events?content=%2B1')
  assert.equal(pages.length,101)
  await assert.rejects(listPages(async()=>Array(100).fill({}),'events',1))
})

test('prefilled report is a GitHub draft, cannot add URL parameters',()=>{
  const url=new URL(requestURL(board,'bug','Hi &labels=ready','&a=b','#foo?x="A"'))
  assert.equal(url.origin,'https://github.com')
  assert.equal(url.pathname,'/puddleglum56/pitchin/issues/new')
  assert.deepEqual([...url.searchParams.keys()],['title','body'])
  assert.match(url.searchParams.get('body'),/a=b/)
})

test('hosted mode preserves GitHub votes and labels but ignores legacy reservations', async () => {
  const hosted = {...board, registry:'https://example.test'}
  const issues = board.tasks.map(t=>({
    number:t.number, state:t.stage==='shipped'?'closed':'open', comments:3,
    labels:[{name:'pitchin:' + (t.number===3 ? 'review' : t.stage)}],
    reactions:{'+1':t.number===4 ? 1 : 0}
  }))
  const data = await snapshot(hosted, async path => {
    if (!path) return {full_name:board.repository}
    if (path.startsWith('issues?')) return issues
    assert.match(path, /^issues\/4\/reactions\?/)
    return [{...comment(''), content:'+1'}]
  })
  data.tasks.find(t=>t.number===2).events = [event('/pitchin claim 10')]
  const result = currentTasks(hosted, data, now)
  assert.equal(result.find(t=>t.number===1).stage, 'shipped')
  assert.equal(result.find(t=>t.number===2).stage, 'ready')
  assert.equal(result.find(t=>t.number===3).stage, 'review')
  assert.equal(result.find(t=>t.number===4).votes, 1)
})
