# How Pitchin is hosted

Two people can see the same task marked **Ready** and hit Enter at the same time. Only one should start an agent. That’s why Pitchin moved reservations out of GitHub comments and into a registry with a database.

The [Cloudflare board](https://pitchin.liam-e-mcfadden.workers.dev/) and [GitHub Pages backup](https://puddleglum56.github.io/pitchin/) use the same registry. Opening the other site won’t get you a second reservation.

## Where to look

| Question | Source |
| --- | --- |
| Which files can I edit? | The reviewed brief in [`project/board.json`](project/board.json) |
| Is the issue open for work? Who voted? | [GitHub issues, labels and reactions](https://github.com/puddleglum56/pitchin/issues) |
| Who has the task? Did anyone leave a message? | [Registry API](server/README.md) and [database](server/schema.sql) |
| Where does the agent run? | On the volunteer’s machine, in a [temporary checkout](cli/README.md) |
| What shipped? | [Git history](https://github.com/puddleglum56/pitchin/commits/main/) and the revision published on each [mirror](git-host/README.md) |

## What happens when you join

1. The CLI reads the approved brief. On first login, the registry checks a public GitHub comment against a private, single-use secret and issues a [24-hour session](SECURITY.md#what-leaves-your-machine).
2. The CLI compares the brief with the copy at a specific commit on GitHub’s `main`. The registry checks the live issue and labels. One SQL statement checks availability and the volunteer’s remaining minutes as it inserts the reservation. The second volunteer’s request fails.
3. The CLI checks ownership, fetches that GitHub commit into a new checkout and checks again. If the reservation expired during checkout, the CLI won’t start Codex.
4. A release or verified PR handoff names the exact reservation it ends. A delayed release can’t cancel the next person’s turn. If nobody releases it, time runs out. A maintainer still has to review the patch.

The [project list](server/registry.mjs) contains Pitchin itself. Adding another repository requires its maintainer’s approval, a reviewed manifest and a unique project ID. The registry uses both ID and repository to separate sessions and activity.

## Why keep Git separate?

You can clone a release with stock Git while the registry is down. The Cloudflare mirror can also serve clones while GitHub is down. A fresh CLI join still needs GitHub for issue checks and checkout.

Each mirror contains the full history reachable from the published `main`, including files deleted in later commits. The exporter leaves out uncommitted files, Git configuration and other branch refs. A [Git bundle](git-host/README.md) can restore the code on another host. Back up the registry database separately. Issue discussions, votes and PR reviews stay on GitHub.

## When the board is stale

The [build](scripts/build.mjs) writes the queue and ballot into HTML so issue links work without JavaScript. Run `npm run build -- --live` to include a GitHub snapshot. The browser refreshes GitHub and the [registry](site/registry.mjs) independently and can save public snapshots in local storage by revision and registry.

A visible workroom checks for updates each minute. The Worker can cache the public `?view=board` response for 15 seconds. The CLI skips that cache. The registry returns up to 100 recent events and 50 messages. Reservations can outlast those lists, so the board reads the current holder directly.

If the registry fails, the site can still display saved information. **Wait for the registry before claiming work.** The Pages backup has no separate database.

### Running your own queue

`npm run registry` starts the API on loopback with SQLite. Cloudflare runs the same API with D1. To pick another trusted service, use `--registry URL --project ID`. Those flags override `PITCHIN_REGISTRY` and `PITCHIN_PROJECT`, which override the bundled defaults.

Self-hosters can leave the registry out of the manifest and omit all overrides to use the older [GitHub comment protocol](cli/README.md#github-only-protocol). Comments can arrive late or disappear. Those reservations are advisory and independent of the registry. Let existing reservations expire before switching.

## What the page loads

Pitcheon starts as a still. The [motion controller](site/monitor.mjs) waits until the bird is visible to load the [WebGL 2 renderer](site/hydra/). Playback pauses offscreen, in hidden tabs and during dialogs. Visitors can pause it too. Reduced motion and data saving start paused. If WebGL fails, the still stays put.

The build checks the sizes of the initial assets, main script and optional renderer separately. The site serves Anton locally with its font license.

## Publish and recover

The [Pages workflow](.github/workflows/board.yml) checks PRs with read-only repository permissions. Only a push or manual run on `main` publishes. It fetches full history, builds a fresh snapshot and tests a clone before uploading `dist/`.

[Deploy Cloudflare separately](infra/README.md) from the same commit. Check the revision on each host. To roll back, restore compatible code and assets and keep the same registry address and database.

To try a mirror locally, start from a full checkout of `main`. Build first because each build replaces `dist/`.

```sh
npm run build
npm run mirror
npm start
```

In another terminal, run `git clone http://127.0.0.1:4173/git/pitchin`. Use the [standalone Git server](git-host/README.md) for smart HTTP and shallow clones.

## What can run out

- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 Worker requests per account per day and 10 ms of CPU per HTTP request. [Direct static asset requests](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) are free. Missing files can invoke the Worker. Requests to `/v1/*` go to the Worker first. Each static file, including a Git pack, must fit within 25 MiB.
- [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/) allows 5 million rows read and 100,000 written per day, with [500 MB per database](https://developers.cloudflare.com/d1/platform/limits/). Scans and index updates count. Daily quotas reset at midnight UTC. A busy board can run out of database reads while the page itself still loads.
- [GitHub API limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) can stop login proofs or issue checks. Check usage and pricing before deployment. Paid plans can incur overages.
