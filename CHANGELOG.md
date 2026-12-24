# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Changed

- Board: the first load sends about 216 KB less JavaScript (555 KB to about 339 KB, compressed). The Board no longer loads the form validation library or a browser copy of Node's crypto module, which came in with the fit card's polling settings.
- Feed: Ashby boards can be read again. Ashby's public API stopped accepting the two queries the app sent, so every Ashby source failed its check and an Ashby link could not be read on intake. The board reader now also takes the work mode from Ashby's own field and the pay from a plain range.
- Feed: the status tabs and the List / Map switch use the same look as every other switch in the app, a tinted track with the chosen item raised on it. Map pins deepen their shadow on hover and no longer grow.
- Controls: pressing a button, toggle, tab, menu item or filter chip moves it down 1px and no longer shrinks it. Cards on the Feed and Companies no longer lift on hover; they deepen their shadow only. The Feed's List and Map tabs are a rounded strip with rounded tabs.

### Security

- Assistant: it now asks before every write. When it wants to add a document version or file a message, the panel shows what would be added and where, with Allow and Don't allow, and nothing is written until you choose. Before, text inside a job post, feed item or filed message could steer the assistant into writing without being asked. The message box waits for your answer, and a new write tool is held back the same way by default.

### Added

- Feed: keyword search. With a JSearch key set (`JSEARCH_API_KEY`), Feed → Sources → Add source can save a search such as "product designer in Toronto" with a country and an optional remote filter. It is checked once a day, and its roles show on Feed with a fit score and "via JSearch".
- Feed: sources beyond tracked companies. Feed → Sources adds an RSS or Atom feed, a Remotive category or a Remote OK tag. Their roles show on Feed with a fit score, "via Remotive" or "via Remote OK" and a link to the posting on that site; a role that also comes from a tracked company shows once with "Also on 1 source". These roles expire 30 days after they first appear unless saved or dismissed.
- Assistant: a chat panel on the right of every screen, opened from the rail button under Search (a sheet on narrower screens, a topbar button on phones). It answers from your own jobs, profile, feed and messages with the same tools as the MCP endpoint, knows the job on screen, and can add a document version or file a message; it never sends, deletes or moves anything. Each message costs 1 credit, up to 100 a day, refunded if the model fails. The thread lasts until the tab reloads. `AI_PROVIDER=fake` answers with a demo model.
- Feed: a job opens as a side overlay (the default), a pop-up or full screen, picked with the three-icon "Detail view mode" switcher in the panel's header or "View as" in its More menu. The side overlay docks right without dimming the page, so the list behind stays usable and another card switches the job. The pop-up is centred and modal. Full screen has its own address, `/feed/<id>`, so reload and Back work, and Close returns to the list. The choice is kept on this device for the next job. Phones keep the full-height sheet.
- Feed: the job panel shows the posting in the sections it names itself, such as what you will do, what they look for, nice to have and benefits, each under its own heading with an icon tile. Headings come from the posting's markdown headings, bold lines or a "Title:" line; nothing is rewritten. A posting with no headings stays one Posting section. A long company summary is clamped to three lines with Show more, and a new "The workplace" section holds the location, the headquarters and the link to the company profile. The demo's Fleet and Patient App roles carry a full invented posting.
- Debrief: after an interview, fill a short quick form, paste notes, or push a `-debrief-` file through the command line. Jobsmith turns it into suggestions (the questions asked and their bank marks, follow-ups, stage notes, a move to the next stage); accept, reject or edit each one, then Apply writes them in one go. A past interview's stage sheet links to its debrief, and the Prep tab lists one row per interview held. Decided suggestions are not proposed again.
- Reports: each stage shows the share of jobs that moved on from it, and the weakest step is named once it has three jobs. The stage report can be split by source (Link, Pasted text, Added by hand, Feed). Set a weekly goal for applications to see a goal line on the chart and which weeks met it, and pick a week to see the jobs applied to in it. The demo copy's jobs now come from all four sources.
- AI from your own model server: `AI_PROVIDER=openai-compatible` with `AI_BASE_URL` (and `AI_MODEL`) sends intake, fit scoring, resume reading and the generated documents to any server with an OpenAI-style API, such as llama-server on a machine on your network, instead of a cloud provider. A server that is off fails within two seconds and intake asks for the company and role by hand. The privacy page names "the operator's model server" as the processor.
- Companies cards open with a tinted cover band, a big logo and icon lines for industry, location and size. A job's page has a bigger title, chips for location, work mode, pay and the current stage, and section heads with tinted icon tiles. Both grow with the Spacious style.
- Style and Accent colour in the account menu, next to Theme: Compact (today's look) or Spacious (bigger type and more room), and a Black, Orange or Blue accent for filled buttons, the selected tab and the current stage. The choice is kept on this device and applied before the page paints.
- Feed: a Map layout beside the list, with a pin per city and a row of places (each city, Remote, No mapped place) that narrows the list. Cities come from a built-in list, so nothing is geocoded; the map tiles are OpenFreeMap's, loaded by your browser.
- Feed: role cards show the company logo, a line with the company and its summary, and chips for work mode, place, pay, size and industry; the whole card opens the job. The job panel gets a large logo header, the same chips and a "The company" section. The Feed's tabs are square boxes, with a List and Map switch.
- Companies: the Reviews tab shows a saved review summary for the company (what people who work there say, a rating out of 5, where it came from and when), and its empty state when there is none. Jobsmith never fetches reviews. Merging companies keeps the target's summary, or takes the source's when the target has none. The demo's Acme Robotics, Lumen Health and Northwind Labs have invented summaries.
- Me: a page for your profile at `/me`, with tabs for Profile, Skills and Strengths and gaps. Edit the header, About, Experience, Skills and Education in place, or use Fill from resume to see proposed sections from your saved resume and accept, change or skip each one before anything is kept. The resume itself is never changed.
- Me: strengths and gaps are worked out from what you already have, with no model call and nothing stored. Prep confidence by section with a drill link for the two weakest, how many saved postings name each of your skills, and the gaps from your five most recent fit scores.
- Me: a Me item in the sidebar after Library (in the More sheet on a phone), the profile in `get_profile` for Claude, and in the account export (now version 7). The demo copy starts as a made-up designer with a filled profile, a few marked prep questions and postings that name her skills.
- Say it out loud: speaking practice for interviews, off by default and turned on in Settings. A speaking sheet on a job's Prep tab (words with their stress, phrases, fixes) and your question banks become six pages: Listen, Words, Phrases, Fixes, Sentences and Long answers, each as a list or one item at a time. Hear a line in the browser's voice, record a take, play it back and tick the clean ones; takes stay in the browser and are gone when you leave. It opens from Library, a job's Prep tab and search, Close returns to where you came from, the ticks are in the account export (version 6), and the demo copy has a sheet on one job.
- Reports: a dashboard of six report cards (how far jobs got, applications per week, who replied, days in each stage, where jobs closed, by company) under four totals. Each card opens its own page with more detail and controls: pick a stage to see the jobs behind its number, switch a chart to a table, group by week or month, sort companies. Every control is a link, so a view can be bookmarked and the time window travels with you.
- Communications: a job's emails, LinkedIn messages and call notes on a new tab, grouped into threads with the newest first. Add, edit and delete messages by hand, or ask Claude to file one through the bridge (`add_message`, with `list_messages` to read them back); the same mail filed twice shows once. A sent message draft is filed as a sent message, messages are in the account export, and the demo copy has threads on two jobs.
- Company notes: a company's profile has a Notes tab where you write and read your own notes on it, in place. Cmd/Ctrl+Enter saves. The notes are the same ones the Edit company form holds.
- Search: a search button at the top of the rail and in the phone top bar, or Cmd/Ctrl+K, opens a popup that finds your jobs, companies and the app's pages. Arrow keys move through the results and Enter opens one.
- Table and Calendar views of your jobs beside the Board, with a switch between them. The Table sorts by any column; the Calendar shows calls and next actions by month or week.
- Companies show a logo and a short description, both set in Edit company (PNG, JPG or WebP up to 1 MB, stored with your other files). A company's name opens its profile: overview, open roles and your jobs there, people, and research.
- The demo copy shows sample logos for Acme Robotics, Lumen Health and Northwind Labs, so the Companies page, a company's profile, the Feed and the jobs Table show what an uploaded logo looks like. The other demo companies keep their initials. An upload still replaces a sample logo. Those three companies also have notes, research, at least two people and tracked open roles, so their profiles show every tab filled in.
- A floating side panel and a person avatar with an initials fallback, the shared pieces for the Feed's job panel and the company profile.
- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.
- A first-run tour: seven short steps in a dialog, opened after the welcome page, the demo sign-in and first-run setup, and from Settings. Its last step opens Add job.
- A "What jobs are you after?" step on the welcome page when the resume is skipped, which saves titles, seniority, locations and work modes to Preferences.

### Changed
- Feed: every role card carries its company: a large logo tile beside a bigger role title, the company name on the line under it, and the company's summary on its own line, in every grouping and in the Map layout. A company group's header is now a smaller label with the count and the group menu, without the logo.
- Buttons, tabs, view switches, toggles, menu items, sidebar rows and the phone tab bar shrink slightly while pressed (to 97%, icon-only controls to 92%), and spring back on release. Off when the system asks for reduced motion.
- Every list row, card and table row shows its actions only on hover or keyboard focus, not at rest; on a touch screen a row with several actions has a More menu. The Table gains a last column with Move and Close (Reopen for a closed job).
- A company name links to its profile and a role title to its job on every screen, including Home, the Board, the Table, the job header, Feed, Reports and the Library.
- Every card and list row opens its item from a click anywhere on it, not only on its title: Home, the Board, the Table, the Feed, the Library, the Reports job lists and a job's document list.
- The Funnel page is now Reports. Its sections moved onto the report pages, the rail item is renamed, and the old `/funnel` address redirects to `/reports` with its window.
- The demo copy and `pnpm seed` now start with 14 fictional jobs at eight companies, covering every stage, with company descriptions, people, cover letters, CVs, research, prep documents and Feed roles for two tracked companies.

- The page column is centred in a wide window instead of sitting at the left edge.
- A company's profile shows its sections as tabs across the top instead of a list down the side.
- Company cards show industry and place on one line (the size is in the profile), research links sit beside "Your jobs", and tracked and untracked cards end on the same two lines, so the cards in a row are the same height.
- Feed rows no longer say "Remote" twice, and under a company heading they no longer repeat the company's name and logo.
- Every page shares one content width, so the right edge of the content no longer moves from page to page; the Board keeps the full width. Cards lift slightly on hover, and rail items, filter chips and panel section lists respond to a press. All motion is off when reduced motion is set.
- The Feed has view tabs with counts, quieter filters, one card per role with its company logo, and a job panel that opens over the list. Company names open the company profile.
- Grouped boxes such as Next action and the fit box are white with a hairline instead of a grey tint, so the app keeps three surface levels.
- The sign-up page's not-found screen has a heading and a landmark, and every page is scanned by axe in CI. The README, an accessibility statement, performance budgets (with a `perf` CI job) and a Firefox smoke project are new.
- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.

### Fixed

- On a job's Prep tab, the offline and install cards now sit at the end of the page. They appear only once the page has loaded, and above the question banks they pushed everything down by about 130 pixels, so a quick tap on Quick-fire, Prepare audio or Mark could land on the wrong spot.
- In Settings, the line above the voice fields stays once the voice list loads and says how many voices there are. It used to vanish, which pulled the fields and Delete all audio up by a line just as you might tap them.
- In Drill, a key pressed the moment a step appears (Space, the right arrow or a mark key) is no longer lost: the keyboard shortcuts are listening before the step is drawn.
- Write a new version of a fit brief now shows the new version when it is ready. A run that finished before the page reloaded was already marked done, so the page never refreshed and kept showing the old version until you reloaded it yourself.
- The Feed's job panel counts from the whole list on later pages: the 21st role reads "Job 21 of 40", not "Job 1 of 40".
- The Applications per week report says "last 26 weeks" (or months) in its heading when older bars are left out, so the total matches the bars.
- A message's other party is kept on one line in the brief for Claude, so a name with line breaks cannot add lines outside the message's fenced text.
- Clicking Record twice while the browser asks for the microphone no longer opens a second stream that kept the microphone on.
- Upload image in Edit company shows a focus ring when reached with the keyboard.
- CONTRIBUTING.md lists the four licenses the license check now allows (Python-2.0, CC-BY-4.0, Unlicense, Zlib), so the doc and the check agree again.
- Field errors in forms show in the error colour instead of the grey used for hints, and a rejected Add job form puts focus on the first field to fix.
- The Close job dialog keeps the job's name and reasons while it fades out, and no dialog flashes back to full opacity at the end of its fade.
- Add job lists Cancel before Add job, like every other dialog.
- Feed and Companies use the same title size and page padding as the other pages, so the title no longer shifts when you switch pages.
- The daily maintenance run no longer deletes accounts on a copy that is not hosted. Such a copy never verifies an email address, so the cleanup of unverified accounts removed the owner's own account once it was 8 days old. The cleanup now runs on hosted copies only.
- A Feed job left unscored by the daily scoring limit is offered again the next day, as intended. A scan that listed the job again used to reset the marker the retry read, so the job was never scored.
- Below 768px the account menu (sign out, theme) was unreachable because it lived only in the desktop rail. It now sits in the phone top bar beside the bell.
- The sign-up verification link no longer fails with "invalid token" on Node 24 (the Docker image) after a PDF resume has been read on the same server.
- `deploy/backup.sh` and `deploy/restore.sh` work on hosts where your user id is not 1000. They now stream the storage tarball through the container instead of sharing the `backups` folder with it, which failed with "Permission denied".
- A card dropped in the middle of an empty board column that had just opened under it now lands in that column. A quick drop used to go back to the column it came from without a message.
