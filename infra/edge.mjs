import {handle} from '../server/worker.mjs'

// Bounded, best-effort protection before the unauthenticated GitHub lookup.
// Isolates restart and do not share counters. Accepted writes also have
// transactional limits in D1. No IP address is persisted in the database.
export function loginLimiter(clock = Date.now) {
  let minute
  const attempts = new Map()
  return {
    limit({key}) {
      const window = Math.floor(clock() / 60_000)
      if (minute !== window) {
        minute = window
        attempts.clear()
      }
      if (!attempts.has(key) && attempts.size >= 1024) return {success:false}
      const count = (attempts.get(key) || 0) + 1
      attempts.set(key, count)
      return {success:count <= 5}
    }
  }
}

const limiter = loginLimiter()

export function edge(api = handle) {
  return async function fetch(request, env, context) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/v1/')) return new Response('Not found', {status:404})
    const bindings = {DB:env.DB, LOGIN_LIMITER:limiter}
    // Only the site's explicit public summary opts in. The CLI sees live
    // state even if a cached summary of the same project exists.
    const cache = globalThis.caches?.default
    if (!cache || request.method !== 'GET' || !/^\/v1\/projects\/[a-z0-9-]{1,48}$/.test(url.pathname) ||
        url.search !== '?view=board' || request.headers.has('Authorization') || request.headers.has('Cookie')) {
      return api(request, bindings)
    }
    const key = new Request(url.href)
    const hit = await cache.match(key).catch(() => undefined)
    if (hit) return hit
    const response = await api(request, bindings)
    if (response.ok) {
      response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=15')
      context.waitUntil(cache.put(key, response.clone()).catch(() => {}))
    }
    return response
  }
}

export default {fetch:edge()}
