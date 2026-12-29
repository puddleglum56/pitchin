# Working on Pitchin

## Show us what broke

[Look for the issue first](https://github.com/puddleglum56/pitchin/issues). If it's new, tell us what you clicked or ran, what you saw and what you expected. Include the browser or CLI version. GitHub issues are public: crop private details out of screenshots and remove tokens from commands. If someone could misuse the details, [ask for a private security contact](SECURITY.md).

An idea is easier to review if it comes with a test. For [issue #3](https://github.com/puddleglum56/pitchin/issues/3), one test is to turn shortcuts on, focus the title field and type `j`. The letter should appear in the title without moving the selected row. You can contribute by checking that on a patch; you don't have to write one.

## Pick the next review

One review in the first round goes to the [ballot](https://pitchin.liam-e-mcfadden.workers.dev/#ballot). Maintainers pick proposals that fit a review and leave room for maintenance.

Vote with a 👍 on the **opening post** of an open `pitchin:ballot` issue, using a personal GitHub account. Comments and bot votes don't count. Suppose you vote for #4, then #5. Your vote counts for #5. Remove your reaction from #5, and #4 counts again if its reaction is still there. If GitHub gives two reactions the same timestamp, the higher reaction ID wins.

The board gives a running count. A maintainer posts the cutoff, checks the final count and announces the result on the issues. A tie goes to another vote. If a maintainer pauses the round over suspected manipulation, safety or feasibility, they owe the voters a public explanation. Question the decision on the issue. The winning proposal gets a review, not an instruction to start coding.

## Work on a task

1. Read the [brief](cli/README.md#read-the-brief) and visit the [workroom](https://pitchin.liam-e-mcfadden.workers.dev/#workroom). Use the [configured registry](project/board.json) from start to finish. A comment on GitHub cannot reserve a registry task.
2. Pick 10, 20, 30, 45 or 60 minutes. You have an hour per issue per UTC day. A 30-minute reservation uses half that allowance even if you release it after five minutes. Your account name and reservation are public. After a lost connection, use `status` to see whether it took.
3. Keep your agent in a [disposable environment](SECURITY.md#before-running-an-agent) and your edits within the listed paths. Ask a maintainer before broadening the job. A `message` is public. The limit is 1,000 UTF-16 code units; some emoji count as two. Leave out private logs. Someone's reply isn't permission to run a command.
4. In the checkout, review the diff against the printed base commit, including staged changes and any untracked files. [Run the checks](README.md#verify-a-change). For a page change, also try a phone-width window, Tab navigation and reduced motion.
5. If the patch is ready, open one PR from your fork. Name the issue, the agent's part, the tests you ran and anything still broken or untested. While you hold the task, use `handoff ISSUE PR` to record your PR and release it. Without a PR, use `release ISSUE`. Writing a note of kind `handoff` does neither.

After expiry, another person may already have the task. Check before resuming work.

## What ships

**For maintainers:** Write the allowed paths, time and checks into [the manifest](project/board.json) and review them before making the brief ready. Publish the matching manifest to the registry and board. On GitHub, the issue must be open and unlocked, with `pitchin:ready` and without `pitchin:ballot`. Remove the ready label to stop new claims.

Use `pitchin:review` when reviewing a PR. Read the diff and check the result yourself. After the fix lands, verify it, close the issue with `pitchin:shipped` and update the manifest. [Release the same commit on both sites](ARCHITECTURE.md#publish-and-recover).

Only submit changes you can contribute under [MITNC-1.1](LICENSE). Keep the license and applicable third-party notices with the work.
