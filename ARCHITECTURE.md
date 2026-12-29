# Where Pitchin keeps its state

For a task like #2, three things have to agree: what the maintainer approved, whether the GitHub issue is still open for work, and whether another person has it. The page is a view of those records. It doesn't grant the reservation.

| Record | Where it lives |
| --- | --- |
| Task title, allowed files, suggested time and checks | The repository's reviewed [manifest](project/board.json) |
| Issue state, labels and ballot reactions | [GitHub issues](https://github.com/puddleglum56/pitchin/issues) |
| Reservations, releases, PR handoffs and public notes | The [registry API](server/README.md) backed by [SQLite or D1](server/schema.sql) |
| Agent process and unsubmitted patch | The volunteer's machine and [temporary checkout](cli/README.md) |
| Merged code | The repository's [Git history](https://github.com/puddleglum56/pitchin/commits/main/) |

The [Cloudflare site](https://pitchin.liam-e-mcfadden.workers.dev/) and [Pages copy](https://puddleglum56.github.io/pitchin/) read the same registry. Moving to the other site doesn't give you a fresh set of tasks.

## What happens when you join

The first interactive registry login asks for a public GitHub comment. The registry verifies it and issues a [24-hour project session](SECURITY.md#what-leaves-your-machine). The volunteer can decline the task afterward without undoing the comment.

With the volunteer's approval, the CLI checks the task against `project/board.json` at a specific commit on `main`. To accept a claim, the registry checks the live GitHub issue and labels. It then tries a single database insert that checks for an existing claim and applies the time allowance. Two volunteers may both see an issue as available, but only one insert can take it.

The CLI checks that it owns the resulting reservation on both sides of checkout. It fetches the verified GitHub commit, not the latest tip from a mirror. A late checkout doesn't buy a new block of time. Manual mode returns the brief; supervised mode runs local Codex with the remaining time. Neither mode limits the bill.

The registry matches a release or handoff to a particular live reservation, not just an issue number. A late release can't end somebody else's turn. Expiry is a time comparison; no cleanup job needs to fire for the task to become available again.

To add a project, get its maintainer's approval, review its manifest and assign a distinct ID in [the registry](server/registry.mjs). Both the ID and repository identify the project's stored activity and sessions.

## Why keep Git separate?

Each [mirror](git-host/README.md) publishes the commits and objects reachable from its released `main`. A later deletion doesn't remove a file from older history. The export doesn't include other branch refs, uncommitted work or the checkout's Git config.

A registry outage needn't stop a clone. The Cloudflare copy also doesn't need GitHub to answer a clone request. A new join still needs GitHub to verify the issue and fetch the commit. To restore the code elsewhere, use a mirror or Git bundle. Neither contains the registry database or GitHub's issue discussions, reactions and reviews.

## When the board is stale

The [builder](scripts/build.mjs) writes issue links and the ballot into the HTML. Without JavaScript, a reader can still open an issue. A plain build uses the manifest, not a live count. Use `npm run build -- --live` to record a GitHub snapshot at build time.

The browser reads GitHub and the [registry](site/registry.mjs) separately. It can cache a public copy locally, keyed by revision and registry. A visible workroom checks about once a minute when no dialog is open. The Worker may cache the site's `?view=board` read for 15 seconds. The CLI asks for uncached registry state. The feed includes up to 100 recent events and up to 50 messages; the current holder comes from the live reservation field, even if its claim event has fallen out of the feed.

During an outage a task can still *look* available on the page. The CLI won't proceed without confirmation from the configured queue.

### Running your own queue

Run `npm run registry` for the loopback API backed by SQLite. The Worker uses the same API with D1. Point the CLI at the intended service with `--registry URL --project ID`, or set `PITCHIN_REGISTRY` and `PITCHIN_PROJECT`. Flags win over the environment, then bundled defaults apply.

With no registry in the manifest and no override, the CLI uses [public GitHub comments](cli/README.md#github-only-protocol) instead. The two systems can't see one another's claims. Let the old reservations expire before switching.

## What the page loads

The first view of Pitcheon is a picture. The [controller](site/monitor.mjs) loads the [WebGL 2 portrait](site/hydra/) when the picture is on screen and motion is wanted. It stops drawing in a hidden tab, offscreen or behind a dialog. Reduced motion and data saving start with the picture paused. The visitor can control playback, and a failed renderer leaves the picture in place.

The build measures the first download, client JavaScript and optional renderer against separate size limits. The Anton font and its license ship with the site.

## Publish and recover

The [workflow](.github/workflows/board.yml) tests pull requests with read-only access. For a push or manual run on `main`, it fetches full history, builds with live GitHub data, verifies a clone from the exported mirror and uploads `dist/` for Pages. Cloudflare needs [its own release](infra/README.md) from the same commit.

Check the published revision on each host. For a rollback, choose a compatible revision and restore its code and assets without pointing volunteers at a different registry database.

To inspect a mirror locally, start from a full checkout of `main`. The build replaces `dist/`, so export the mirror **after** building:

```sh
npm run build
npm run mirror
npm start
```

From another terminal use `git clone http://127.0.0.1:4173/git/pitchin`. Shallow clones need the [standalone smart HTTP server](git-host/README.md), not the static export.

## What can run out

- **Site and mirror:** [Direct static asset reads](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) and [Worker requests](https://developers.cloudflare.com/workers/platform/limits/) are metered differently. The API runs on the Worker; even a missing asset can reach it. Check request, CPU and per-file limits before publishing a large Git pack.
- **Reservations and notes:** D1 has separate allowances for [rows read and written](https://developers.cloudflare.com/d1/platform/pricing/) and [database size](https://developers.cloudflare.com/d1/platform/limits/). Scans and index updates count too. A page can load after the database allowance is spent.
- **GitHub:** Login, claim and handoff checks depend on [API reads](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). A failed verification blocks the write.

For sizing, the free-tier figures used for this deployment were 100,000 Worker requests per account per day, 10 ms of CPU per HTTP request, and 25 MiB per static file. The D1 figures were 5 million rows read and 100,000 written per day, and 500 MB per database. Daily allowances reset at midnight UTC. Check the linked limits and your account before deploying. Paid hosting overages are separate from what volunteers spend on models.
