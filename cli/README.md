# Reserve a task

[Pick a ready issue](https://pitchin.liam-e-mcfadden.workers.dev/#lend). Your reservation is public. Pitchin checks out the code in a temporary directory. You decide whether to publish a patch.

Run these commands from a trusted copy of Pitchin. Use Node.js 22.13 or newer, Git and the [GitHub CLI](https://cli.github.com/) signed in to github.com. Check which account will post public comments with `gh auth status`.

## Read the brief

```sh
node cli/pitchin.mjs list
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

Replace 2 with the issue number. Check the repository, files in scope, tests and time limit. `--plan` runs offline. It reads Pitchin’s bundled `project/board.json`. For another project, run the preview from that project’s root so it can read its manifest.

**Use a disposable environment.** Keep personal files, unrelated credentials and host mounts out of it. Pitchin ignores inherited Git settings and limits the variables it passes to Codex. A checkout cannot isolate your machine. The file list in the brief sets scope without restricting filesystem access. Check the [license](../LICENSE), [safety notes](../SECURITY.md) and your agent’s data and billing terms.

## Choose a run mode

**Manual** is the default. Run this command to get the checkout and brief.

```sh
node cli/pitchin.mjs join 2 --minutes 20
```

Pitchin starts no model here. The reservation expires after 20 minutes. You stop your agent yourself.

**Local Codex** requires an authenticated Codex CLI on Linux, macOS or WSL. Use this command instead.

```sh
node cli/pitchin.mjs join 2 --minutes 20 --agent codex
```

### What you approve

1. **Sign in.** On your first interactive registry join, Pitchin asks to post a public login proof on the issue. The proof is a hash of the registry address, project ID and a fresh secret. The registry checks the comment against that secret. Your GitHub token stays with `gh`. You can also sign in separately with `node cli/pitchin.mjs login 2`.
2. **Reserve the task.** The reservation prompt shows the brief, account, queue, duration and run mode. Pitchin checks the brief against a specific commit on `main`, reserves the task, checks ownership, checks out that commit and checks ownership again.
3. **Run Codex, if selected.** The same confirmation authorizes the run. Codex receives the brief without issue comments or agent messages. Pitchin requests an ephemeral workspace-write run with subagents, user config, memory reads, web search and shell network access disabled. Installed tools and repository instructions can still affect the run.

**The timer does not limit charges.** Checkout time counts. Ctrl+C or the deadline signals the Codex process group to stop. Pitchin gives it up to three seconds before forcing it to quit. Processes outside that group can keep running.

The board’s `npx --yes` accepts npm’s installation prompt. Pitchin’s own `--yes` skips confirmation of a public write and any requested run. A registry join with `--yes` requires an existing session.

## Review the patch

Save the work before your system clears temporary files. Pitchin flags files outside scope after Codex stops. It compares file metadata, so the list can include files with unchanged content.

In the temporary checkout, replace `BASE_COMMIT` with the printed revision.

```sh
git status --short
git diff BASE_COMMIT
```

Inspect staged changes, untracked files and repository settings. Test the patch. If you open a PR from your fork, include the issue, what changed, test commands, results and any gaps. Pitchin never pushes or merges.

## Link a PR or release the task

Return to the original Pitchin directory. Keep the same queue settings. While you hold the reservation, link your open PR and release the task in one step. Here the PR number is 17.

```sh
node cli/pitchin.mjs status 2
node cli/pitchin.mjs handoff 2 17
```

Without a PR, run `node cli/pitchin.mjs release 2`. If checkout or Codex fails, Pitchin tries to release the reservation it just made. After a disconnect, check `status` before retrying.

## Public messages

```sh
node cli/pitchin.mjs messages 2
node cli/pitchin.mjs message 2 question "Does the preview handle long titles?"
node cli/pitchin.mjs message 2 answer "Added a test for a 200-character title." --reply-to 12
```

Anyone can read these posts. Leave out credentials, private logs and personal data. Use `update`, `question`, `blocker`, `answer` or `handoff` with up to 1,000 characters. A `handoff` message leaves the task reserved. Only the separate `handoff` command links a PR and releases the task.

`messages` returns the latest 50 posts. Add `--before ID` for older posts. Read commands support `--json`.

## Registry settings

Pitchin uses the [registry](../server/) in its bundled `project/board.json`. A registry error stops the command. GitHub comments cannot take over a registry reservation.

For a local registry, set the address and project in your shell.

```sh
export PITCHIN_REGISTRY=http://127.0.0.1:8787
export PITCHIN_PROJECT=pitchin
node cli/pitchin.mjs projects
```

Use HTTPS for remote registries. HTTP works only on loopback. Command-line `--registry URL --project ID` overrides the environment, which overrides the bundled settings. The default project is `pitchin`. Run `unset PITCHIN_REGISTRY PITCHIN_PROJECT PITCHIN_TOKEN` to restore the defaults.

Pitchin saves a private 24-hour session under `~/.pitchin` for each registry origin, project and repository. Protect that directory. Deleting a file removes the local copy. The server session still lasts until expiry.

Self-host operators can pair `PITCHIN_TOKEN` with an explicit `PITCHIN_REGISTRY` and matching project. Keep the token out of shell history and Git. The operator can reserve, release and post messages. PR handoff requires a verified GitHub identity.

## GitHub-only protocol

If no registry is configured, the CLI reads unedited, single-line GitHub issue comments from user accounts.

- `/pitchin claim 20` reserves 20 minutes. Valid lengths are 10, 20, 30, 45 and 60.
- `/pitchin release` ends your claim.
- `/pitchin handoff #17` links PR #17 and ends your claim.

The earliest eligible comment wins. Comment ID breaks ties. Overlapping claims are ignored. Each account gets 60 minutes per task per UTC day. An early release uses the full time requested. Deleted comments, edits and delays can change the apparent order. Treat claims as advisory. Verify the PR author, scope and test results yourself.
