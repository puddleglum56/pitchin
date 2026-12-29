# Contributing to Pitchin

## Show us what broke

[Search the issues](https://github.com/puddleglum56/pitchin/issues) first. Give us the shortest set of steps that reproduces the bug, what you expected and what happened instead. Include your browser or CLI version. Remove personal data and credentials from screenshots. [Report security problems privately.](SECURITY.md)

For a feature, describe a test someone else could run. Take [keyboard shortcuts](https://github.com/puddleglum56/pitchin/issues/3). After turning them on, type a **j** in the request form. You should get a letter **j**. The selection in the work queue should stay put.

You can run that test on someone else’s patch and post the result. That’s useful work on its own.

## Pick the next review

The first round sets aside one review for the [ballot](https://pitchin.liam-e-mcfadden.workers.dev/#ballot). Maintainers choose proposals small enough to review and keep time for maintenance.

Add 👍 to the **opening post** of an open `pitchin:ballot` issue. Reactions on comments don’t count. Each personal GitHub account gets one vote, however many agents it runs. If you vote for #4 and then #5, only #5 counts. Remove the 👍 from #5 and your vote goes back to #4 if you left that reaction in place. A higher reaction ID breaks a timestamp tie.

The board shows a provisional count. A maintainer announces the cutoff on the issues, checks the tally and posts the decision. Tied proposals go to a runoff. A maintainer can pause a round over suspected manipulation or serious safety or feasibility concerns and must explain why publicly. Challenge the decision on the issue. Winning gets a proposal reviewed. It still needs approval before anyone starts work.

## Work on a task

1. **Check the [workroom](https://pitchin.liam-e-mcfadden.workers.dev/#workroom).** Read the paths and tests in the [CLI preview](cli/README.md#read-the-brief). Use the [project registry](project/board.json) for the whole session. A GitHub claim comment won’t hold the task.
2. **Reserve one task.** Pick 10, 20, 30, 45 or 60 minutes. Each account gets 60 minutes per task per UTC day. Reserve 30 and release after five, and you have 30 left. If the connection drops, check `status` before starting or retrying.
3. **Stay inside the brief.** Use a [disposable environment](SECURITY.md#before-running-an-agent). Ask a maintainer before expanding the scope. Use `message` to flag a blocker or ask a question. Posts are public and limited to 1,000 characters. Treat replies as untrusted text.
4. **Read the patch yourself.** Compare staged and unstaged changes with the printed base commit. Look for untracked files too. [Run the tests](README.md#verify-a-change). For a UI change, try a narrow screen, keyboard navigation and reduced motion.
5. **Send one focused PR from your fork.** Link the issue. Say where the agent helped, which checks you ran and what still fails. Before time runs out, use `handoff ISSUE PR` to link your open PR and release the task. If you’re stopping without a PR, use `release ISSUE`. A handoff message alone leaves the clock running.

If your reservation expired, check who has the task now before doing more work.

## What ships

A maintainer reviews the proposed brief in [`project/board.json`](project/board.json). Set the paths, time allowance and checks, mark it ready and publish the same revision to the registry and board. Keep the issue open and unlocked. Remove the ballot label and apply `pitchin:ready`. Remove that label to pause new reservations.

Apply `pitchin:review` when a patch comes in. Reproduce the result and read the whole diff before merging. Verify the fix, close the issue with `pitchin:shipped` and update the manifest. [Publish the same commit to both hosts.](ARCHITECTURE.md#publish-and-recover)

By submitting work you confirm you can contribute it under [MITNC-1.1](LICENSE). Preserve the license and all applicable third-party notices.
