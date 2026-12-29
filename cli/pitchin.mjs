#!/usr/bin/env node
import {readFileSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import localBoard from '../project/board.json' with {type:'json'}
import {parse,execute} from './commands.mjs'
import {validateBoard} from '../lib/protocol.mjs'
import {workspace} from './workspace.mjs'
import {registryClient} from './registry.mjs'

const clean = value => String(value).replace(/[\p{Cc}\p{Cf}]/gu,c=>c==='\n'||c==='\t'?c:'?')
async function confirm(message) {
  if (!process.stdin.isTTY) throw new Error('Confirmation needs a terminal. Pass --yes only to approve the public post or reservation and any Codex run you selected.')
  const rl = createInterface({input:process.stdin,output:process.stderr})
  try { return /^y(es)?$/i.test((await rl.question(clean(message)+' [y/N] ')).trim()) }
  finally { rl.close() }
}

async function main(args) {
  const registry = args.registry ? registryClient(args) : null
  if (args.plan) {
    const board = args.project==='pitchin' ? localBoard : JSON.parse(readFileSync('project/board.json','utf8'))
    const brief = await execute(validateBoard(board),args,{})
    return args.registry ? 'Reading the local project/board.json offline. The live brief may have changed.\n'+brief : brief
  }
  if (args.command==='projects') return registry.projects()
  const board = registry ? await registry.board() : validateBoard(localBoard)
  const io = workspace(board.repository,line=>console.error(clean(line)))
  return execute(board,args,{...io,registry,confirm})
}

try {
  const result = await main(parse(process.argv.slice(2),process.env,localBoard))
  console.log(typeof result==='string' ? clean(result) : JSON.stringify(result,null,2))
} catch (error) {
  let message = error.message
  if (error.code==='ENOENT' && error.path) message = 'Cannot find file or command: ' + error.path + '.'
  else if (error.stderr || error.cmd) {
    // Never echo arbitrary API bodies, credentials or full command lines.
    const tool = error.cmd?.split(' ')[0]
    message = (['git','gh','codex'].includes(tool) ? tool : 'A required command') +
      (error.code==='ETIMEDOUT' ? ' didn’t finish in time.' : ' returned an error.') +
      (tool==='gh' ? ' Check the issue and your account (gh auth status) before trying again.' : '')
  }
  console.error('Pitchin · '+clean(message))
  process.exitCode = 1
}
