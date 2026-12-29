import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {mkdirSync, readFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {handle} from './worker.mjs'

// Only the prepared statement and atomic batch operations used by store.mjs.
export function openDatabase(filename = ':memory:') {
  if (filename !== ':memory:') mkdirSync(dirname(filename), {recursive:true, mode:0o700})
  const sqlite = new DatabaseSync(filename)
  sqlite.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;')
  sqlite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  return {
    close:() => sqlite.close(),
    prepare(sql) {
      const statement = sqlite.prepare(sql)
      return {bind:(...args) => ({all:() => ({results:statement.all(...args)})})}
    },
    batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const results = statements.map(statement => statement.all())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    }
  }
}

export function localServer(env) {
  return createServer({requestTimeout:15_000}, async (incoming, outgoing) => {
    const {method, headers, url} = incoming
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(headers.host) || !url.startsWith('/')) {
      outgoing.writeHead(400).end()
      return
    }
    try {
      const request = new Request('http://' + headers.host + url, {
        method, headers, body:method === 'POST' ? incoming : undefined, duplex:'half'
      })
      const response = await handle(request, env)
      outgoing.writeHead(response.status, Object.fromEntries(response.headers))
      outgoing.end(new Uint8Array(await response.arrayBuffer()))
    } catch {
      outgoing.writeHead(400).end()
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {PORT = '8787', PITCHIN_DB = '.pitched/pitchin.sqlite', PITCHIN_OPERATOR_TOKEN} = process.env
  const DB = openDatabase(PITCHIN_DB)
  const server = localServer({DB, PITCHIN_OPERATOR_TOKEN})
  server.on('close', () => DB.close())
  server.listen(Number(PORT), '127.0.0.1', () => {
    console.log('Pitchin registry at http://127.0.0.1:' + server.address().port + '/v1/projects')
  })
}
