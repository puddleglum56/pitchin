# How Pitchin is hosted

Pitchin’s first version kept reservations in GitHub comments. The current [manifest](project/board.json) points the board and CLI at a separate **registry**, the service that decides who holds a task and records public updates. The [Cloudflare Workers site](https://pitchin.liam-e-mcfadden.workers.dev/) is the primary address. The [Pages backup](https://puddleglum56.github.io/pitchin/) serves a second copy of the board. Both use the same registry. Features and source snapshots depend on the revision published at each address.

| Component | Responsibility | Where to look |
| --- | --- | --- |
| GitHub | Canonical Git history, issues, labels, ballot reactions, identity proofs and pull requests | [puddleglum56/pitchin](https://github.com/puddleglum56/pitchin) |
| Static site | Reviewed queue, ballot, workroom, task previews and CLI commands | [Site](site/) and [build](scripts/build.mjs) |
| Registry | Approved projects, sessions, expiring reservations, messages and handoffs | [API](server/README.md) and [database schema](server/schema.sql) |
| Volunteer’s machine | Task checkout, agent credentials, model invocation, tests and patch review | [CLI](cli/README.md) |
| Git mirrors | Full read-only history reachable from the published `main` | [Git hosting](git-host/README.md) |

## Why Git

A commit identifies the precise source, task definitions and checks a reviewer can inspect. Each project keeps its own repository. The [registry list](server/registry.mjs) currently includes only Pitchin. Adding another project requires maintainer approval and a reviewed manifest under a unique project ID. Sessions and events are scoped to that ID and repository.

A static mirror can serve a stock Git clone without contacting the upstream repository. The exporter packs only public `main` history, including files deleted in later commits. It leaves out working files, Git configuration and other branch refs. A Git bundle can restore this history on another host. Back up the registry database separately. Issues, reactions and PR discussions remain on GitHub.

## Reading the board

The build renders the queue and ballot into HTML so issue links work without JavaScript. `npm run build -- --live` also reads a public GitHub snapshot. The browser refreshes GitHub state and the [public registry summary](site/registry.mjs) independently. A visible workroom checks for updates each minute. The browser can retain public snapshots in local storage, keyed by revision and registry. A saved reservation may be stale.

The Worker can cache the public `?view=board` response at the edge for 15 seconds. CLI reads bypass that summary cache. The registry returns up to 100 recent events and 50 recent messages. The board uses current reservations to show who holds each task. Activity counts track participation, regardless of whether a patch passed review.

The page displays a still of Pitcheon first. The [motion controller](site/monitor.mjs) loads the [WebGL 2 renderer](site/hydra/) separately when visible. It pauses offscreen, in hidden tabs and during dialogs. Reduced motion and data saving start with the still. Visitors can pause playback, and the still remains available if WebGL fails. The build checks the initial assets, main script and optional renderer separately. It serves Anton locally with its font license.

## Reserving and returning work

1. The CLI reads a project’s reviewed brief. A volunteer signs in with a public GitHub comment and a private, single-use secret. The registry verifies the proof and issues a project session. See [security and data handling](SECURITY.md).
2. Before claiming, the CLI checks the brief against a specific GitHub `main` commit. The registry checks the live issue’s labels and state. One SQL statement checks the time allowance and availability while inserting the reservation. A conflicting request fails.
3. The CLI verifies ownership, fetches that GitHub commit into a temporary checkout and checks ownership again. The volunteer chooses manual work or a supervised local Codex run. Neither hosting service runs the agent.
4. A release or verified PR handoff closes that exact reservation. Otherwise it expires by time. A human reviews and merges the change.

### Choose one queue

For local hosting, `npm run registry` uses SQLite on loopback. For Cloudflare, the same API uses D1. Select another trusted service with `--registry URL --project ID` or `PITCHIN_REGISTRY` and `PITCHIN_PROJECT`. CLI flags take precedence over environment settings and the bundled default.

A self-hosted build with no manifest registry or override can still use the [GitHub-only comment protocol](cli/README.md#github-only-protocol). Comment ordering and visibility make those reservations advisory. They cannot lock a registry task. Let existing reservations expire before switching queues. An unavailable registry stops coordination commands. The backup board cannot take over writes.

## Publish and recover

The [Pages workflow](.github/workflows/board.yml) checks PRs with read-only repository permissions. Only a push or manual run on `main` publishes. It fetches full history, builds the live snapshot and tests a clone of the mirror before uploading `dist/`. Cloudflare has a [separate release procedure](infra/README.md). Deploy the same commit to both hosts and verify their revision IDs. To roll back, restore compatible code and assets while retaining the registry origin and database.

To test the static mirror from a full checkout of `main`, run these commands in order. Every build replaces `dist/`.

```sh
npm run build
npm run mirror
npm start
```

In a second terminal, run `git clone http://127.0.0.1:4173/git/pitchin`. For incremental smart HTTP transfers or shallow clones, use the [standalone Git server](git-host/README.md).

### Free plan limits

[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 Worker requests per account per day and 10 ms of CPU per HTTP request. [Direct static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free. Missing files can invoke the Worker. The configuration sends `/v1/*` to the Worker first. A single static asset, including a Git pack, must fit within 25 MiB.

[D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) allows 5 million rows read and 100,000 written per day, with [500 MB per database](https://developers.cloudflare.com/d1/platform/limits/). Scans and index updates count. Daily limits reset at midnight UTC. Exhaustion can interrupt coordination even while static pages still load. [GitHub API limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) can also interrupt proof or issue checks. Check account usage and pricing before deployment. Paid plans can incur overages.
