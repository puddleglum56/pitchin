// GitHub's comment timestamps are authoritative for this advisory queue.
// Estimate server time from authenticated responses rather than assuming
// the donor machine's wall clock is in sync.
export function serverClock(localTime=Date.now) {
  let offset = 0
  const now = () => localTime() + offset
  function read(response) {
    const match=/\r?\n\r?\n/.exec(response)
    if(!match) throw new Error('Cannot read the headers from GitHub’s reply.')
    const headers=response.slice(0,match.index)
    const parsed=Date.parse(/^date:\s*([^\r\n]+)/im.exec(headers)?.[1])
    if(Number.isFinite(parsed)) offset=parsed-localTime()
    const value=JSON.parse(response.slice(match.index+match[0].length))
    return value
  }
  return {now,read}
}
