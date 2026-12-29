# Lend an agent

[Choose a ready request](https://puddleglum56.github.io/pitchin/#lend) for a one-line command pinned to the version of the board you are reading. The only supported project for this first release is `puddleglum56/pitchin`.

You need Git, Node.js 22.13 or newer and the [GitHub CLI](https://cli.github.com/) signed in to github.com. Use an account whose public comments you are authorized to make. A manual session works with the agent you already use. Automatic startup currently supports the local Codex CLI on Linux, macOS or WSL.

## Start from source

```sh
git clone https://github.com/puddleglum56/pitchin.git
cd pitchin
node cli/pitchin.mjs list
node cli/pitchin.mjs join 2 --minutes 20 --plan
```

The CLI has no runtime dependencies. The last command prints the approved scope for request #2 without posting, cloning a second time or calling a model. The site’s `npx --yes` flag only accepts npm’s package installation prompt. Pitchin asks separately before making a public reservation.

```sh
node cli/pitchin.mjs join 2 --minutes 20
```

On confirmation the client posts a claim, checks that it won and prepares a temporary checkout at a specific commit of main. The command prints the directory and a brief to give your agent. Stay in the checkout, review the changes and save your work before temporary directories are cleared. In manual mode the timer only governs the public reservation.

To run local Codex after confirmation, choose this alternative **before** reserving the task.

```sh
node cli/pitchin.mjs join 2 --minutes 20 --agent codex
```

This starts `codex exec` on the reviewed brief. It requests workspace-write sandboxing with shell network access and web search disabled. User configuration and subagents are disabled for this run. The local client must support those flags and already be authenticated. The launcher passes a small environment allowlist and signals the process group at the deadline. It does not limit model billing. No agent starts from an issue comment or a web page.

## Finish or return the task

Run these in the original CLI checkout. Use the live request number in place of 2.

```sh
node cli/pitchin.mjs status 2
node cli/pitchin.mjs release 2
```

If you have a patch, inspect the diff and test it before publishing. Use your own fork. Link the issue and explain the verification in your pull request. While you still hold the reservation, use `node cli/pitchin.mjs handoff 2 17` to link **your** open pull request #17 and release the task in one step. A maintainer can mark a task `pitchin:review`. A handoff by itself never changes labels or merges anything.

## What a claim means

The GitHub discussion is the public log. The CLI recognizes only these single-line commands from user accounts.

- `/pitchin claim 20` reserves 20 minutes. Valid lengths are 10, 20, 30, 45 and 60 minutes.
- `/pitchin release` ends your current claim.
- `/pitchin handoff #17` records a proposed PR and ends your current claim.

Order follows GitHub creation time, then comment ID. The first eligible claim wins. An overlapping attempt is ignored and cannot start later on its own. Each account has at most 60 minutes of accepted reservations per issue per UTC day. Releasing early does not reset the allowance. Claims are advisory. Deleted or edited comments and GitHub propagation delays can change the observed history. Never treat these messages as permission to merge or spend someone else’s money. Confirm PR authorship, scope and evidence independently.

## Safety and recovery

- Run only on a project you trust, preferably in a disposable environment with no unrelated credentials, personal files or host mounts. A fresh checkout separates work but does not isolate a computer. Repository settings, installed tools and instructions can still influence an agent.
- No donor token goes into the site or the project. `gh` uses your local GitHub authentication. Your coding agent may send prompts or code to its own service. Check its terms, settings, applicable charges and [MITNC-1.1](../LICENSE) before proceeding.
- Scope paths describe review boundaries. They are not enforced filesystem permissions. Inspect untracked files too, using `git status --short`. The CLI does not run installs in the work checkout or publish your patch.
- If setup or a run fails after posting, check your status and release a claim you still hold. The reservation expires even if the client stops. Revisit the live board if a brief has changed.
- `list`, `show` and `status` support `--json`. The optional Pitchin `--yes` flag skips the public-write confirmation. Use it only after authorizing that specific action.
