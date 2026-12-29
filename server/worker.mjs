import {MINUTES, stageFor} from '../lib/protocol.mjs'
import {approved} from './registry.mjs'
import * as store from './store.mjs'

const validId = id => Number.isSafeInteger(id) && id > 0
const topics = new Set(['update','question','blocker','answer','handoff'])
const tokenPattern = /^pit_[a-f0-9]{64}$/
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
const hash = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))))
const maxBody = 8192

class Rejected extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function requireThat(condition, status, message) {
  if (!condition) throw new Rejected(status, message)
}

async function readJSON(request) {
  requireThat(/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')), 415, 'Send JSON.')
  requireThat(Number(request.headers.get('Content-Length')) <= maxBody, 413, 'Body too large.')
  const reader = request.body?.getReader()
  requireThat(reader, 400, 'Missing body.')
  const decoder = new TextDecoder()
  let bytes = 0
  let raw = ''
  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    bytes += chunk.value.length
    if (bytes > maxBody) {
      await reader.cancel()
      throw new Rejected(413, 'Body too large.')
    }
    raw += decoder.decode(chunk.value, {stream:true})
  }
  let data
  try { data = JSON.parse(raw + decoder.decode()) } catch {}
  requireThat(data && typeof data === 'object' && !Array.isArray(data), 400, 'Expected a JSON object.')
  return data
}

async function github(endpoint) {
  try {
    const response = await fetch(endpoint, {
      headers:{Accept:'application/vnd.github+json', 'User-Agent':'Pitchin-registry'},
      signal:AbortSignal.timeout(8_000), redirect:'manual'
    })
    if (response.ok) return await response.json()
    if (response.status === 404) return null
  } catch {}
  throw new Rejected(503, 'GitHub verification unavailable. Retry later.')
}

function taskFor(entry, number) {
  const task = entry.tasks.find(task => task.number === number)
  requireThat(task, 404, 'Unknown task.')
  return task
}

const repoAPI = entry => 'https://api.github.com/repos/' + entry.project.repository

async function signIn(env, entry, origin, input, read, clock) {
  const {number, commentId, secret} = input
  taskFor(entry, number)
  requireThat(validId(commentId) && typeof secret === 'string' && /^[a-f0-9]{64}$/.test(secret),
    400, 'Invalid proof.')
  // The GitHub comment is public. Only the donor knows its random preimage.
  // A different registry or project cannot exchange the same proof.
  const proof = await hash([origin, entry.project.id, secret].join('\n'))
  const root = repoAPI(entry)
  const comment = await read(root + '/issues/comments/' + commentId)
  const now = clock()
  const age = now - Date.parse(comment?.created_at)
  const user = comment?.user
  requireThat(comment?.id === commentId &&
    comment.issue_url?.toLowerCase() === (root + '/issues/' + number).toLowerCase() &&
    user?.type === 'User' && validId(user.id) && typeof user.login === 'string' && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(user.login) &&
    age >= -30_000 && age <= 300_000 && comment.updated_at === comment.created_at &&
    comment.body === '/pitchin login ' + proof, 401, 'Expected a matching fresh, unedited GitHub comment.')
  const token = 'pit_' + hex(crypto.getRandomValues(new Uint8Array(32)))
  const session = await store.issueSession(env.DB, entry.scope, comment, await hash(token), now)
  requireThat(session, 409, 'Login proof already used or sign-in limit reached.')
  return {token, ...session}
}

async function identity(request, env, entry, clock) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
  requireThat(tokenPattern.test(token), 401, 'Use a Pitchin session token.')
  const digest = await hash(token)
  const operator = env.PITCHIN_OPERATOR_TOKEN
  if (entry.project.id === 'pitchin' && tokenPattern.test(operator) && digest === await hash(operator)) {
    return {login:'local:operator', author:0, expiresAt:null}
  }
  const actor = await store.authenticate(env.DB, entry.scope, digest, clock())
  requireThat(actor, 401, 'Missing or expired project session.')
  return actor
}

async function act(env, entry, task, actor, action, body, read, clock) {
  const {number} = task
  const context = {...actor, scope:entry.scope, number}
  const root = repoAPI(entry)
  if (action === 'claim') {
    requireThat(MINUTES.includes(body.minutes), 400, 'Unsupported duration.')
    requireThat(task.stage === 'ready' && stageFor(task, await read(root + '/issues/' + number)) === 'ready',
      409, 'Task is not ready for a reservation.')
    const lease = await store.claim(env.DB, context, body.minutes, clock())
    requireThat(lease, 409, 'Task already reserved or reservation limit reached.')
    return {lease}
  }
  if (action === 'messages') {
    const {kind, body:text, replyTo} = body
    requireThat(topics.has(kind) && typeof text === 'string' && text.trim() && text.length <= 1000 &&
      !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text) &&
      !/(?:pit_|gh[pousr]_|github_pat_)[a-z0-9_]{16,}/i.test(text) &&
      (replyTo === undefined || validId(replyTo)), 400, 'Invalid message, reply or possible credential.')
    const message = await store.post(env.DB, context, body, clock())
    requireThat(message, 409, 'Reply outside this thread or message limit reached.')
    return {message}
  }
  requireThat(validId(body.leaseId), 400, 'Provide a lease ID.')
  let pr = null
  if (action === 'handoff') {
    pr = body.pr
    requireThat(validId(pr), 400, 'Provide a pull request number.')
    requireThat(actor.author, 403, 'Sign in with GitHub to verify authorship.')
    const pull = await read(root + '/pulls/' + pr)
    requireThat(pull?.number === pr && pull.state === 'open' && pull.user?.id === actor.author &&
      pull.base?.repo?.full_name?.toLowerCase() === entry.project.repository.toLowerCase(),
      403, 'Expected your own open pull request in this repository.')
  }
  const ended = await store.finish(env.DB, context, body.leaseId, pr, clock())
  requireThat(ended, 409, 'No matching active lease or duplicate handoff.')
  return {ok:true}
}

export function createHandler({projects = approved, read = github, clock = Date.now} = {}) {
  return async function handle(request, env) {
    const {pathname, origin, searchParams} = new URL(request.url)
    const get = request.method === 'GET'
    const headers = {
      'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', Date:new Date(clock()).toUTCString()
    }
    if (get && pathname.startsWith('/v1/projects')) headers['Access-Control-Allow-Origin'] = '*'
    const send = (data, status = 200) => Response.json(data, {status, headers})
    const lookup = id => {
      const entry = projects.get(id)
      requireThat(entry, 404, 'Unknown project.')
      return entry
    }
    try {
      requireThat(get || request.method === 'POST', 405, 'Unsupported method.')
      if (get && pathname === '/v1/projects') {
        return send({projects:Array.from(projects.values(), entry => entry.project)})
      }
      if (get && pathname === '/v1/me') {
        const {login, expiresAt} = await identity(request, env, lookup(searchParams.get('project')), clock)
        return send({login, expiresAt})
      }
      if (!get && pathname === '/v1/session') {
        requireThat(!request.headers.has('Authorization'), 400, 'Never send GitHub credentials.')
        if (env.LOGIN_LIMITER) {
          const key = request.headers.get('CF-Connecting-IP') || 'local'
          const {success} = await env.LOGIN_LIMITER.limit({key})
          requireThat(success, 429, 'Too many login attempts.')
        }
        const body = await readJSON(request)
        return send(await signIn(env, lookup(body.project), origin, body, read, clock), 201)
      }
      const route = /^\/v1\/projects\/([^/]+)(?:\/tasks\/([1-9]\d*)\/(claim|release|handoff|messages))?$/.exec(pathname)
      requireThat(route, 404, 'Unknown route.')
      const [, id, number, action] = route
      const entry = lookup(id)
      if (!action && get) return send(await store.snapshot(env.DB, entry, clock()))
      requireThat(action && (!get || action === 'messages'), 405, 'Unsupported method.')
      const task = taskFor(entry, Number(number))
      if (get) {
        const before = searchParams.has('before') ? Number(searchParams.get('before')) : Number.MAX_SAFE_INTEGER
        requireThat(validId(before), 400, 'Invalid before cursor.')
        return send(await store.thread(env.DB, entry.scope, task.number, before))
      }
      const actor = await identity(request, env, entry, clock)
      const body = await readJSON(request)
      return send(await act(env, entry, task, actor, action, body, read, clock))
    } catch (error) {
      if (error instanceof Rejected) return send({error:error.message}, error.status)
      return send({error:'Registry temporarily unavailable.'}, 503)
    }
  }
}

export const handle = createHandler()
export default {fetch:handle}
