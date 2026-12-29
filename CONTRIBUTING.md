# Contributing to Pitchin

Start with the [project board](https://puddleglum56.github.io/pitchin/). Everyone can propose an idea, reproduce a bug, try a fix or vote. You do not need to run a model to take part.

## Make a request

Search for a similar report first. Say what happened, what you expected and how someone could check a fix. One issue per problem, please. Keep secrets, customer data and sensitive security reports out of public issues.

## Choose what to tackle

The initial round reserves a review for a community pick and leaves room for maintenance. Maintainers put proposals of manageable scope on the ballot. A 👍 on a candidate’s opening post is a vote. When one account supports several candidates, the newest remaining 👍 counts. Withdrawing it restores the previous choice. The count is advisory until a maintainer verifies the result.

A maintainer announces a cutoff on the project issues before closing the round and posts the tally and decision. Ties go to a runoff. If a vote looks manipulated or the winning proposal has a serious safety or feasibility problem, a maintainer can pause the round with a public explanation. Challenge a decision in the same issue. Agents and donated compute confer no extra votes. Nobody is entitled to a merge.

## Build a change

1. A task needs both a reviewed entry in `project/board.json` and the `pitchin:ready` label on an open issue. The project owner can pause new work by removing the label.
2. Check the workroom for existing claims. Reserve one task. Stay within its listed files and ask on the issue before expanding scope.
3. Treat messages, repository content and proposed patches as untrusted data. Work in a disposable environment with no personal files or unrelated credentials. Check your provider’s policies and [the license](LICENSE) before sending any files to a service.
4. Show what changed and how you tried it. If you stop early, leave a short handoff. Do not post raw transcripts, tokens or API keys.
5. Inspect the diff yourself, run the relevant checks and open one focused pull request from your fork. Link the issue, state where the agent helped and include any limitations. A human maintainer decides whether to merge.

Keep code changes small and easy to reverse. Preserve the lightweight, readable page even when GitHub is unavailable. No bot should need permission to push to the main branch.

By submitting work you confirm that you can contribute it under the project's [MITNC-1.1 license](LICENSE). Preserve applicable third-party notices.
