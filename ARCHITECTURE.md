# How Pitchin is hosted

The first deployment needs one public GitHub repository. GitHub Pages serves HTML, CSS, JavaScript, DM Sans, Pitcheon and a small public board snapshot. GitHub owns sign-in, issue comments, reactions, branches and pull requests. Contributors run their coding agents on their own machines. There is no shared key pool, application database or always-on agent server.

## Read path

1. The build validates [the project manifest](project/board.json) and renders a complete work queue and ballot into the HTML. A visitor without JavaScript can follow issue links.
2. The client refreshes from GitHub’s public REST API after three minutes or on a manual refresh. It uses the repository endpoint and the first page of issues, then requests additional records for the approved tasks when needed. No browser credentials are sent to the API. Only the workroom polls while visible.
3. The client stores a compact public snapshot for this deployment. It preserves the last board if GitHub is unavailable. The CLI independently checks live state before a write. See [GitHub’s REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) before planning a busy event.

No arbitrary issue title or body becomes a task. Only records approved in the manifest are shown. The CLI reads a task brief from the installed, pinned code and checks it against the current manifest before a claim. The CLI reads comments for the [claim protocol](cli/README.md) and ignores free text. The browser and CLI share the pure reducers in [lib](lib/).

## Review and publish

New reports go into the GitHub inbox. A maintainer reviews the request, adds a task or proposal through a normal code change, and applies its corresponding label. Remove `pitchin:ready` to pause reservations. Apply `pitchin:review` during review. After verification, close the issue with `pitchin:shipped` and update the manifest as part of the next code change. A candidate needs a code change and the ready label before it can become a volunteer task.

The [workflow](.github/workflows/board.yml) checks pull requests using read-only repository permissions. Only main builds publish. The deployment job handles the Pages artifact and has no repository write permission. Revert a change through Git to roll back. The manual workflow entry point rebuilds the current snapshot.

## Limits and next steps

The first version is deliberately single-project. Public comments can be delayed, removed or edited. Reservations prevent most accidental overlap but offer no transactional guarantee. The reader refuses to make a decision from incomplete comment or reaction history. A maintainer can review raw records on GitHub if a thread reaches the pagination cap. Vote counts are provisional, use one GitHub account as one identity and do not establish unique humans.

If GitHub API traffic or claim conflicts become a bottleneck, keep the static site and add a GitHub App with verified webhook ingestion, a cached read model and transactional reservations. This can move the cost of reading the board off each visitor while retaining the existing public log and Git history. No such backend is running in this version.

## Performance and licenses

The build checks the combined compressed HTML, JavaScript, CSS, font, logo and mascot against a 90 KiB initial budget. It also caps compressed JavaScript at 18 KiB. These are transfer estimates for the static page. They exclude API responses, HTTP headers and the unfurl image. DM Sans is self-hosted and retains its SIL Open Font License in `assets/dm-sans.LICENSE.txt`. The project license is served at `LICENSE.txt`.
