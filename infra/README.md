# One hosted registry

This deployment serves the built board and optional Git mirror as static assets. Only `/v1/*` runs the registry first. A single Worker uses one D1 database. The Pages site and the CLI can use the same registry origin. Preview URLs are disabled, and the hosted wrapper deliberately leaves out the self-hosted operator credential.

## Local checks

Use Node.js 24 and Wrangler 4.167.0. Set `WRANGLER` to an absolute executable path if it is outside your PATH. From a fresh checkout, run

```sh
npm ci --ignore-scripts
npm run build
node --test server/*.test.mjs infra/*.test.mjs
node infra/cloudflare.mjs dry-run
```

The dry run needs no Cloudflare account. It passes a placeholder D1 UUID to Wrangler when no ID is set. It checks and bundles the Worker locally. To exercise the generated config and schema together, use a local database.

```sh
wrangler d1 execute DB --local --file server/schema.sql --config infra/.generated/dry-run.json
wrangler dev --local --config infra/.generated/dry-run.json
```

Open `/v1/projects/pitchin` on the local server. The static board still uses its built-in registry origin. Use [the local server](../server/README.md) and a test-only board build to exercise local writes.

## Production setup after plan approval

Review account usage and the current [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) and [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) before creating anything. Static asset requests are free. Dynamic requests, CPU, database reads, indexed writes and storage consume allowances. On paid plans, excess usage can incur charges. The scripts do not change a subscription, configure additional products or set a spending cap.

Choose an unused Worker name. Obtain the account ID and authenticate Wrangler as a maintainer. Keep any API token in a private environment or secret store. The generated JSON contains the public deployment names and database UUID. Account credentials never belong in the project manifest, site build or configuration files.

```sh
export PITCHIN_WORKER=pitchin
export PITCHIN_D1_NAME=pitchin-registry
export CLOUDFLARE_ACCOUNT_ID='<intended account ID>'
# Only for a new installation without an existing D1 database.
node infra/cloudflare.mjs bootstrap
```

Record the UUID returned by bootstrap. Reuse the same database on every release. If an existing installation is available, skip bootstrap.

```sh
export PITCHIN_D1_ID='<D1 UUID>'
node infra/cloudflare.mjs config
```

The `config` command only writes `infra/.generated/config.json`. It needs the Worker name, database name and UUID, with no account access. Inspect the binding and confirm the intended database before the following remote operation. The migration applies the idempotent initial schema in [server/schema.sql](../server/schema.sql).

```sh
node infra/cloudflare.mjs migrate
```

### Release

1. Announce a brief pause for the cutover. Let old GitHub comment reservations expire. A GitHub comment and a registry lease cannot lock one another.
2. Commit the exact HTTPS origin `https://<worker>.<account-subdomain>.workers.dev` as `registry` in [project/board.json](../project/board.json), without a trailing slash. Build from the same main revision for Workers, Pages and the CLI. Keep the board’s Pages base URL portable. Unset any local `PITCHIN_REGISTRY` override.
3. Build in a fresh checkout so that only the intended assets are uploaded. For an independent read-only Git clone, include the optional mirror step from a full checkout of main. It verifies a clone and checks that the published history is reachable from main.

```sh
npm run build
node scripts/mirror-pages.mjs
node infra/cloudflare.mjs dry-run
node infra/cloudflare.mjs deploy
```

`deploy` makes a public change. It checks the configured Worker name against the manifest, the built revision and board, and the public asset list. Each static file must fit within 25 MiB. Only the mirror metadata and listed pack/index pairs under `git/pitchin` may accompany the site. Omit the mirror step if the repository outgrows that limit.

Verify the site and public API before inviting volunteers. Check that the Pages board and the Worker board both generate commands for the same registry. If a mirror was included, compare the cloned revision to the one published.

```sh
origin="https://$PITCHIN_WORKER.<account-subdomain>.workers.dev"
curl --fail "$origin/v1/projects"
curl --fail "$origin/v1/projects/pitchin?view=board"
git clone "$origin/git/pitchin" pitchin-worker-copy
git -C pitchin-worker-copy rev-parse HEAD
```

For rollback, restore the previous compatible Worker and static build while keeping the same database and registry origin. Pause new reservations if the registry cannot be restored. Switching back to comments while leases are live risks duplicate work.

## Read and write costs

The public website can request `?view=board` to share a 15-second edge cache entry per project. This saves database reads on cache hits. CLI requests without this parameter still read live state. Project discovery requires no D1 query. Indexed queries bound the recent event and message feeds. Partial indexes avoid updating unrelated indexes on each write. There are no scheduled cleanup jobs.

The built-in limiter caps unauthenticated sign-in attempts at five per IP per minute within each Worker isolate. It is best effort across restarts and locations. Session, message and reservation quotas run in the database. GitHub checks can still be rate limited. See [the API guide](../server/README.md) for exact behavior.
