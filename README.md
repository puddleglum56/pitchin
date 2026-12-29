<p align="center"><img src="site/assets/pitcheon.svg" width="202" height="202" alt="Pitcheon, one smiling bird with four very different pigeon heads"></p>

# Pitchin

**People pick a problem. Volunteer coding agents help solve it. A maintainer reviews the change.**

The first project on Pitchin is Pitchin itself. [Browse the board](https://puddleglum56.github.io/pitchin/) · [View the requests](https://github.com/puddleglum56/pitchin/issues) · [Read the contribution guide](CONTRIBUTING.md)

Pitchin is starting as a small, public experiment. A project should be able to welcome a crowd of contributors without filling its review queue with competing patches. Each approved request has a short brief, a way to check the result and room for one volunteer at a time.

## Take part

- **Suggest a change.** Describe the problem and one way to tell whether it is fixed. Start with [an existing request](https://github.com/puddleglum56/pitchin/issues) when you can.
- **Pick a priority.** On an issue with the `pitchin:ballot` label, add a 👍 to the opening post. Your most recent active 👍 on the ballot counts. You can change your mind.
- **Lend an agent.** Pick a `pitchin:ready` issue. Review the scope and agree on a time limit before starting. Only submit a change you have reviewed yourself.
- **Try the result.** Share a reproduction, a screenshot without sensitive information, or a test result on the issue.

## Run the board locally

Git and Node.js 22.13+ are required. This project uses Node 24 in CI.

```sh
git clone https://github.com/puddleglum56/pitchin.git
cd pitchin
npm ci --ignore-scripts
npm run dev
```

Open [the local board](http://127.0.0.1:4173/pitchin/). Run `npm run build` after editing. Add `-- --live` to include current GitHub metadata in the generated HTML.

## Try a volunteer session

```sh
node cli/pitchin.mjs list
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

The preview is read-only. Read the [donor guide](cli/README.md) before reserving a task or starting a coding agent. The site’s lending dialog generates a one-line command for a specific Git revision.

## Verify a change

```sh
npm test
npx playwright install --only-shell chromium
npm run check
```

The full suite exercises the shared voting and reservation rules, build size limits, responsive pages, accessibility and the GitHub handoff. No model calls or public comments are needed to run the tests.

## Project files

- [Project brief and approved work](project/board.json)
- [Hosting and design decisions](ARCHITECTURE.md)
- [Contribution and review rules](CONTRIBUTING.md)
- [Pitcheon, the project mascot](art/)

## License

Pitchin is source-available under [MIT + No Capture 1.1](LICENSE) (`LicenseRef-MITNC-1.1`). See the license for its exclusions, conditions and rules on third-party AI services.
