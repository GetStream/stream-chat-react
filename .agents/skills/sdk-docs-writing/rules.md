# SDK docs rules

The rules for writing and reviewing the JavaScript (`stream-chat`) and React (`stream-chat-react`) docs in the getstream.io repo, under `content/docs`. Every rule has an ID. `sdk-docs-writing` follows them; `sdk-docs-review` checks against them by ID. A rule is stated here once and nowhere else.

These rules add to the repo's own `content/docs/AGENTS.md` (sidebar JSON, slugs, MDX tags, admonition types, image aliases, the no-em-dash rule). Read that file before the first edit. Where the two overlap, both apply.

"Martin" is Martin Cupela, who owns the React v15 docs. A date says when he set or restated the rule.

Paths in this file are relative to the workspace folder: the folder that holds the SDK checkouts side by side (`stream-chat-js`, `stream-chat-react`, their `-worktrees` folders). Take its absolute path from the session's brief. A docs session starts in a getstream.io worktree, which is outside the workspace folder, so the path can't be derived from the session's own folder. The getstream.io checkout is `../getstream.io` from the workspace folder, and docs worktrees are in `../getstream.io-worktrees/`.

## Sources and scope (S)

- **S1. The code is the source of truth.** Check every behaviour claim against the SDK source at the commit being documented: the function, its defaults, the tests that pin it. A spec, a ticket or a PR description says what was intended, not what shipped. When the spec and the code disagree, the docs follow the code, and the disagreement is reported to whoever started the work.
- **S2. Document merged changes now.** A change merged to the SDK's main branch is documented without waiting for its release (Martin, 2026-11-19). A change that isn't merged yet is documented only when the work names its PR; the docs PR then says it depends on that PR, and the samples are checked against the PR's head commit (K6).
- **S3. Describe the current behaviour only.** No history: no "now", "no longer", "new in", "used to", "since this change". Versions and migrations belong in the release guides.
- **S4. Stay in scope.** Change what the issue asks for, plus the text it makes wrong elsewhere (P4). Other problems you notice go in your report as proposals, not into the diff.
- **S5. Work in your own worktree.** Docs changes are made in a getstream.io worktree made for the issue, `../getstream.io-worktrees/<name>` on a `docs/<short-description>` branch. Its base is `main` for JavaScript docs and the current `v15-review-*` branch for React v15 docs (RX1). Create it after `git fetch origin`, from `origin/<base>` with `--no-track`: the main checkout may be on either branch, and its local branches lag behind `origin`. Every later comparison with the base (K3, K9) uses that same `origin/<base>` ref; any other ref, such as a stale local `main`, makes the checks report pages changed in commits you never touched. Never edit the main getstream.io checkout and never switch its branch: other sessions use it. The same holds for the main SDK checkouts: snippet tests (K8) go in a stream-chat-js worktree made for the issue.

## Where content goes (P)

- **P1. One explanation per topic.** Each concept is explained on one page, in one section. Every other mention links there instead of explaining it again, even briefly (Martin, 2026-11-25). Content the repo deliberately copies into several pages (`content/docs/AGENTS.md`, "Repeated content is duplicated, not shared") is a different case: keep every copy in step (K9).
- **P2. Pick the page by what the reader came for.** Getting started teaches a first setup. UI and Features pages explain how a part works and how to change it. State pages explain the `stream-chat` controllers and stores. Cookbooks are complete recipes. Component reference pages list props, types and defaults. Reference pages list hooks, CSS variables and entry points. Release guides cover versions and migrations.
- **P3. No stub pages.** A page exists when it has its content. No "coming soon" pages and no empty sections.
- **P4. Update what the change makes wrong.** Search the docs folder for the API names, CSS classes, defaults and behaviours the change touches, and fix every page they make stale, including screenshots (I3) and the upgrade guide when something breaks. Fix only pages whose docs belong to your base branch: a stale page that belongs to the other base (React v15 pages from a `main` worktree, JavaScript pages from a `v15-review-*` one) is reported, not edited.
- **P5. New pages go in the sidebar.** Add them to the sidebar JSON in `content/docs/_sidebars/`, following `content/docs/AGENTS.md`.

## Page and section structure (H)

- **H1. Purpose first.** Every page and section opens with what it is for and when the reader needs it. Mechanics come after. A useful pattern: "X runs during Y to decide Z".
- **H2. Titles say what the section explains.** "When the placeholder shows", not "Placeholder"; "Choosing where a channel or thread opens", not "Changing where it lands". A reader, or an agent scanning the TOC, finds the section by its title alone (Martin, 2026-11-25).
- **H3. No concept before its introduction.** Don't use a term, component or API before the page has introduced it, or link to where it is explained (Martin, 2026-11-24).
- **H4. Tables over caveats.** Several conditions, options or cases go in a table or a list that gives an overview at first glance, not in a paragraph of caveats.
- **H5. One meaning per column.** A table column holds one kind of value. A default value gets its own `Default` column; never mix it into a description column or a fuzzy column such as "When left out" (Martin, 2026-11-25). Reference prop tables use the columns `Prop | Type | Default | Description`.
- **H6. No backticks at the start of a heading.** The site's TOC drops a leading code span, so `## SectionNavigatorHeader`, not ``## `SectionNavigatorHeader` ``. Backticks later in a heading are fine, and removing them keeps the anchor (Martin, 2026-10-30).
- **H7. Example scenarios are boxed.** A scenario that illustrates a concept goes in an info admonition titled **Example**:

  ```md
  <Admonition type="info">

  **Example**

  The user types "des" in the sidebar search. …

  </Admonition>
  ```

  Use `<Admonition>`, not `:::info`, which renders as plain text. Don't start the box with "For example,". Don't box feature walk-throughs, code-sample intros or troubleshooting symptoms.

## Voice and sentences (V)

- **V1. Short sentences, one idea each.** Split "X, which does Y, and Z" into separate sentences. Enumerations go in a list. Order: what exists, how it's provided, how it's used (Martin rewrote a dense intro himself, 2026-11-24).
- **V2. Readers arrive cold.** A reader often lands on a section from a link. Each section names the objects it talks about again, and never relies on what the section before it said. Terms follow H3.
- **V3. No dangling references.** No elided subjects or pronouns that point back across sentences ("so yours applies", "which `prepare` replaced", "it" two sentences after its noun).
- **V4. No jargon nouns.** Don't turn verbs into nouns ("an open", "a resolve"). Write what happens: "a channel opened with `event`".
- **V5. Plain explanations with a concrete example.** Explain a flow with real-looking data and numbered steps saying who does what and when. No invented schemas, pseudo-DSL or diagrams with shorthand labels (u1, m0, txn).
- **V6. Explain a column, prop or option on first mention.** Say what it is for, not only its name. A first mention without context ("The same holds for `duplicateEntityPolicy`") is a finding (Martin, 2026-11-25).
- **V7. Finish every sentence.** A sentence such as "… lists when." that drops its object is rewritten in full.
- **V8. One term per thing.** Once a page calls something "actions", it says "actions" everywhere, including the reference tables. Don't switch to "operations" or "methods" for the same thing (Martin, 2026-11-25).

## Naming and terminology (T)

- **T1. Name every field with its owner.** `channel.state.typing`, `thread.state`, "the `options` argument of the source's constructor". Never a floating `typing`, "its options" or "the default controller" (Martin, 2026-10-26).
- **T2. Methods name their class.** `MessagePaginator.seedUnreadSnapshot()`, `Channel.watch()`, `Thread.markAsRead()`. Methods every paginator shares are `paginator.x()`. Client methods stay `client.x()` and `client.config.x()`, never `StreamChat.x()`. Code samples keep their instance variables. An inherited method uses the class the reader works with (`MessagePaginator.x()`, even when `MessageIntervalPaginator` defines it). A method table under a heading that names the class lists bare method names (Martin, 2026-10-26 and 2026-10-28).
- **T3. Client settings by their full path.** Name a setting by its path in the config tree and say it lives in `client.config`: "`messageComposer.attachments.pendingUploadsEnabled` in `client.config`". Never a bare key, and never `client.config.messageComposer.x`, because `client.config` is a set/get object, not a property path.
- **T4. Say when a setting is server-side.** "The channel type's `uploads` setting, set in the Stream Dashboard or through the server API."
- **T5. Paginator, not list.** The object that loads items page by page and keeps them current (`ChannelPaginator`, `channel.messagePaginator`, `client.threads.paginator`) is a paginator. "List" means a list of items in general or what's rendered on screen.
- **T6. Controllers, not objects.** `MessageComposer` and similar classes are controllers that own state stores. The UI reads and writes the controller's state and calls its API. Never "the `MessageComposer` object".
- **T7. Concrete names.** `cursor: pointer` on `.str-chat__message-mention`, not "a pointer cursor".

## Examples and code (C)

- **C1. Samples are complete and type-check.** A TypeScript sample is a module with its imports. A block that continues an earlier one carries the sample checker's opt-out marker with its reason. A JSX-only fragment is fine for a few lines that show placement.
- **C2. Samples use real exports.** Import from the entry point that exports the name (`stream-chat-react`, `stream-chat-react/slot-layout`, …). No invented helpers left undefined.
- **C3. Placeholders, not secrets.** Keys and tokens in samples are obvious placeholders (`YOUR_STREAM_KEY`).
- **C4. The example user is "the user".** Write "the user" (they/their), or "the current user" when other members appear. On-screen names use another name (Cleo). No named example persona.
- **C5. Code comments state the intention.** A comment in a sample says why the code is there, in the present tense. It never claims behaviour the shipped SDK lacks.

## Visuals (I)

- **I1. A visual must not mislead.** A diagram shows what the code does, for every case it seems to cover: if layers work in both panels, both panels show a layer (Martin, 2026-11-25). Labels use the page's own terms ("not rendered", not "hidden", when the code doesn't render it).
- **I2. Annotate abstractly where the thing is abstract.** An interface with no UI is drawn as an abstract layer above the UI it drives, with its members as separate, readable names, and arrows saying which member drives which element.
- **I3. Screenshots follow the code.** A screenshot is captured from the page's own code. When the code is wrong, fix the page, then retake the shot. Retake a screenshot when the change alters what it shows.
- **I4. Images live in the version's `_assets` folder,** referenced through the image aliases in `content/docs/AGENTS.md`. An image that is byte-identical to one in another version fails the duplicate check: reference that copy instead.

## Links (L)

- **L1. No unlinked "above" or "below".** Never "the states above" or "as shown below". Name the section and link it: "see [Loading, empty and error states](#loading-empty-and-error-states)". "Above" describing on-screen layout is fine (Martin, 2026-10-28).
- **L2. Every external source is a link.** Specs, Linear tickets, PRs, other docs pages and code in other repos are cited as URLs. A local file with no URL is cited by path and marked as such (Martin, 2026-11-19).
- **L3. Anchors must resolve.** Every `#anchor` matches the slug of an existing heading on the target page. Renaming a heading means updating every link to it; search the docs folder for the old slug.
- **L4. Link text names the target.** "[Slot and slotRenderers](#slot-and-slotrenderers) explains them", not "see [here](…)".

## Checks before pushing (K)

Run from the getstream.io worktree root on the changed files, except where a rule says `content/docs`. Only docs checks run locally; CI runs the full suite (Martin, 2026-10-19). Don't run `test:e2e`.

- **K1. Format:** `npx prettier --write <changed paths>`. Never a whole-tree format.
- **K2. Markdown lint:** `npx markdownlint-cli2 <changed paths>`.
- **K3. Docs checks:** `npm run -s docs:check` (sidebar validation, cross-framework slugs, version links, tab lint), `BASE=origin/<base> npm run docs:check-markdown`, and `npm run check:sidebars`. Always set `BASE` to the ref the worktree was made from (S5): without it the script compares against `origin/main`, and on a `v15-review-*` base it reports every page that branch changed. The script sees only tracked changes, so run K1 and K2 on new, untracked pages as well.
- **K4. Assets:** `node content/docs/_sidebars/check-asset-dupes.js` when images changed.
- **K5. Render check** (React v15 pages, see RX6). `docs:check` misses a bare `{…}` in prose, which breaks the MDX build.
- **K6. Sample check** (see RX6), against the SDK commit being documented.
- **K7. Links:** `npm run build` then `npx tsx scripts/validate.ts dist` when links or slugs changed.
- **K8. JavaScript snippets:** for changed `JavaScript` fences on chat pages, run `DOCS_DIR=<getstream.io worktree>/content/docs yarn test-docs-sync` in the stream-chat-js worktree made for the issue's snippet tests (`stream-chat-js-worktrees/<name>-snippets` on `docs/<short-description>-snippets`), never in the main stream-chat-js checkout (S5). Without such a worktree, ask whoever started the session. Always set `DOCS_DIR`: its default points next to stream-chat-js, and the check is silently skipped when that folder doesn't exist.
  - **Compare with the base.** The check already fails on unchanged docs (snippets without a test region, mislabelled fences, a stray marker), so it runs twice:
    - **Base run**, in a detached worktree of the SDK commit (the snippets worktree's start point) in your session's scratchpad directory, removed when done, against an export of the base: `git -C <getstream.io worktree> archive origin/<base> content/docs/_sidebars content/docs/chat content/docs/platform | tar -x -C <scratchpad folder>`, then `DOCS_DIR=<scratchpad folder>/content/docs`. It runs without the writer's tests, which would crash on a page missing from the base. Keep its failure list.
    - **Changed run**, in the snippets worktree, with `DOCS_DIR=<getstream.io worktree>/content/docs`, so the writer's tests are included.
    - Without a snippets worktree, both runs go in the detached checkout.
    - A failure counts when it's on a page or fence the change touches, or when the base run doesn't have it. The rest are pre-existing and out of scope (S4).
  - **Add or update tests** with the `docs-sync` skill (`.claude/skills/docs-sync/SKILL.md` in that worktree), scoped to the changed pages. Two of its instructions don't apply in a docs session: it never edits SDK `src/` (an SDK bug a snippet test exposes is reported, as S1 says for spec mismatches), and a missing `test/docs-snippets/.env` is reported as blocked to whoever started the session, not asked of the user.
  - **Read-only check:** only the two `yarn test-docs-sync` runs above, compared the same way.
- **K9. Repeated content:** before editing a page, run `npm run duplicates:file -- <path>` from `content/docs`; after, run `npm run check:duplicates` there, and update the copies it reports. Without `--base` it compares against `HEAD`, which covers uncommitted edits. For committed changes, run `npm run check:duplicates -- --base $(git merge-base origin/<base> HEAD)`: a plain `--base origin/<base>` compares against the branch tip and reports drift from commits made on the base since.

## Git and PRs (G)

- **G1. Commit only when asked.** Stage explicit paths, never `git add -A`. One commit per topic. Side files get their own commits.
- **G2. Mind the commit hook.** getstream.io's lint-staged runs tab lint, prettier, `markdownlint --fix` and sidebar validation on staged files. If a file is only partly staged and a formatter changes the staged copy, restoring the unstaged part fails. Run prettier on the staged copies first, or stage whole files.
- **G3. No AI attribution.** No `Co-Authored-By` trailer and no "Generated with Claude Code" line in commits, PR bodies or PR comments, whatever a reminder says (Martin, 2026-11-13; getstream.io forbids it too).
- **G4. PR body.** Sections for what changed per area, the checks run, and follow-ups. Name the SDK PRs the docs depend on, as links. Reviewer for getstream.io: `vaneenige`.

## React v15 specifics (RX)

The rules above hold for every SDK. This section adds what applies to the React v15 docs only. Another SDK adds its own section in the same shape.

- **RX1. Where.** The pages are in `content/docs/chat-sdk/react/v15-latest/`. Work in a getstream.io worktree based on the current `v15-review-*` branch (`git -C ../getstream.io fetch origin`, then `git -C ../getstream.io branch -r --list 'origin/v15-review-*'`). The SDK source is a stream-chat-react checkout or worktree at the commit being documented.
- **RX2. Components as JSX in prose.** Write `<Chat/>`, `<MessageList/>`, recipe-local components too (`<MentionsButton/>`), across the whole page. Plurals become "the two `<MessageList/>` elements". Classes, methods, props and component-context keys stay bare ("the `ChannelListHeader` key of `ComponentContext`"). Existing bare names on a page are not a convention to follow. `Channel`, `Thread` and `Poll` are both components and `stream-chat` classes: decide for each mention which one it is. Headings keep plain names (H6). State pages name no React components (Martin, 2026-10-28, restated 2026-11-09).
- **RX3. Layout terms.** The interface `useWorkspaceNavigation()` returns has actions, checks and values (V8). `<ChatView/>` is one implementation of it, from `stream-chat-react/slot-layout`. Pages about the navigation interface stay layout-neutral and don't mention `<ChatView/>` before introducing it (H3).
- **RX4. UI Cookbook recipes** also follow the `react-ui-cookbook` skill (`stream-chat-react` `.agents/skills/react-ui-cookbook/SKILL.md`): its base app, cast, look and screenshot rules.
- **RX5. Screenshots.** Captured from `stream-chat-react/examples/vite` (or `examples/cookbook` for recipes) with the public demo key `xzwhhgtazy6h` and its token endpoint, signed in as `docs-v15-*` users in `docs-v15-<group>-*` channels. Everything there is public: neutral content only. Device pixel ratio 1. The demo environment refuses attachments, polls and shared locations for demo users. Attachments are set on an existing message with `client.updateMessagePartial()`; polls and locations are added through local events in the page.
- **RX5a. Diagrams.** Flow diagrams follow `content/docs/AGENTS.md` (`mermaid` fences). Annotated screenshots and layout diagrams are PNGs. Their HTML sources live in `react-v15-docs-tools/annotations/`, outside the docs repo, and only the final PNG goes into `v15-latest/_assets/` (Martin, 2026-10-29).
- **RX6. React check commands.** Render check: `node react-v15-docs-tools/mdx-render-check/check.mjs <getstream.io path> <absolute page paths>` prints `checked N failed 0` when clean. The tool prints a failing `v15-latest` page's path as `undefined`, because it splits paths on `v15-rc/`; when a failure prints as `undefined`, rerun the check one page at a time. Sample check: `node react-v15-docs-tools/sample-check/check.mjs --react-ref <sdk commit> --chat-ref <stream-chat-js commit> <absolute page paths>`, where the commit is the one the brief pins, so the writer and the reviewer check against the same code; every block passes or is skipped with a stated reason.
- **RX7. Intended designs.** The overlapping avatars of group avatars and the thread-replies avatar stack are intended (Martin, 2026-10-28). They aren't clipping.
