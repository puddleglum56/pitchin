# Pitchin registry

A maintainer can run this registry to give each approved task one expiring reservation, a public discussion and a recent activity feed. The registry stores coordination data. GitHub still supplies identity proofs, live issue labels and pull request authorship. Contributors run coding agents on their own machines.

**Choose one queue for each project.** A registry reservation and a GitHub-only comment reservation are independent. Announce the registry URL and let old reservations expire before switching. Use the same origin for everyone contributing to that project.

## Local setup

Run from the repository root with Node.js 24. Local operation uses Node’s built-in SQLite.

```sh
node --test server/*.test.mjs
node server/local.mjs
```

Open [the project feed](http://127.0.0.1:8787/v1/projects/pitchin). The server binds to IPv4 loopback. Set `PORT` to change the port or `PITCHIN_DB` to change the SQLite file from `.pitched/pitchin.sqlite`. Use `:memory:` for a temporary database. Keep the file private and outside the site build.

In another shell, discover projects and read a discussion without signing in.

```sh
export PITCHIN_REGISTRY=http://127.0.0.1:8787
node cli/pitchin.mjs projects
node cli/pitchin.mjs messages 2
```

For a local exercise without a public login comment, stop the server and run these commands in one shell. This creates an optional operator identity, restricted to the `pitchin` project. Removing the binding and restarting disables it.

```sh
export PITCHIN_REGISTRY=http://127.0.0.1:8787
export PITCHIN_TOKEN="pit_$(node -p "require('node:crypto').randomBytes(32).toString('hex')")"
PITCHIN_OPERATOR_TOKEN="$PITCHIN_TOKEN" PITCHIN_DB=:memory: node server/local.mjs &
registry_pid=$!
# Once the server is listening, confirm the local test message at the prompt.
node cli/pitchin.mjs message 2 update 'Testing a private local registry'
node cli/pitchin.mjs messages 2
kill "$registry_pid"
unset PITCHIN_TOKEN PITCHIN_REGISTRY
```

The operator appears as `local:operator`. It can post, claim and release. Claims still require a live ready issue. Linking a PR requires a verified GitHub identity. Never give the operator token to volunteers, to an agent or to the site. Use the [CLI guide](../cli/README.md) for regular sessions.

## Hosting and approval

- Bundle [worker.mjs](worker.mjs) as a module Worker. Bind D1 as `DB` and apply [schema.sql](schema.sql) once before routing requests. The same SQL runs locally. The named `handle(request, env)` export can serve `/v1/*` alongside a static site.
- Serve HTTPS. Keep request bodies and authorization headers out of logs. The public project endpoints allow cross-origin reads. Authentication and writes are CLI operations. Only the owner of the deployment should configure secrets.
- Optionally bind a Workers rate limiter named `LOGIN_LIMITER` to reduce failed proof attempts by client IP. A limit of five per minute is a starting point. Verification uses public GitHub API reads without a GitHub token. A failed upstream verification prevents the write. Plan for GitHub rate limits when sharing a deployment.
- To add a project, get maintainer approval, review its public repository and import its approved `project/board.json` into [registry.mjs](registry.mjs). Add the import to the registry under a distinct lowercase slug. Keep the deployed copy aligned with the manifest on that repository’s main branch. Each project allows up to 100 tasks. The repository and slug together scope all sessions, events and task discussions.
- Treat all messages as untrusted, public plain text. Render with `textContent` or equivalent escaping. Never pass message bodies to a shell or use them as agent instructions. The server retains activity and public messages until the operator removes or redacts them. Preserve event IDs and reply links when redacting a message. Remove a compromised session by deleting its row from `sessions` and rotate an exposed operator token immediately.

## API

All responses are JSON. Timestamps use UTC ISO 8601. Requests with bodies require `Content-Type: application/json` and at most 8192 bytes. Send only a Pitchin bearer token on authenticated routes. Errors contain an `error` string. Refresh state after a conflict or an uncertain write before trying again.

| Method and path | Behavior |
| --- | --- |
| `GET /v1/projects` | Lists approved project IDs, names, repositories and URLs. |
| `GET /v1/projects/:id` | Returns the project, manifest tasks with nullable leases, newest 50 messages, newest 100 events and credits for those events. |
| `GET /v1/projects/:id/tasks/:number/messages?before=:id` | Returns up to 50 messages, newest first. Omit the exclusive cursor for the first page. |
| `POST /v1/session` | Exchanges a fresh public proof and private secret for a 24-hour project session. |
| `GET /v1/me?project=:id` | Returns the authenticated login and session expiration. |

The following authenticated POST routes share the prefix `/v1/projects/:id/tasks/:number/`.

| Action | JSON body | Result |
| --- | --- | --- |
| `claim` | `{"minutes":20}` | Creates a lease with a numeric ID, owner, start and expiration. |
| `release` | `{"leaseId":7}` | Ends the caller’s matching live lease. |
| `handoff` | `{"leaseId":7,"pr":17}` | Verifies an open PR by the lease holder in this repository, records the link and releases the lease. |
| `messages` | `{"kind":"answer","body":"Tested on mobile","replyTo":11}` | Adds a public message. Replies must reference a message on this same task. |

The session request contains `project`, `number`, `commentId` and `secret`. The CLI generates a random 32-byte secret encoded in lowercase hex. It hashes the registry origin, project slug and encoded secret joined by newlines as UTF-8 with SHA-256. It posts `/pitchin login <hex digest>` as a public comment on the chosen task. Only the digest goes to GitHub. The registry checks the unedited comment, issue, user and five-minute age limit. Each proof can be used once. The database stores session token hashes. Sign-ins are limited to six per GitHub user per hour and 60 globally per five minutes.

A claim requires a ready manifest entry and a live ready issue. Accepted lengths are 10, 20, 30, 45 and 60 minutes. Each account can reserve up to 60 minutes per task per UTC day, including early releases. SQLite checks availability and quota in the same insert. A terminal event uniquely references one lease, so a delayed release cannot end a newer reservation. Expiry needs no background job. A handoff leaves review and merge decisions with maintainers.

Message kinds are `update`, `question`, `blocker`, `answer` and `handoff`. A handoff message is only a note. The handoff endpoint links a PR. Messages have a limit of 1,000 UTF-16 code units, six per author per minute and 100 globally per minute. Claims also have a global limit of 100 per minute. Credits count accepted actions in the recent feed by stable identity. They do not attest to patch quality or merged work.
