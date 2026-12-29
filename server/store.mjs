const minute = 60_000
const hour = 60 * minute
const day = 24 * hour
const iso = time => new Date(time).toISOString()
const query = (db, sql, ...args) => db.prepare(sql).bind(...args)

async function first(statement) {
  return (await statement.all()).results[0]
}

export async function issueSession(db, scope, comment, digest, now) {
  const {id:author, login} = comment.user
  const [, inserted] = await db.batch([
    query(db, 'DELETE FROM sessions WHERE expires <= ?', now),
    query(db, `INSERT INTO sessions(digest,scope,comment,author,login,issued,expires)
      SELECT ?,?,?,?,?,?,?
      WHERE (SELECT count(*) FROM sessions WHERE issued > ?) < 60
        AND (SELECT count(*) FROM sessions WHERE author = ? AND issued > ?) < 6
      ON CONFLICT DO NOTHING RETURNING expires`,
      digest, scope, comment.id, author, login, now, now + day, now - 5 * minute, author, now - hour)
  ])
  if (inserted.results.length) return {login, expiresAt:iso(now + day)}
}

export async function authenticate(db, scope, digest, now) {
  const row = await first(query(db,
    'SELECT author, login, expires FROM sessions WHERE digest = ? AND scope = ? AND expires > ?',
    digest, scope, now))
  if (row) return {author:row.author, login:row.login, expiresAt:iso(row.expires)}
}

// The same predicate guards acquisition, release and the public snapshot.
// Filtering by the maximum lease length bounds the search to recent claims.
const active = `c.kind = 'claim' AND c.created > ? AND c.created + c.minutes * 60000 > ?
  AND NOT EXISTS (SELECT 1 FROM events end WHERE end.lease = c.id)`

function lease({id, login, created, minutes}) {
  return {id, login, createdAt:iso(created), expiresAt:iso(created + minutes * minute), minutes}
}

export async function claim(db, {scope, number, author, login}, minutes, now) {
  // SQLite serializes writers. Availability, quota and the new lease are
  // evaluated as one statement, even across different Worker isolates.
  const row = await first(query(db, `INSERT INTO events(scope,number,author,login,created,kind,minutes)
    SELECT ?,?,?,?,?,'claim',?
    WHERE NOT EXISTS (SELECT 1 FROM events c WHERE c.scope = ? AND c.number = ? AND ${active})
      AND (SELECT coalesce(sum(minutes),0) FROM events
        WHERE scope = ? AND number = ? AND kind = 'claim' AND author = ? AND created >= ?) + ? <= 60
      AND (SELECT count(*) FROM events WHERE kind = 'claim' AND created > ?) < 100
    RETURNING id,login,created,minutes`,
    scope, number, author, login, now, minutes, scope, number, now - hour, now,
    scope, number, author, now - now % day, minutes, now - minute))
  if (row) return lease(row)
}

export function finish(db, {scope, number, author, login}, leaseId, pr, now) {
  return first(query(db, `INSERT INTO events(scope,number,author,login,created,kind,lease,pr)
    SELECT c.scope,c.number,c.author,?,?,?,?,? FROM events c
    WHERE c.id = ? AND c.scope = ? AND c.number = ? AND c.author = ? AND ${active}
    ON CONFLICT DO NOTHING RETURNING id`,
    login, now, pr ? 'handoff' : 'release', leaseId, pr, leaseId, scope, number, author, now - hour, now))
}

function note({id, number, login, created, topic, body, reply}) {
  return {id, number, login, createdAt:iso(created), kind:topic, body, replyTo:reply}
}

export async function post(db, {scope, number, author, login}, {kind, body, replyTo = null}, now) {
  const row = await first(query(db, `INSERT INTO events(scope,number,author,login,created,kind,topic,body,reply)
    SELECT ?,?,?,?,?,'message',?,?,?
    WHERE (? IS NULL OR EXISTS (
      SELECT 1 FROM events WHERE id = ? AND scope = ? AND number = ? AND kind = 'message'))
      AND (SELECT count(*) FROM events WHERE kind = 'message' AND author = ? AND created > ?) < 6
      AND (SELECT count(*) FROM events WHERE kind = 'message' AND created > ?) < 100
    RETURNING id,number,login,created,topic,body,reply`,
    scope, number, author, login, now, kind, body.trim(), replyTo,
    replyTo, replyTo, scope, number, author, now - minute, now - minute))
  if (row) return note(row)
}

const notes = `SELECT id,number,login,created,topic,body,reply FROM events
  WHERE scope = ? AND kind = 'message'`

export async function thread(db, scope, number, before) {
  const rows = await query(db, `${notes} AND number = ? AND id < ? ORDER BY id DESC LIMIT 50`,
    scope, number, before).all()
  return {messages:rows.results.map(note)}
}

export async function snapshot(db, {scope, project, tasks}, now) {
  const [leases, messages, events] = await db.batch([
    query(db, `SELECT c.id,c.number,c.login,c.created,c.minutes FROM events c
      WHERE c.scope = ? AND ${active} LIMIT 100`, scope, now - hour, now),
    query(db, `${notes} ORDER BY id DESC LIMIT 50`, scope),
    query(db, `SELECT id,number,author,login,created,kind,minutes,pr FROM events
      WHERE scope = ? ORDER BY id DESC LIMIT 100`, scope)
  ])
  const activeTasks = new Map(leases.results.map(row => [row.number, lease(row)]))
  const visible = new Set(tasks.map(t => t.number))
  const credits = new Map()
  const activity = events.results.filter(row => visible.has(row.number)).map(row => {
    const {id, number, login, author, created, kind, minutes, pr} = row
    if (!credits.has(author)) credits.set(author, {login, claims:0, handoffs:0, messages:0})
    if (kind !== 'release') credits.get(author)[kind + 's']++
    return {id, number, login, createdAt:iso(created), kind, minutes, pr, messageId:kind === 'message' ? id : null}
  })
  return {
    project,
    tasks:tasks.map(task => ({...task, lease:activeTasks.get(task.number) ?? null})),
    messages:messages.results.filter(row => visible.has(row.number)).map(note),
    events:activity,
    credits:[...credits.values()]
  }
}
