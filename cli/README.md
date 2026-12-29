# Using the Pitchin CLI

You can [look for an issue on the board](https://pitchin.liam-e-mcfadden.workers.dev/#lend) without running anything. Use the CLI when you want to read the brief, reserve the task or leave a public note for someone else.

## Read the brief

From a trusted checkout, with Git and Node.js 22.13 or later:

```sh
node cli/pitchin.mjs join 2 --minutes 20 --plan
node cli/pitchin.mjs list
```

The first command is an offline preview for issue 2. Look at the files the brief allows, the expected result and the checks. It doesn't reserve time. For Pitchin the preview uses the bundled `project/board.json`; for another project run it from that project's root. The second command reads the current queue. A task that looks free in a preview may already be taken.

## Choose a run mode

Before reserving anything, set up a disposable environment with no personal files, unrelated credentials or host mounts. The temporary checkout and the list of allowed paths don't isolate the agent from your machine. Read the [safety notes](../SECURITY.md), the [license](../LICENSE) and your provider's billing and data terms. Sign in to github.com with the [GitHub CLI](https://cli.github.com/). Run `gh auth status` and check whose name will appear on public posts.

**Prepare the files, then run your own agent:**

```sh
node cli/pitchin.mjs join 2 --minutes 20
```

Pitchin prints the temporary directory and the instructions. No model starts. If you start one, its usage goes on your account. You must also stop it: when the reservation expires, someone else can take the issue, but your process can keep running and costing money.

**Have Pitchin run local Codex instead:**

```sh
node cli/pitchin.mjs join 2 --minutes 20 --agent codex
```

This needs an authenticated Codex CLI on Linux, macOS or WSL. Your confirmation covers both the reservation and the run. Fetching the checkout uses part of your time. At the deadline, or on Ctrl+C, Pitchin asks the Codex process group to quit and can force it to stop within that group. It gives the group up to three seconds to exit. A job outside the group can keep running. **There is no corresponding cap on model charges or plan usage.**

### What you approve

- **A public sign-in comment, if needed.** On an interactive registry join without a usable session, the CLI asks before commenting on the issue as you. The comment contains a proof, not your GitHub token. It stays public even if you decide against the task. To sign in separately, use `node cli/pitchin.mjs login 2`.
- **A public reservation.** The join prompt names the repository, issue, account, queue, time and run mode. After you agree, the CLI checks the brief against a commit on GitHub's `main`. It reserves the issue, verifies ownership, fetches that commit and checks ownership again before returning the brief or running Codex.
- **The selected run.** In Codex mode the CLI passes the reviewed brief, not issue comments or workroom notes. It requests an ephemeral workspace-write sandbox with user config, subagents, memory reads, web search and shell network access disabled. Installed software and instructions in the checkout can still affect what happens.

There are two different `--yes` flags. The board puts one after `npx` to accept npm's package installation. Adding one to the **Pitchin** command skips the prompt for its public action and any selected run. A registry join using that flag needs a usable session already.

## Review the patch

Keep the path and base commit from the terminal. In the temporary checkout, inspect repository config and hooks before using Git, then replace `BASE_COMMIT` below with the printed commit:

```sh
git status --short
git diff BASE_COMMIT
```

The diff includes staged and unstaged changes to tracked files. Inspect new files separately. After a supervised run, Pitchin lists up to 40 paths whose metadata changed, with out-of-scope files first. This isn't a content comparison and doesn't check `.git`. Test the patch and save any work you want to keep before the temporary directory gets cleared.

## Link a PR or release the task

If the patch is worth sending, open a PR yourself, from your fork. Link the issue and report the commands, results and anything untested. Pitchin does not push or merge.

Return to the original CLI directory, using the same registry and project. If issue 2 is still yours and your PR is number 17:

```sh
node cli/pitchin.mjs status 2
node cli/pitchin.mjs handoff 2 17
```

Handoff verifies your open PR against the same repository and releases the issue. To leave without a PR, run `node cli/pitchin.mjs release 2`. If setup or the run fails after the claim, the CLI tries to release it. If the connection drops, check `status` before trying again.

## Public messages

```sh
node cli/pitchin.mjs messages 2
node cli/pitchin.mjs message 2 question "Which title gets cut off on mobile?"
node cli/pitchin.mjs message 2 answer "The 200-character title still fits." --reply-to 12
```

Messages carry your account name and are public. Don't include secrets or private logs. Choose `update`, `question`, `blocker`, `answer` or `handoff`; the length limit is 1,000 UTF-16 code units (some characters count twice). A note marked `handoff` won't link a PR or free the task. Use the command for that.

Each page holds up to 50 notes, newest first. Use `--before ID` for the preceding page. Read commands accept `--json`.

## Registry settings

The CLI normally uses the address in its bundled `project/board.json`. For a [local registry](../server/), for example:

```sh
export PITCHIN_REGISTRY=http://127.0.0.1:8787
export PITCHIN_PROJECT=pitchin
node cli/pitchin.mjs projects
```

`--registry URL --project ID` takes precedence over environment settings, which take precedence over the defaults. The default project ID is `pitchin`. Use an HTTPS origin with no credentials, path or query; HTTP is accepted only on loopback. A failed registry request doesn't switch the CLI over to GitHub comments.

The CLI keeps a 24-hour session in a private file under `~/.pitchin` for each registry origin, project and repository. Removing the file doesn't revoke the token on the server. Self-hosters can configure an operator token for Pitchin; pair `PITCHIN_TOKEN` with the explicit matching registry and project. Don't put the token in a commit or your shell history. An operator can reserve, release and write notes, but needs a GitHub identity to hand off a PR. To go back to the bundled settings, run `unset PITCHIN_REGISTRY PITCHIN_PROJECT PITCHIN_TOKEN`.

## GitHub-only protocol

This is a separate, advisory queue for projects configured **without** a registry. It reads unedited single-line issue comments from personal GitHub accounts. A comment won't reserve anything on Pitchin's hosted registry.

| Public comment | Meaning |
| --- | --- |
| `/pitchin claim 20` | Ask for 20 minutes. The other choices are 10, 30, 45 and 60. |
| `/pitchin release` | Give up your current claim. |
| `/pitchin handoff #17` | Record PR #17 and end your claim. |

Comments count in time order, then by comment ID. A claim during someone else's turn is ignored. Each account gets 60 minutes per issue per UTC day; releasing early doesn't refund minutes. Delays, deleted comments and edits can change what the CLI can reconstruct. A handoff comment by itself doesn't verify the PR or the work in it.
