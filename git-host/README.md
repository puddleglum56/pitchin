# Host Pitchin’s Git history

The mirror is a standalone bare Git repository. A maintainer publishes a local
`main` branch or a full Git bundle. After that, clones and fetches work with
GitHub offline. The board, issues, votes, reviews and account data have their
own storage and need separate backups. Git LFS content and submodule repositories
also need separate hosting if you introduce them.

## Run a mirror

Use Node 24 and a current Git installation. From a full, trusted checkout, run

```sh
store="$HOME/pitchin-data"
node git-host/mirror.mjs sync . "$store/pitchin.git"
node git-host/server.mjs "$store/pitchin.git"
```

In another terminal, check the commit ID against the one printed by `sync`.

```sh
git clone http://127.0.0.1:9419/pitchin.git pitchin-copy
git -C pitchin-copy rev-parse HEAD
git -C pitchin-copy fsck --full
```

Run the same `sync` command after advancing local `main`. The server stays up
during updates. A staged fetch checks the objects and ancestry before a
fast-forward. A shallow source or divergent history fails. Keep one publisher
per mirror. The importer reads **every commit reachable from local main**,
including merged branches and deleted files. Review that history before
publishing. Other branch refs, tags, uncommitted changes and source credentials
stay behind. Use a dedicated storage directory outside the web root.

The standalone server listens on loopback, with `PORT` defaulting to 9419.
For public use, run it with read-only filesystem access behind a TLS proxy
with request timeouts, size and rate limits. Forward the two paths under
`/pitchin.git/` unchanged, including query strings and the `Git-Protocol`
header. To share an existing Node HTTP server, call `createGitHandler(path)`
from [server.mjs](server.mjs) once at startup and route that prefix to the
returned handler before reading the request body. It uses Git’s
`upload-pack` for negotiation and pack streaming. It accepts up to eight
concurrent requests and 4 MiB per negotiation, including after decompression.

## Back up and restore

```sh
node git-host/mirror.mjs export "$store/pitchin.git" "$store/main.bundle"
node git-host/mirror.mjs sync "$store/main.bundle" "$store/restored.git"
git -C "$store/restored.git" fsck --full --strict
git -C "$store/restored.git" rev-parse HEAD
```

Export verifies the new bundle by importing it into an empty repository.
Use a new filename for each backup. Keep a copy off the server and record
the printed commit ID separately to check the restored revision. Verification
checks integrity. Choose a trusted source for the commits.

## Publish on a static host

```sh
node git-host/mirror.mjs static "$store/pitchin.git" dist/pitchin.git
```

Build offline to a fresh path. The exporter runs `git update-server-info`
in a fresh repository and emits only `HEAD`, `info/refs`, `objects/info/packs`
and the pack and index for the published history. Publish the completed
directory as a unit. Never serve the working checkout or the bare mirror
as a file tree.

If the directory is served at `https://example.org/pitchin.git`, verify it
with `git clone https://example.org/pitchin.git`. The host must serve the
files byte-for-byte, ignore the query on `info/refs`, and return 404 for
missing objects. Avoid an HTML fallback. Use short cache lifetimes for the
three metadata files. A static clone downloads the complete pack and
cannot use `--depth`. Rebuild after each release. Prefer the live server for
frequent updates or large repositories.

## GitHub Pages

The [publish workflow](../.github/workflows/board.yml) fetches full history
only for a push or manual publish from `main`. Pull requests use a shallow
checkout and test with disposable repositories. The publish step keeps
checkout credentials disabled, verifies the local branch and event SHA,
and builds `dist/git/pitchin` with [mirror-pages.mjs](../scripts/mirror-pages.mjs).
It clones the output over loopback HTTP using stock Git, checks the revision
and runs `git fsck` before uploading the Pages artifact.

To reproduce the export locally, run `node scripts/mirror-pages.mjs` from a
full checkout of `main` with a fresh destination. After a successful Pages
deployment, check the published copy with

```sh
git clone https://puddleglum56.github.io/pitchin/git/pitchin pitchin-pages
git -C pitchin-pages rev-parse HEAD
git -C pitchin-pages fsck --strict --full
```

The clone URL follows the project’s Pages base path. Pages is still hosted
by GitHub. Copy the same static directory to another host for independent
availability. Keep an eye on pack size and [Pages bandwidth limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
as the history grows.

## Taking writes elsewhere

Keep a single source of truth for merges. To move it, freeze merges, sync
one final time, and push `main` from the mirror to an empty repository on
an authenticated Git service such as Forgejo. Check that both tips match,
configure branch protection, backups and review permissions, and update
contributors’ remotes. Point the publisher at a full checkout of the new
upstream. Keep public cloning read-only.

Run `node --test git-host/*.test.mjs` for local smart and static clone,
fetch, route, isolation and restore tests.
