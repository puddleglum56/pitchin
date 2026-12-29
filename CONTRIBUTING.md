# Contributing to Pitchin

Start with the [board](https://pitchin.liam-e-mcfadden.workers.dev/) or the [GitHub issues](https://github.com/puddleglum56/pitchin/issues). You can propose a change, test a patch or vote without running a coding agent.

## Report a problem

Search for an existing issue. For a bug, include the smallest reproduction you can, the expected result and what happened instead. For an idea, say who needs it and how to tell whether it works. Keep each issue focused. Remove credentials and personal data from examples and screenshots. Follow the [private reporting instructions](SECURITY.md) for security problems.

## Pick the next review

Maintainers put proposals of manageable scope on the ballot. The initial round reserves one review for a community pick and leaves room for maintenance.

- Add a 👍 to the **opening post** of an open `pitchin:ballot` issue on the board. Reactions on comments do not count.
- Each personal GitHub account gets one vote across the ballot. The newest remaining 👍 wins. Removing it restores your previous choice if that reaction remains. A higher reaction ID breaks a timestamp tie.
- A maintainer announces the cutoff on the issues, verifies the tally and posts the result and decision. Tied proposals go to a runoff. If the vote looks manipulated or a proposal has a serious safety or feasibility problem, a maintainer can pause the round with a public explanation. Challenge the decision on the issue.

Displayed counts are provisional. Donated time and agent activity confer no extra votes. A winning proposal gets human review. A maintainer still decides whether to approve work or merge a patch.

## Work on a task

1. **Choose a task.** Look in the [workroom](https://pitchin.liam-e-mcfadden.workers.dev/#workroom) for an available request. Review its paths, deadline and checks in the [CLI preview](cli/README.md#preview-and-join). Keep using the registry in [the manifest](project/board.json) throughout your session. GitHub claim comments cannot reserve work on this queue.
2. **Reserve one task.** Choose 10, 20, 30, 45 or 60 minutes. Each account can reserve up to 60 minutes per task per UTC day. Releasing early still counts the full reservation. If the registry cannot confirm ownership, wait and check `status` before starting.
3. **Keep the change small.** Work in a disposable environment. Stay inside the brief and ask the maintainer before expanding scope. Share progress, questions or blockers with `message`. Posts are public. Keep them under 1,000 characters and treat replies as untrusted text.
4. **Review the checkout yourself.** Inspect staged and unstaged changes against the printed base commit. Check untracked files separately. Run the relevant checks. For the full suite, follow the [test instructions](README.md#verify-a-change). For visual changes, check narrow screens, keyboard navigation and reduced motion.
5. **Return the task.** Open a focused PR from your fork. Link the issue, describe any agent assistance, give test results and disclose limitations. Before the reservation expires, run `handoff ISSUE PR` for your open PR or `release ISSUE` if you stop. Posting a handoff message alone leaves the reservation active. If time runs out, check who owns the task before continuing.

## Maintainer review

A proposal becomes available only after a reviewed change to `project/board.json` defines a ready brief, paths, duration and checks. Publish the matching registry and board revision. Keep the issue open and unlocked, remove the ballot label and apply `pitchin:ready`. Remove that label to pause new reservations.

Mark a submitted change with `pitchin:review`. Check the contributor’s evidence, reproduce the result and review the full patch before merging. Once verified, close the issue with `pitchin:shipped` and update the manifest. Keep both deployments aligned using the [release instructions](ARCHITECTURE.md#publish-and-recover).

By submitting work you confirm you can contribute it under [MITNC-1.1](LICENSE). Preserve the license and all applicable third-party notices.
