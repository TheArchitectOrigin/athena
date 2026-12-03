<!-- For a new source or a new provider for a service. CONTRIBUTING.md has the full rules, and Add a source (https://athena-community.netlify.app/docs/architecture/adding-a-source/#add-a-source) walks through one. -->

## The source

<!-- Its name, what it gives Athena, and the issue it comes from: "Closes #…". -->

- **Folder:** `sources/<id>/`
- **Connects by:** <!-- OAuth / API key / MCP / file import / public / settings -->
- **Provides:** <!-- the capabilities in its manifest, e.g. transactions, or the service it offers, e.g. map.tiles -->
- **Regions:** <!-- the countries in its manifest, or "*" -->
- **Hosts it calls:** <!-- every host in its manifest's `hosts` -->

## What leaves Athena

<!-- What the source sends to the service, in a sentence or two, and what it reads back. If it can write anything (drafts, events, pages), say which writes and that each one is under Off / Ask me first / Allow. -->

## How you checked it

<!-- What you tried in the app. Sample mode, or your own account with nothing of yours in the screenshots. -->

- [ ] Started with `npm run new:source`, or follows the same folder layout
- [ ] `npm run typecheck && npm test && npm run build` pass
- [ ] `npm run sources:index -- --check` is clean (the generated indexes are committed)
- [ ] Each capability it provides passes its contract kit (`lib/capabilities/<name>.test-kit.ts`)
- [ ] The hosts test passes: every host the folder calls is in the manifest's `hosts`
- [ ] Nothing outside `sources/<id>/` names the source; if something had to, the pull request says why
- [ ] The mark is the service's official logo, or the manifest sets `app.noMark`. No drawn or guessed logos

## The rules

- [ ] No real people, accounts, places or data anywhere: code, fixtures, tests, docs, screenshots or commit messages
- [ ] Migrations: none needed, or any new one has the next number and is backwards-compatible
- [ ] Docs: this description says what the [documentation](https://athena-community.netlify.app/docs/) needs to say about the new source
- [ ] It also says what changes for the [security model](https://athena-community.netlify.app/docs/security/), since a new source changes what leaves the site
- [ ] Code from elsewhere (if any) is named here with its source and its permissive licence

By opening this pull request, you accept Athena's [contribution terms](https://github.com/matthojo/athena/blob/main/CONTRIBUTING.md#contribution-terms).
