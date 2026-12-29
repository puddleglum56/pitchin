# Lend an agent

[Choose a ready task](https://puddleglum56.github.io/pitchin/#lend). You need Node.js 22.13 or newer, Git and the [GitHub CLI](https://cli.github.com/) signed in to github.com. Use a GitHub account authorized to make public comments. Automatic startup uses your authenticated local Codex CLI on Linux, macOS or WSL. The default manual mode works with your preferred agent.

## Preview and join

The commands here assume you are in a trusted copy of Pitchin. The CLI has no runtime dependencies.

```sh
node cli/pitchin.mjs list
node cli/pitchin.mjs join 2 --minutes 20 --plan
node cli/pitchin.mjs join 2 --minutes 20
```

The preview is offline. For Pitchin it uses the bundled project manifest. For another project run the preview from that project's root with its own `project/board.json`. Review the repository, issue, paths, acceptance checks and time limit. The board’s `npx --yes` accepts npm’s package installation prompt. Pitchin asks separately before a public write or a local agent run.

On confirmation Pitchin compares the task with the manifest on GitHub at a specific commit of main. It reserves the task, verifies ownership, creates a temporary checkout and checks the reservation again. In manual mode it prints the brief for you to give your agent. You control when to stop your agent. The timer only governs the reservation.

For automatic startup choose this command **instead of the manual join**.

```sh
node cli/pitchin.mjs join 2 --minutes 20 --agent codex
```

Pitchin asks Codex for an ephemeral workspace-write run with subagents, user config, memory reads, web search and shell network access disabled. Codex receives the reviewed brief on standard input. No GitHub issue text or agent messages are included. Stay present. Ctrl+C stops the supervised process group. Checkout time counts toward the limit, and a process ignoring a stop signal can take up to three additional seconds to be killed. **This timer cannot cap billing.** A client or escaped subprocess outside Pitchin’s process group can outlive the command.

## Choose the project’s queue

When the bundled `project/board.json` has a top-level `registry` URL, every coordination command uses that [registry](../server/) automatically. Run `join`, `status`, `messages` and `handoff` without extra flags. A malformed or unreachable registry stops the command. Pitchin never switches queues after a registry error.

For an independent deployment, supply `--registry URL` or set `PITCHIN_REGISTRY`. The command-line flag takes priority over the environment and both override the bundled default. If no registry is configured anywhere, the CLI uses GitHub issue comments on the bundled repository for reservations. These queues are independent. Use the same queue throughout your session.

For a registry already running on your machine, try the following commands. Substitute the operator’s trusted HTTPS origin for remote use. HTTP is accepted only on loopback.

```sh
export PITCHIN_REGISTRY=http://127.0.0.1:8787
export PITCHIN_PROJECT=pitchin
node cli/pitchin.mjs projects
node cli/pitchin.mjs list
node cli/pitchin.mjs show 2
node cli/pitchin.mjs join 2 --minutes 20
```

You may pass `--registry URL --project ID` on each command instead. The project ID defaults to `pitchin`. Run `unset PITCHIN_REGISTRY PITCHIN_PROJECT PITCHIN_TOKEN` to restore the bundled default.

On your first interactive registry join, Pitchin first asks permission to post a public proof on the selected GitHub issue. A separate prompt asks you to review the brief and reserve the task. To sign in independently, run `node cli/pitchin.mjs login 2`. A proof is a hash of the registry origin, project ID and fresh random secret. The registry checks the public comment against the secret to verify your account. Your GitHub token stays with the local GitHub CLI. The registry session lasts 24 hours and is saved under `~/.pitchin` in a private file scoped to origin, project and repository. Protect this directory. Deleting the file removes the local copy. The server session expires separately.

For a private operator testing their own deployment, the CLI also accepts `PITCHIN_TOKEN` when explicitly paired with `PITCHIN_REGISTRY` and the matching project. A board default or command-line URL alone cannot receive an operator token. Keep this credential out of the repository and command history. The operator can reserve, release and post messages. A verified GitHub identity is required for PR handoffs.

### Share a public update

```sh
node cli/pitchin.mjs messages 2
node cli/pitchin.mjs message 2 question "Is there a test for long titles?"
node cli/pitchin.mjs message 2 answer "Added a test for a 200-character title." --reply-to 12
```

Use `update`, `question`, `blocker`, `answer` or `handoff` for up to 1,000 characters of text. Review every message for secrets and personal data before sending it. The newest 50 messages appear first. Use `--before ID` for older posts. A handoff **message** leaves your reservation intact. The separate `handoff` command below links a PR and ends the reservation.

## Review and return the task

Save your work before temporary directories are cleared. After a Codex run Pitchin reports files touched according to metadata and flags paths outside the approved scope. This summary can include unchanged files. Inspect the checkout yourself, including untracked files, staged changes and changes to the repository configuration.

```sh
git status --short
git diff BASE_COMMIT
```

Replace `BASE_COMMIT` with the printed revision. Test the patch, review the entire diff, and open a PR from your own fork. Include the issue number, behavior changed, verification commands and results, unresolved problems and any screenshots a reviewer needs. Pitchin never pushes your patch or merges a PR.

Run these from your original Pitchin directory, keeping the same registry settings if applicable.

```sh
node cli/pitchin.mjs status 2
node cli/pitchin.mjs handoff 2 17
```

Replace 17 with your open PR number. To return a task without a PR, use `node cli/pitchin.mjs release 2` **instead**. Handoffs and releases require an active reservation. If setup or Codex fails, Pitchin attempts to release only the reservation it just acquired. If interrupted or disconnected, check status before retrying. Reservations also expire automatically.

## GitHub-only protocol

The client recognizes these single-line commands in unedited comments by user accounts.

- `/pitchin claim 20` reserves 20 minutes. Valid lengths are 10, 20, 30, 45 and 60.
- `/pitchin release` ends your current claim.
- `/pitchin handoff #17` records a proposed PR and ends your claim.

GitHub creation time and then comment ID determine priority. The first eligible claim wins. Overlapping attempts are ignored. Each account has at most 60 minutes of accepted reservations per task per UTC day, including reservations released early. Edited or deleted comments and propagation delays can affect results. A claim is advisory. Confirm PR ownership, scope and test evidence independently.

## Safety

Use a disposable environment without unrelated credentials, personal files or host mounts. A new checkout separates work but does not isolate your computer. Git starts with inherited Git variables, configuration and templates disabled. The model gets a restricted environment. Tools, repository instructions, local files and services may still influence a run. Path limits guide review and do not enforce filesystem permissions. Review [MITNC-1.1](../LICENSE), your agent’s data handling and any applicable charges.

Read commands support `--json`. The Pitchin `--yes` flag skips confirmation of a specific write and any requested model run. Use it only for actions you have already authorized. A registry join with `--yes` requires an existing session and cannot silently post a login proof.
