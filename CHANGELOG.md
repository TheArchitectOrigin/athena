# Changelog

Each release's section becomes its notes on GitHub. Merging a new version
into `main` publishes it (`.github/workflows/release.yml`).

## 1.6.0

Sources: every service Athena reads from or uses is now a source, one
folder each, and sources are the way to extend Athena. You can see what
came from each one, choose which service does each job, and decide for
every account whether a write waits for you. You can bring your notes from
seven other apps, Settings is regrouped, and Ask costs less per message.

### When you update

- Nothing to do. Twelve migrations apply on the deploy, 0098 to 0109. Each
  only adds, or copies a value to its new place, and each is safe to run
  twice.
- Saved keys move by themselves: an ElevenLabs connection, a map key and a
  TMDB key now live with their source (Settings → Services). They stay
  sealed as they were.
- Each account's write switches that were on become **Ask me first**, and
  those that were off stay off.
- Some settings have moved. Days, Check-ins, To do, Drafts and Recipes are
  under Settings → Features, Maps and artwork is under Services, Let Ask
  read transactions is under Ask, and About is now About Athena. Their
  addresses haven't changed, and ⌘K finds any of them by name.
- Ask loads its less-used tools only when it needs them, through Claude's
  tool search. If your AI provider refuses tool search, Ask loads every tool
  as before and says so once in the function log.

### What's new

- **Sources:** 149 services each have a folder of their own: accounts,
  banks, parcel carriers, AI providers, voices, maps, players, video calls,
  file shares and receipt senders. `npm run new:source` starts one, and the
  tests say what's missing. Official logos show for 109 of them.
- **What came from here:** Athena records which source made each note,
  event, to-do, order and the rest, which account it came through, and how
  it arrived (a sync, an import, an email, Ask, a flow and so on). A
  source's or an account's page says what it brought in, with a chip per
  kind and the newest items. An item's sheet says where it came from, such
  as "From Gmail · email". The `where_from` MCP tool and three API routes
  answer the same questions. For items saved before this release, it's
  filled in only where the source is certain.
- **Bring your notes:** import from Obsidian, Apple Notes, Notion, Evernote,
  Google Keep, Bear and Day One. The export is read on your device: notes
  keep their folders, tags, dates and links between them, and their pictures
  and PDFs come too unless you switch that off. Importing a newer export
  adds only what's new, and a note you deleted stays deleted. Day One
  entries show on the day you wrote them.
- **Off, Ask me first or Allow** for each kind of write each account has:
  email drafts, replies to invitations, adding or moving events, new
  documents. Ask me first is the default. Allow makes the change as soon as
  you ask, with a receipt and Undo. An email is only ever saved to Drafts:
  you send it yourself.
- **Settings → Services** chooses which source does each job: listening,
  speaking, maps, place search, web search and exchange rates, with a
  backup for when it can't. Setting up a source offers it in one tap.
- **AI providers:** Netlify AI Gateway is built in. Anthropic, OpenAI,
  Gemini, Meta, OpenRouter and Ollama each take their own key or address,
  and a model runs on its maker's own key when you've saved one. AI models
  shows where each model comes from.
- **Notifications from your sources:** Settings → Notifications has a
  switch for each source with notifications of its own, and a group for
  notifications from any bank or mailbox you connect. Due soon covers every
  Life admin renewal, with Notify me on each.
- **The United States:** Athena knows the US as it knows the UK: miles and
  Fahrenheit, ZIP codes, the week starting on Sunday, US carriers and
  words for renewals and paperwork. Add an account lists your country's
  services first.
- **Settings in groups:** About you, Features, Appearance and Notifications,
  then Your data, AI, Your sources, and API keys and About Athena. Features
  lists the settings for Days, Check-ins, To do, Drafts and Recipes.
- **Notes:** A View menu sorts the list by edited, created or title, groups
  it by day, folder, type, source or tag, and filters it by type or recent
  edits. Right-click a note, or long-press it on a phone, for its menu. On a
  computer, Shift-click and Cmd- or Ctrl-click pick several notes to move,
  archive or delete together, or to drag onto a folder.
- **Settings → Tags** lists your tags as a tree with counts. Rename or merge
  a tag on every note, remove it, or give it a colour, which its chips and
  the tags under it take.
- **Ask costs less:** A plain request like "add milk to my groceries" goes
  first to a short loop on your everyday model, about $0.001 instead of
  about $0.09, and hands over to full Ask when it needs more. Full Ask reuses
  its cached instructions between messages and loads less-used tools only
  when it needs them, about 13k tokens a call instead of 34k. Adding
  something that's already there says so, instead of "I couldn't find
  anything about that."
- **An order in several parcels stays one purchase.** Athena keeps every
  tracking number the order has had, matches a carrier's email to it by
  any of them, and folds a purchase it started from a carrier's email into
  the shop's order.
- **A failed collection run says why.** Details under each "Didn't run"
  shows where it stopped and the error, with a Copy button.
- **File imports** all go through one route, `/api/import/:source`, with each
  format's reader in its source's folder.

### Fixes

- Check for updates in Settings → About Athena reaches GitHub; the site's
  content security policy blocked it.
- Archiving or deleting the note open beside the list closes it, instead of
  leaving it stuck there.
- The plus on an order's Add tracking button is its normal size.
- More than 200 notes changed at once, as in a big import, all reach your
  other devices. Before, only some of them did.
- A segmented control's chosen option shows in dark mode, and the draft
  sheet's fifth app fits on a phone.
- List page headers on a computer stay put without a pale box over the
  background.

### For contributors

- Imports use `#lib/…`, `#sources/…` and the other `#` paths from
  `package.json` instead of climbing folders, and a test says so when one
  climbs two or more.
- Issue forms for requesting a source and for one-line additions (a carrier,
  a receipt sender, a link rule), and a pull request template for a new
  source (`?template=new_source.md`).

## 1.5.0

Notes grow up: blocks from a / menu, folders with a navigator, and flows that
file new notes for you. The grocery list learns what you buy and how you walk
your shop.

### When you update

- Nothing to do. Two migrations apply on the deploy: 0096 (what the grocery
  list remembers) and 0097 (folders for notes). Both only add.
- Flows that start on "You tag a note" work as before. The new "A note is
  added" trigger is separate.

### What's new

- Notes have a / menu, and a + button on a phone: headings, lists, callouts,
  toggles, dividers, code and tables. Callouts and toggles are written the way
  Obsidian writes them, so the Markdown export opens there as it looks here.
  A handle beside each block moves it or turns it into another kind. `[[`
  links a note, or makes a new one.
- A line in a note becomes a to-do when you ask (Add to To do, in the / menu
  or the block menu). Ticking it in either place ticks both.
- Folders for notes, three deep. Move to in a note's menu files it, the folder
  shows as a chip at the top of the note, and on a computer you can drag a
  note onto a folder. Deleting a folder moves what it held up a level; no note
  is deleted. Ask and the Claude connector can file notes and list folders,
  and the Obsidian export writes notes into matching folders.
- On a wide screen Notes has a column of All notes, folders and tags, with
  counts. Tags nest on "/" (work/clients sits under work), and Untagged lists
  notes with none. On a phone the same list sits above your notes. Days in the
  list fold.
- File notes here… in a folder's menu files new notes into it as they arrive:
  notes from meetings or another source, notes with a tag, or notes about a
  topic you name. It's a flow you can change in Flows.
- Flows have a new trigger, A note is added, which starts for any new note and
  can be narrowed to one source. A Check can now ask whether something is
  about a topic: AI decides, using Jev through Netlify AI Gateway, and the run
  says how sure it was. A new File a note step puts a note in a folder.
- Done shopping keeps the ticked lines as a shop, with Undo, instead of
  deleting them. From your shops the grocery list offers the usuals that are
  due, puts aisles in the order you walk them, and has a shopping mode with
  large lines and the screen kept on. Copy or share what's left to buy. The
  list shows in To do under Errands, and Ask and the Claude connector can read
  it and add to it. Settings → Recipes turns usuals off or forgets past shops.

### Fixes

- Back and forward between folders, tags and Untagged move the list with the
  address.
- A note's … button stays on its first row however many chips it has.

## 1.4.0

A guided first setup, Inbox buttons that say what they do, and a round of
security hardening. Read "When you update" first: every API key has to be
made again.

### When you update

- **API keys stop working.** Keys are now kept as an HMAC under
  `ATHENA_DATA_KEY`, and older ones are refused. Make new ones in Settings →
  API keys for Shortcuts, the browser extension, the Claude connector and
  Raycast. A copy without `ATHENA_DATA_KEY` accepts only the master token.
  Old capture keys are removed (migration 0094).
- **Everyone is signed out once.** A session now depends on `SITE_PASSWORD`
  and `SESSION_SECRET`, so changing either later signs every browser out.
  Reconnect each device with your access token. Sign-out is a button only
  (POST), and clears the site's data on that device.
- **Keep secrets to Production.** In Netlify, set `MCP_BEARER_TOKEN`,
  `SITE_PASSWORD`, `SESSION_SECRET`, `CONNECTOR_ENCRYPTION_KEY` and
  `ATHENA_DATA_KEY` (and any `_PREVIOUS` key) to the Production context only.
  A deploy preview or branch deploy that can see one of them stops its build,
  including the preview of the update's own pull request.
  `ATHENA_ALLOW_PREVIEW_SECRETS=1` lets a context build anyway.
- **Workflows are yours to copy.** An update no longer changes
  `.github/workflows` or `.github/actions`, and the update pull request lists
  the ones a release changes. This release changes all four workflows, which
  now pin each Action to a commit: copy them across from the release. The
  `ATHENA_UPDATE_TOKEN` secret isn't used any more, and you can delete it.
- **Account sign-ins are re-sealed.** Within about five minutes of the
  deploy, the encrypt-data function moves saved account credentials to their
  new format; its log says when that's done. An account it can't open reads as
  signed out: sign it in again, or set `CONNECTOR_ENCRYPTION_KEY_PREVIOUS` to
  the key it was saved under.
- **Notifications:** if a device stops getting them, turn them off and on
  again on that device.
- **Framing:** Athena can be shown in a frame only on its own site, under a
  Content-Security-Policy that allows only its own scripts. If you added
  embeds or edited `netlify.toml`, check them.

### What's new

- A new copy opens a guided setup after the site password: check the site's
  settings (it makes `ATHENA_DATA_KEY` for you and waits for the redeploy),
  connect this device, your name, your first sources, your phone. A copy in
  use doesn't see it. If a finished copy loses a required setting, a Fix it
  prompt opens the check.
- Inbox: each card's button says what accepting does: Add to Purchases, Add to
  Trips, Add to Events, Add to To do, Remember, Log catch-up. A find about
  something you already have updates it, and says so: Update status for an
  order already in Purchases ("Moves your order in Purchases from dispatched
  to delivered"), Update booking, or Replace for a detail with a new value.
  An appointment from email shows its time on the card.
- Links in Ask's answers show the site they go to after their label.
- Removing an account signs it out at Google, Trakt, Reddit and Strava, and
  changing an account's address clears its sign-in.
- Note history keeps your own versions apart from other programs' edits, so
  an agent's changes don't push yours out.
- `CONNECTOR_ENCRYPTION_KEY_PREVIOUS` lets you rotate the connector key: set
  the old key there and the new one in `CONNECTOR_ENCRYPTION_KEY`.

### Safer runs

- A run fetches only the links you typed or chose, or a saved item's own
  link; a Team run also opens its search results. A link a model writes gets
  no preview. Keeping a recipe from a link waits for your Go.
- Text from imported skills and assistants, search results, the day's block
  and past chats is checked for instructions aimed at Athena. Text the check
  couldn't score is treated as unchecked, so an unattended run holds more of
  its changes for your Go.
- `/mcp` and unknown callers are rate-limited, each capture key saves at most
  200 things a day, and requests from other sites are refused (browser
  extensions excepted).
- Health and money stay out of metrics, PDF text extraction stops at 200 pages
  or 10 seconds, and map tiles and account answers are capped as they arrive.
- Team events' details are encrypted at rest, and the Community catalogue's
  index can be checked against a signature.
- MCP tools take dates as ISO 8601 text.

## 1.3.0

Community, themes, and documentation on a site of its own.

- Community is a directory of assistants, skills, flows, check-in questions,
  templates and themes that other people have shared, each read by a
  maintainer before it's listed. Open it from the Library, read everything an
  item would add and what it can reach, then choose Add. Nothing runs until
  you switch it on, and an update waits until you take it. While Check the
  Community catalogue is on (Settings → Ask), Athena reads the list at most
  once a day. `ATHENA_CATALOGUE_URL` points Athena at another catalogue, or at
  none.
- Share a flow, a set of check-in questions, a note template or a theme as a
  file, as you can an assistant, and send it to Community from a public GitHub
  repository of yours.
- Themes: Settings → Appearance has built-in themes, and you can make your
  own, with colours for light and dark, corners, spacing and a text size. Your
  own font and text size stay as you set them, whatever the theme.
- Check-in questions can come from Community, and written answers go to that
  day's journal. A day's journal can start from a note template.
- Health has a Wellness tab: your check-in answers over time, with mood,
  energy, rest and stress as a coloured dot for each day, week or month.
- A Calendar collection syncs your upcoming events every hour without AI, so
  a busy calendar doesn't spend credits. It takes over the events a Meetings
  collection synced.
- Inbox: a card groups only finds that are the same, and Add to calendar
  takes the whole card. You can ignore emails like one in front of you, from
  that address or its whole domain, and the rule goes into that account's
  email rules.
- Home keeps to what the next few hours need: the greeting, Ask, one "Waiting
  for you" card, the Inbox and what's due, a meeting to prepare for, the
  briefing and your to-dos.
- Ask: a request, such as "Remind me tomorrow at 8 to call Sam", starts
  without a search of your notes; a question still gets one. Under a reply
  that did something, Athena leaves out the "Couldn't search" line and the list
  of past conversations, since neither went into it.
- A run opens only the links you typed or approved, or a saved item's own
  link. A tracker link the model chose waits for your approval.
- A Raycast extension, in its own repository
  ([athena-raycast](https://github.com/matthojo/athena-raycast)), adds,
  searches and ticks things off from the keyboard. Saves from it are marked as
  coming from Raycast.
- The documentation is on the Community site, at
  https://athena-community.netlify.app/docs/, rewritten and checked against
  the code: getting started, a guide to every part of Athena, running your
  copy, reference, architecture and the security model. README and SECURITY.md
  are shorter and link there.
- Claude routines for collection are removed, with the agent specs and the
  `register-collection-agent` skill. Collections inside Athena do this job. If
  you registered one as a routine on claude.ai, turn it off there.

## 1.2.0

To-dos with a description, steps, links and a priority.

- Open a to-do and it's a page of its own. Under the title, tap the date,
  person, priority, area or where to change it; the date opens a calendar.
  The description takes Markdown and @ links to people, notes and anything
  else in Athena.
- Steps are a checklist inside a to-do. Return starts the next step, a pasted
  list adds a step for each line, and you can drag a step or press Alt+↑/↓
  to move it. When every step is ticked, Athena offers to mark the to-do
  done.
- Paste an address and the link takes the page's title, or search Athena to
  link a person, note or saved item. Links to things in Athena show in the
  graph.
- Priority is none, low, medium or high. Of the to-dos due on the same day,
  higher priority ones come first. Each row shows its priority, how many
  steps are done and whether it has links or a description.
- Quick add reads a date at the end of the line and a priority anywhere, so
  "Renew the passport by Friday !high" is due Friday and high priority. It
  shows what it found before adding, and Keep as typed adds the line as you
  wrote it.
- Ask, Team assistants and flows can give a to-do a description, steps,
  links and a priority, and tick or change a single step. Collections add
  steps only when the source lists the parts of one task. Each action item
  from a meeting is still its own to-do.
- Deleting a to-do for good now also removes its links in the graph.

## 1.1.0

Flows, and Team assistants you can share.

- Flows: a trigger, then steps. A flow starts on a schedule, when something
  arrives, before an event or a date, or when you tap Run now. Its steps look
  things up, add to Athena, ask you, wait or tell you, and a check can send it
  down one of two paths. Make one under Flows → New, by saying "whenever…" in
  Ask, or take one Athena suggests from your habits.
- Adding a reminder, a to-do or a line on a list runs on its own. Anything
  else, including drafting an email or a message, waits for your Go, and
  Athena never sends a draft. A flow's changes show in What Ask did as
  "Flow: <name>", and Settings → Notifications has a switch for Flows.
- Team assistants run flows. Athena turns each assistant's triggers into
  flows it runs on the first reminders pass after you update, and its runs
  and cards look as before. Let an assistant run one of your flows and it can
  add steps that work something out, like looking online for a better price.
  Pausing an assistant stops every flow it runs. If a run fails before doing
  anything, Athena tries it once more.
- Share an assistant as a file, and import one someone shared. Athena takes
  out links into your Athena and flags anything that looks like your own
  people, addresses or numbers. The download waits until you edit each one
  out or mark it fine. An imported assistant joins paused and asks before
  every change until you tick what it may do on its own.
- Work sync reads GitHub replies it used to reject, including a search with
  no results. When it can't read one, the error names the reply's fields
  but not their values.

## 1.0.0

The first public release.

- Notes, people, to-dos, projects, places, events, reminders, goals, habits,
  saved links, recipes, and things to watch and read, linked to each other.
- Ask: answers from your notes and connected accounts with checked sources,
  and instructions it carries out with Undo.
- Days, collections from Gmail, Calendar, Outlook, Granola, Linear, Slack,
  GitHub, Notion and any MCP server, Team assistants, the morning briefing,
  push reminders, voice and Talk.
- Encryption at rest, with health, location, money and home figures sealed
  apart (`SECURITY.md`).
- A Deploy to Netlify button, and updates through a weekly pull request in
  your own copy (README, "Updating").
- Settings → About shows your version, checks for a newer one, and lists
  the details to copy into a bug report.
