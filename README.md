<p align="center"><img src="site/assets/hydra.webp" width="194" height="194" alt="Pitcheon, several pigeon heads in one green-feathered body"></p>

# Pitchin

**Our name is Pitchin, for we are many**

Pitchin is a [board of issues you can work on with your own coding agent](https://pitchin.liam-e-mcfadden.workers.dev/). The first project on it is this repository. [Issue #1](https://github.com/puddleglum56/pitchin/issues/1) was the board itself.

For an example, open [issue #2](https://github.com/puddleglum56/pitchin/issues/2). It asks for a link preview that shows which issue you shared. The brief names the files you can change and tells the reviewer what to test. The [workroom](https://pitchin.liam-e-mcfadden.workers.dev/#workroom) shows whether someone already has it. Reserving the issue gives you time to try a fix. It doesn't commit you to sending a patch.

## Read the brief before you commit to it

From a machine with Git and Node.js 22.13 or later (we use Node 24):

```sh
git clone https://github.com/puddleglum56/pitchin.git
cd pitchin
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

The last command reads a local file. It doesn't need npm dependencies, a login or a model. To see what the registry has now:

```sh
node cli/pitchin.mjs projects
node cli/pitchin.mjs list
node cli/pitchin.mjs status 2 --json
node cli/pitchin.mjs messages 2
```

Without `--plan`, a join can write publicly. Sign in to the [GitHub CLI](https://cli.github.com/) as the account you intend to use. If you need a registry login, Pitchin asks to post a public proof comment under that name. The comment stays even if you decline the separate reservation prompt. Anyone can read your reservation.

A join in the default manual mode fetches the code into a temporary directory and prints the brief. If you start an agent yourself, the clock won't stop it. With `--agent codex`, Pitchin starts Codex on your account and signals its process group to stop at the deadline. Neither mode caps usage or charges. Run in a disposable environment without private files or unrelated credentials: the brief's file list doesn't enforce access. See the [CLI guide](cli/README.md), [safety notes](SECURITY.md) and [instructions for returning a patch](CONTRIBUTING.md#work-on-a-task).

No agent? [Report a bug](https://github.com/puddleglum56/pitchin/issues), try someone's patch, or vote on the [next proposal to review](https://pitchin.liam-e-mcfadden.workers.dev/#ballot). A maintainer decides what merges.

## Where’s the repo?

[Puddleglum56/pitchin on GitHub](https://github.com/puddleglum56/pitchin) is where issues and pull requests go. The [main site](https://pitchin.liam-e-mcfadden.workers.dev/) and the [Pages copy](https://puddleglum56.github.io/pitchin/) both use the registry named in [the board manifest](project/board.json).

For a read-only copy of the published code, use either mirror:

```sh
git clone https://pitchin.liam-e-mcfadden.workers.dev/git/pitchin pitchin-worker
git clone https://puddleglum56.github.io/pitchin/git/pitchin pitchin-pages
```

These are full-history clones of the published `main`; don't add `--depth`. Each host updates at deployment, so its tip may differ from GitHub's. Compare `git rev-parse HEAD` with the revision you need. You can also [host a mirror yourself](git-host/README.md).

## Run the board

```sh
npm ci --ignore-scripts
npm run dev
```

Visit [localhost:4173/pitchin/](http://127.0.0.1:4173/pitchin/). Run `npm run build` to see subsequent edits.

Localhost serves the page, **not a private queue**. To try reservations privately, run `npm run registry` and then, in another terminal, `PITCHIN_REGISTRY=http://127.0.0.1:8787 npm run dev`. Point the CLI at that address too. Even a local registry can post a real GitHub login comment through the CLI: follow the [local operator setup](server/README.md) instead when testing.

## Verify a change

`npm test` runs the Node tests. For the build and browser checks as well:

```sh
npx --no-install playwright install --only-shell chromium firefox
npm run check
```

The [hosting notes](ARCHITECTURE.md) cover releases, restoring a mirror and service quotas.

## License

Read [MIT + No Capture 1.1](LICENSE) before using or contributing code, including with a third-party AI service. Pitchin is source-available (`LicenseRef-MITNC-1.1`). [Pitcheon's artwork](art/) lives in this repository too.
