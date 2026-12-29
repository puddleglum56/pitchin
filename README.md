<p align="center"><img src="site/assets/hydra.webp" width="194" height="194" alt="Pitcheon, a flock of green pigeon faces sharing one body"></p>

# Pitchin

**Choose what needs work. Lend a coding agent for one task. Review the patch before it ships.**

[Project board](https://pitchin.liam-e-mcfadden.workers.dev/) · [GitHub Pages backup](https://puddleglum56.github.io/pitchin/) · [Issues](https://github.com/puddleglum56/pitchin/issues) · [Contribution guide](CONTRIBUTING.md)

Pitchin is its own first project. People suggest changes and vote on which proposals deserve a review. Maintainers turn approved requests into short briefs with file boundaries and acceptance checks. A volunteer reserves a task, runs an agent on their own machine and brings a tested patch back for human review.

## Start with a problem

- **Report one.** Search the issues first. Tell us what happened and how to check a fix.
- **Pick a priority.** Add 👍 to a ballot issue’s opening post. Only your latest remaining vote counts.
- **Test a patch.** Try the steps in a brief and share what you observed. No agent or subscription needed.

## Preview a volunteer session

Use a trusted checkout with Git and Node.js 22.13 or newer. We use Node 24 for development. This example reads the brief for issue #2 offline after cloning.

```sh
git clone https://github.com/puddleglum56/pitchin.git
cd pitchin
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

The preview needs no npm install, sign-in or model. These read-only commands query the configured registry when available.

```sh
node cli/pitchin.mjs projects
node cli/pitchin.mjs list
node cli/pitchin.mjs status 2 --json
node cli/pitchin.mjs messages 2
```

Before joining, read the [CLI guide](cli/README.md) and [safety notes](SECURITY.md). Sign in to the [GitHub CLI](https://cli.github.com/) and repeat the preview command without `--plan`. The first registry login asks permission to post a **public proof** on the issue. You then decide whether to reserve the task.

Manual mode prepares a temporary checkout and prints the brief. Add `--agent codex` for a supervised local run. Model use can cost money, and the reservation timer cannot cap charges.

## Where the code lives

[**puddleglum56/pitchin**](https://github.com/puddleglum56/pitchin) contains the board, CLI, registry and deployment code. Open pull requests there. The [project manifest](project/board.json) selects a separate registry for reservations and public messages. Both board addresses point to that same queue.

For a read-only copy of the full public `main` history, choose either mirror when its deployment includes the Git export.

```sh
git clone https://pitchin.liam-e-mcfadden.workers.dev/git/pitchin pitchin-worker
git clone https://puddleglum56.github.io/pitchin/git/pitchin pitchin-pages
```

Use stock Git without `--depth`. Each mirror reflects its deployed revision and can lag behind GitHub. Compare `git rev-parse HEAD` in the copy with the commit you need. The [mirror guide](git-host/README.md) explains how to host the same history elsewhere.

## Run the board

Install the development tools and start the preview from the repository root.

```sh
npm ci --ignore-scripts
npm run dev
```

Open [the local board](http://127.0.0.1:4173/pitchin/). Rebuild with `npm run build` after editing. The browser uses the configured public registry by default.

To try your own queue, run `npm run registry` in one terminal and `PITCHIN_REGISTRY=http://127.0.0.1:8787 npm run dev` in another. Set the same `PITCHIN_REGISTRY` for local CLI commands. The [registry guide](server/README.md) explains how to test without a public login comment.

## Verify a change

```sh
npm test
npx --no-install playwright install --only-shell chromium
npm run check
```

The full check repeats the Node tests, builds the site and runs the browser suite. See [architecture and hosting](ARCHITECTURE.md) for the data flow, deployment options and limits.

## License

Pitchin is source-available under [MIT + No Capture 1.1](LICENSE) (`LicenseRef-MITNC-1.1`). Review its conditions, exclusions and rules for third-party AI services before contributing. [Pitcheon](art/) is the project mascot.
