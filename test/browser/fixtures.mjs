import {test as base,expect} from '@playwright/test'
import board from '../../project/board.json' with {type:'json'}

export {expect,board}
export const registryURL = board.registry+'/v1/projects/pitchin?view=board'
export const repoURL = 'https://api.github.com/repos/'+board.repository
export const gh = 'https://github.com/'+board.repository
export const ago = ms=>new Date(Date.now()-ms).toISOString()

function fixture() {
  const issues = board.tasks.map(task=>({
    number:task.number,title:'<i>untrusted title</i>',state:task.stage==='shipped'?'closed':'open',
    closed_at:task.stage==='shipped'?ago(12_000):null,labels:[{name:'pitchin:'+task.stage}],
    comments:task.number===2?2:0,reactions:{'+1':0},created_at:ago(20_000)
  }))
  return {
    requests:[],local:[],issues,reactions:{},
    registry:{
      project:{id:'pitchin',repository:board.repository,name:board.name,url:board.url},
      tasks:board.tasks.map(task=>({...task,lease:null})),events:[],messages:[]
    },
    github:true
  }
}

// Only the local preview can reach the network. Public production URLs are
// served from the test's own fixture, including in popups and no-JS contexts.
export const test = base.extend({
  network:[async ({context,baseURL,page},use)=>{
    const network=fixture(), problems=[]
    const localOrigin=new URL(baseURL).origin
    page.on('pageerror',error=>problems.push(error.message))
    await context.route('**/*',async route=>{
      const req=route.request(), url=new URL(req.url())
      if(url.origin===localOrigin) {
        network.local.push(url.href)
        return route.continue()
      }
      network.requests.push(url.href)
      const headers=await req.allHeaders()
      if(req.method()!=='GET'||headers.authorization||headers.cookie||headers.referer) {
        problems.push('Expected an anonymous GET for '+url.href)
        return route.abort()
      }
      const reply=json=>route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}})
      if(url.href===registryURL) {
        const feed=await network.registry
        return feed ? reply(feed) : route.abort()
      }
      if(url.href===repoURL || url.href.startsWith(repoURL+'/')) {
        const path=url.href.slice(repoURL.length).split('?')[0]
        if(!network.github) return route.abort()
        if(!path) return reply({full_name:board.repository,stargazers_count:14})
        if(path==='/issues') return reply(network.issues)
        const reaction=/^\/issues\/(\d+)\/reactions$/.exec(path)
        if(reaction) return reply(network.reactions[reaction[1]]??[])
      }
      problems.push('Unexpected outbound request: '+url.href)
      return route.abort()
    })
    await use(network)
    expect(problems).toEqual([])
  },{auto:true}]
})
