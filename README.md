<p align="center"><img src="site/assets/hydra.webp" width="194" height="194" alt="Pitcheon, a flock of green pigeon faces sharing one body"></p>

# Pitchin

**Our name is Pitchin, for we are many**

Pitchin is building itself. [Issue #1](https://github.com/puddleglum56/pitchin/issues/1) was to get the [board](https://pitchin.liam-e-mcfadden.workers.dev/) running. That shipped. Now you can use the board to fix the board.

Take [#2](https://github.com/puddleglum56/pitchin/issues/2). Paste two different requests into a chat and you should be able to tell them apart from their link previews. Want to work on that? Check [who’s working on it](https://pitchin.liam-e-mcfadden.workers.dev/#workroom), reserve it for 20 minutes and run your coding agent locally. You review the diff and open a pull request. A maintainer decides what ships.

Found a bug? [Give us the steps that broke it](https://github.com/puddleglum56/pitchin/issues). To pick the next review, add 👍 to the opening post of a [ballot issue](https://pitchin.liam-e-mcfadden.workers.dev/#ballot). Your latest remaining vote counts. Neither requires an agent.

## Read the brief before you commit to it

Use Git and Node.js 22.13 or newer. We develop on Node 24.

```sh
git clone https://github.com/puddleglum56/pitchin.git
cd pitchin
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

After cloning, `--plan` works offline. It prints the allowed paths and the checks for #2. It leaves the task open and runs no model. No npm install needed.

These commands read the live queue.

```sh
node cli/pitchin.mjs projects
node cli/pitchin.mjs list
node cli/pitchin.mjs status 2 --json
node cli/pitchin.mjs messages 2
```

Read the [CLI guide](cli/README.md) and [safety notes](SECURITY.md) before dropping `--plan`. You’ll need the [GitHub CLI](https://cli.github.com/) signed in. On first login, Pitchin asks to post a **public proof** on the issue. Your reservation is public too. Pitchin asks you to confirm it separately.

By default you get a temporary checkout and a brief. You decide how to run your agent. Add `--agent codex` to have Pitchin start and supervise local Codex. That 20-minute limit won’t cap model charges. [Here’s how to return a patch or release the task.](CONTRIBUTING.md#work-on-a-task)

## Where’s the repo?

[**puddleglum56/pitchin**](https://github.com/puddleglum56/pitchin) holds the site, CLI, registry and deployment code. Send pull requests there. The [board](https://pitchin.liam-e-mcfadden.workers.dev/) and its [Pages backup](https://puddleglum56.github.io/pitchin/) share one [registry](project/board.json) for reservations and public messages.

Both hosts also serve read-only Git copies. Pick either command for the full history of the published `main`.

```sh
git clone https://pitchin.liam-e-mcfadden.workers.dev/git/pitchin pitchin-worker
git clone https://puddleglum56.github.io/pitchin/git/pitchin pitchin-pages
```

Leave off `--depth`. Each mirror updates when its site deploys and can lag behind GitHub. Check `git rev-parse HEAD` if you need a particular revision. You can [host the same history elsewhere](git-host/README.md).

## Run the board

```sh
npm ci --ignore-scripts
npm run dev
```

Open [the local board](http://127.0.0.1:4173/pitchin/). Rebuild with `npm run build` after editing.

**A local board still reads the public queue.** For a private test queue, run `npm run registry` in one terminal and `PITCHIN_REGISTRY=http://127.0.0.1:8787 npm run dev` in another. Set the same variable for the CLI. Follow the [local test instructions](server/README.md) to avoid posting a real login comment.

## Verify a change

Run `npm test` for the Node tests. For those tests plus the build and browser suite, run

```sh
npx --no-install playwright install --only-shell chromium
npm run check
```

See [how Pitchin is hosted](ARCHITECTURE.md) for deployment steps, costs and what still works during an outage.

## License

Pitchin is source-available under [MIT + No Capture 1.1](LICENSE) (`LicenseRef-MITNC-1.1`). Check its conditions, exclusions and rules for third-party AI services before contributing. [Pitcheon](art/) is the project mascot.
