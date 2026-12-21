---
name: react-pr-review
description:
  Review a stream-chat-react pull request on top of the native code review. Adds a written map of
  what the PR changes, a check for breaking changes against the base branch, a check for bloat
  and complexity (the smallest, most modular change that solves the problem, the bundle delta),
  the SDK's own patterns (developers/PATTERNS.md), the stream-chat (LLC) service map, and a repro
  for every finding (an integration test or a run in the vite example) and the implementation
  session's pushback before any PR comment is drafted. Flags behavior that the PR, its tests or its
  docs present as intended but that looks like a bug, for the user to take to triage. Once the PR
  is approved, merged or closed,
  offers to remove its worktrees and files, and removes them on the user's yes. Use when asked to
  review a stream-chat-react PR, branch or diff, to check a PR against the SDK's patterns or for
  breaking changes, or to draft or post review comments on one.
---

# Review a stream-chat-react PR

This skill adds nine things to the native review. It does not replace it.

1. The PR's aims, and for each one whether it is achieved, shown by evidence.
2. A map of the change and a verification plan of every scenario the PR changes or could break,
   run in the browser on the head and the base.
3. Breaking changes against the base branch, always brought to the user's attention.
4. Bloat and complexity: the PR should be the smallest change that solves its problem, built
   from small, modular units rather than complicated or tangled code.
5. The SDK's own patterns (`developers/PATTERNS.md`), checked section by section. A new pattern is
   accepted only with proof that the existing one is less efficient.
6. The LLC architecture: which `stream-chat` service already owns what the PR touches.
7. Evidence for every finding, from the PR's head commit, before a comment is drafted.
8. Pushback from the session that implemented the PR, weighed against that evidence.
9. Behavior described as intended that looks like a bug: listed for the user to take to triage,
   even when it is not the PR's to fix.

A finding without a repro is not posted, except as a question that says why it could not be tested.
Comments are posted only when the user says so.

## 1. Set up

1. Read the PR: `gh pr view <n> --repo GetStream/stream-chat-react --json title,body,baseRefName,headRefOid,files,url`.
   Note the head SHA. Every piece of evidence is taken on that SHA.
2. Read the Linear ticket linked in the PR body (`REACT-…`, `RN-…`, `CHAT-…`). Write down the PR's
   aims, numbered: the problem the ticket states, and each outcome the PR body promises (a fix, an
   option, a behavior). List bundled tickets and merged-in PRs too. The review judges the PR
   against these aims. Behavior beyond them is scope creep (step 6).
3. Work from the main checkout (the parent folder of `git rev-parse --git-common-dir`); the `../`
   paths in this skill are relative to it. Fetch the base and the head
   (`git fetch origin <baseRefName> pull/<n>/head`), then check the head out, detached, in its own
   worktree named after the PR's topic:
   `git worktree add --detach ../stream-chat-react-worktrees/review-<topic> <head-sha>`. Find the base SHA
   (`git merge-base origin/<baseRefName> <head-sha>`; the base branch is usually `master`) and check
   it out next to it: `git worktree add --detach ../stream-chat-react-worktrees/review-<topic>-base <base-sha>`.
   Run `yarn install --immutable --mode=skip-build` in both. The base is used to find breaking
   changes (step 5), to measure the bundle delta (step 6) and to tell a regression from a
   pre-existing bug (step 8). Keep the review's files (the map, drafts, declarations, bundles) in
   `../stream-chat-react-worktrees/review-<topic>-notes/`, called the notes folder below. It
   outlives the session, so a later clean-up finds it.
4. Find which `stream-chat` the PR runs on: the range in `package.json` and the version resolved in
   `yarn.lock`. If the PR needs an unreleased LLC change (a linked stream-chat-js PR), note that
   PR's head SHA. Browser checks then need it built (step 8).

## 2. Run the native review

Run the `code-review` skill on the PR at the level the user gave (`medium` if none), without
`--comment`. Give it the head worktree's path. Its findings
are candidates, like the ones from steps 5 to 7. They go through verification too.

## 3. Load the architecture

- **This repo:** `developers/PATTERNS.md`, the SDK's patterns with an example of each, and the
  older code that does not follow them yet ("Known exceptions"). Step 7 checks against it.
  Read `AGENTS.md` too (a subagent does not have it loaded); the review leans on its "Composer
  state", "Critical architectural patterns", "Critical gotchas & invariants" and "Testing".
- **The LLC:** the `llc-services` skill in stream-chat-js. Read it from a sibling checkout
  (`../stream-chat-js/.claude/skills/llc-services/SKILL.md`), or from GitHub:
  `gh api repos/GetStream/stream-chat-js/contents/.claude/skills/llc-services/SKILL.md --jq .content | base64 -d`.
  It describes stream-chat-js `master`. When a finding depends on an LLC detail, check it in the
  version from step 1.4 (`git -C ../stream-chat-js show v<version>:src/<path>`).
- **A PR that moves logic between React and the LLC:** also read the "Check a design or a diff"
  section of the `llc-feature-design` skill, next to `llc-services`.
- **Other Stream chat SDKs, when the PR depends on how Stream's backend behaves** (an endpoint's
  semantics, an event's payload or order, pagination, read and unread state, permissions,
  offline and reconnect): learn how the other SDKs handle the same thing.
  - `stream-chat-react-native` builds on the same stream-chat-js, so it shows another UI on the
    same LLC.
  - `stream-chat-android`, `stream-chat-swift` (its LLC and UIKit), `stream-chat-swiftui` and
    `stream-chat-flutter` have their own clients, so they show how each reads the backend.

  Read sibling checkouts (`../stream-chat-android`, …) at the latest default branch: run
  `git -C ../<repo> fetch origin` and read `origin/develop` (`origin/master` for Flutter) with
  `git show` or `git grep`, without changing the checkout. Without a checkout, use
  `gh search code --repo GetStream/<repo> '<term>'`. Look for the backend behavior they rely on,
  server quirks they work around, and whether they solve it in their client or their UI. Note
  what you find in the map, with links at a commit.

  This is background, not a rule. A difference becomes a question for the author, or a finding
  when it reveals a bug in this PR.

## 4. Map the change

Write the map before judging anything. Save it as `review-<n>-map.md` in the notes folder. It has
five parts, in plain sentences, with concrete examples. No diagrams in a made-up notation.

1. **Aims.** The aims from step 1.2, coded `A1`, `A2`, …, one sentence each.
2. **Units.** One row per changed unit (component, hook, context, util, style, key, export):

   | Unit | Layer | What changes | Reads from | Writes through | Lifecycle |
   | --- | --- | --- | --- | --- | --- |
   | `useMarkRead` | hook | marks read when the list reaches the newest message | `messagePaginator.state` (`hasMoreHead`) | `client.messageDeliveryReporter.throttledMarkRead(thread ?? channel)` | effect on mount; cleanup on unmount |

   Layers: LLC call or store, hook, context, component, customization slot (`ComponentContext`,
   `WithComponents`, `ChatView` slot), styling (SCSS, tokens, class names), i18n, a11y, plugin
   entry, example or docs.
3. **Verification plan.** Every scenario that shows an aim is met, and every scenario the change
   could break. Be exhaustive: the regression that ships is the one in a flow nobody listed.
   - **Aim scenarios:** for each aim, the user flows that show it is met, with their variants:
     channel and thread, `MessageList` and `VirtualizedMessageList`, browsers that behave
     differently, slow loads and late images, empty and long lists.
   - **Regression scenarios:** every existing flow of the changed units and of the units in
     part 5, with what must still happen. A PR that touches a message list, its scroll hooks,
     message heights, the composer's height, attachments or the paginator includes every scenario
     in [message-list-scroll-scenarios.md](message-list-scroll-scenarios.md).
   - Each scenario has a start state, the steps and the expected result. For example: a thread
     with unread replies, scrolled up → the user scrolls to the newest reply → the thread is
     marked read and its unread badge clears.

   Skip a variant only when the PR cannot reach it, and say why.
4. **Public surface.** What changes for integrators: exports per entry point, props and types,
   `ComponentContext` slots, context values and hook results, CSS classes and variables, i18n
   keys, default behavior, `package.json`. Step 5 checks this part for breaking changes.
5. **Affected but unchanged.** Code that consumes what changed: callers of a changed hook or
   context (grep them), the message comparators `areMessagePropsEqual` and
   `areMessageUIPropsEqual`, the other list (`MessageList` vs `VirtualizedMessageList`), the other
   host (channel vs thread), plugins.

Step 8 runs the plan. The report gives its results per aim.

## 5. Check for breaking changes

Compare the head with the base (step 1.3). `master` publishes v15 under npm `latest`, so a breaking
change released from it is 16.0.0. A break is acceptable only when the next major is planned
(`developers/BRANCHES.md`). Then the PR title carries `!` or a `BREAKING CHANGE:` footer, and
`ai-docs/` has the migration step. Otherwise propose the non-breaking path: keep the old API, mark
it `@deprecated` with its replacement, and add the new one beside it.

Every break goes to the user, planned or not. It is never folded into another finding.

| Surface | Breaking when | How to find it |
| --- | --- | --- |
| Exports | an export of any entry point is removed or renamed | diff the declarations (below); `git diff <base> <head> -- src/index.ts 'src/**/index.ts' 'src/**/index.tsx'` |
| Types and props | a prop or parameter is removed, renamed, made required or narrowed; a return type, generic or union member changes | the declarations diff |
| `ComponentContext` slots | a slot is removed or renamed, or the props a custom component receives change | the declarations diff of `ComponentContext` and the slot props types |
| Context values and hooks | a field is removed from a context value or a hook's result, or its meaning changes | the declarations diff, then the code |
| Default behavior | an integrator who changes no code sees different behavior: a default value, a feature on or off, order, timing, what is rendered | the scenarios in the map (step 4.3) |
| CSS and DOM | a `str-chat__` class, a `--str-chat__` variable or a layer is removed or renamed, or the DOM nesting that selectors target changes | removed lines in `git diff <base> <head> -- 'src/**/*.scss' 'src/**/*.tsx'` that contain `str-chat__` |
| Translations | a key in `src/i18n/keys.ts` is removed or renamed, or its interpolation values change; integrators' translations of it stop applying | `git diff <base> <head> -- src/i18n/keys.ts` |
| Package | a peer range is narrowed (React, the `stream-chat` minimum), an `exports` or `typesVersions` path is removed, a stylesheet in `dist/css/` is removed or renamed | `git diff <base> <head> -- package.json` |
| Configuration | a `client.config` key or request-handler signature the SDK reads changes | the declarations diff and the code |

**Declarations diff.** In each worktree run
`yarn tsc -p tsconfig.lib.json --outDir <notes>/types-<base|head> --declarationMap false`, then
`diff -ru <notes>/types-base <notes>/types-head`. Read every removed or changed line in a
file that an entry point re-exports.

A raised `stream-chat` minimum within the same major is common. It is not a break, but name it in
the report, because integrators must upgrade `stream-chat` with the SDK.

## 6. Check for bloat and complexity

A PR should make as few changes as its problem (step 1.2) needs, and make them robust. Every byte
added to the SDK ships in every integrator's bundle, and every added line is code to maintain.
Complicated or tangled code is not accepted because it works: the SDK prefers small modular units
that each do one job and are composed. Read each hunk of the diff and ask whether the problem
needs it, and whether a reader can follow it.

### Bloat

- **Scope.** Each hunk traces to the problem. Behavior beyond the ticket, and refactors, renames
  or reformatting of code the fix does not need, belong in their own PR.
- **Reuse.** Does the PR add something `src/` or the LLC already has: a helper, hook, selector,
  component, class name, token or translation key (`common.*`)? Grep for it before accepting new
  code.
- **Speculative code.** A prop, option, slot, parameter or branch that no caller uses; an
  abstraction with one caller; a setting for a case the ticket does not have. Public surface
  added without need is the costliest kind: once released, removing it is a breaking change.
- **Defensive code.** Guards for states the types or the LLC already rule out (`Channel.watch()`
  guards itself, no query runs before `connection.ok`), a try/catch that only rethrows or
  swallows, fallbacks for values that are always set.
- **Dead code.** Unused exports, imports, variables and branches, commented-out code, debug
  output.
- **Duplication.** Blocks repeated within the change or next to existing code, including the
  `MessageList` / `VirtualizedMessageList` and channel / thread pairs. One shared unit instead.
- **Dependencies.** A new dependency where a few lines or a platform API would do; a whole library
  imported for one function; a dependency that ends up bundled instead of external.
- **Styles.** Rules that repeat existing ones, tokens that duplicate existing tokens, overrides
  that undo the SDK's own rules, and any `!important` (see step 7).
- **Size of the fix.** Could changing or deleting existing code solve the problem, instead of
  adding code next to it? Is the net line count in proportion to the problem? Smallest means the
  least code and the fewest special cases after the change, not the fewest changed lines:
  removing a behavior is smaller than guarding it.

### Complexity

- **One job per unit.** A component, hook or function that does several things (fetches, derives,
  renders and handles events) is split into units with one job each: a hook for the state, a
  helper for the rule, a component for the markup.
- **Spaghetti.** Control flow that jumps between effects, refs and callbacks to coordinate one
  behavior; state set in one place and patched in another; an effect that exists to undo another
  effect. The behavior gets one owner.
- **Nested and stacked conditions.** Deep `if` / ternary nesting, special cases stacked on special
  cases, boolean flags that switch a unit between modes. Name each rule as a predicate or helper,
  return early, or split the modes into separate units.
- **Long units.** A function or component that needs scrolling to read, or a file that mixes
  unrelated parts. Extract the parts and name them after what they do.
- **Hidden coupling.** A unit that reaches into another's internals, depends on call order, or
  shares mutable module state. Pass what it needs explicitly, or put the shared state in a store.
- **Outliers.** A unit that behaves differently from its siblings (the only panel that closes
  itself, the only list with its own spinner) needs a reason. Without one, it follows its
  siblings.
- **Side effects that patch a state.** An effect that closes, navigates, resets or re-queries
  because data is missing or has changed. The UI renders that state instead (loading, not found),
  and the effect goes (`PATTERNS.md`, "Missing data is a state").
- **Inputs that don't carry what the unit needs.** A unit that re-derives what it shows from state
  that changes independently of it, such as a panel that looks up its member in whatever channel
  another slot holds. Its input should carry what it needs (the binding carries the channel). A
  name that doesn't match what the unit shows (a `userProfile` kind showing a channel member) is
  a sign of it.
- **Fit with the SDK's seams.** Prefer extending through the SDK's existing seams (a
  `ComponentContext` slot, a hook, an LLC method, a utility module) over branching inside an
  existing unit.

Each bloat or complexity finding comes with the proposed code: what to delete or reuse, or how to
split the unit, with names for the new parts.

Record the complexity check in the map even when it finds nothing: one row per changed unit in
`src/` (and per changed file in an example), with its size in lines, whether it has one job, the
deepest nesting of its conditions, what it reaches into outside itself, and a verdict (modular, or
the finding's code, or "moved unchanged" for code moved from the base without changes). A check
with no record counts as not run.

**Measure the bundle delta** for every PR that changes `src/`. In each worktree run
`yarn vite build`. Then bundle `dist/es/index.mjs` into one minified file with every package import
external, and compare `gzip -c < <file> | wc -c` for base and head (reading from stdin keeps the file name out
of the gzip header). A rolldown config in the
notes folder does it:

```js
// rolldown.config.mjs; run: ENTRY=<worktree>/dist/es/index.mjs OUT=<notes>/<base|head>.mjs <worktree>/node_modules/.bin/rolldown -c <this file>
export default {
  input: process.env.ENTRY,
  external: (id) => !id.startsWith('.') && !id.startsWith('/'),
  output: { codeSplitting: false, file: process.env.OUT, minify: true },
};
```

Do the same for each plugin entry the PR changes (`dist/es/<entry>.mjs`, e.g. `slot-layout.mjs`),
and for each trial version in step 8. A delta out of
proportion to the problem is a finding; name the code that adds the bytes.

## 7. Check the SDK's patterns

`developers/PATTERNS.md` states each pattern, why it exists, an example in `src/` and what to
avoid. Read it, then check every unit in the map against each section. The groups below follow
its section names and add the questions to ask of a diff. Cite the section in a comment ("see
`developers/PATTERNS.md`, Reading state") so the author can read the rule and its example.

**A new pattern needs proof.** A PR may do something in a new way only when `PATTERNS.md` has no
pattern for it, or when the PR proves the existing pattern is less efficient for this case: a
measurement (renders, requests, bytes, time) or a scenario the existing pattern fails. Check the
proof: write the existing pattern's version in the head worktree and run the same measurement or
scenario (step 8). Without proof, the new pattern is a finding, and its comment shows the existing
pattern's version. A new pattern that holds up is named in the report, so `PATTERNS.md` can be
updated.

Code listed in "Known exceptions" is not a model. A PR that copies it gets a finding; a PR that
moves it to the pattern is welcome.

### Where logic lives

- Does the PR rebuild in React something the LLC owns? Check the `llc-services` reuse table: a
  cursor or page list next to a paginator, a `client.on()` filtered by `cid`, a retry loop, an
  optimistic write with rollback next to `messageOperations`. Propose the fix in the LLC, with a
  stream-chat-js ticket, rather than a React workaround.
- Would the React Native SDK need the same logic? Then it belongs in the LLC.
- Does it add a guard around an LLC method that already guards itself? `Channel.watch()` sends one
  request for overlapping calls and none for a watched, loaded channel.

### Reading state, Writing state, UI-only state

- Does React hold a copy of LLC state: `useState` mirroring a store, an effect syncing a store, a
  reducer, a context with channel state?
- Are selectors stable (module scope, or `useCallback` when they read a prop), small and flat?
  Does a field build a new array or object on each call (`?? []`, `.map()`, a spread)? Does the
  selector pick every field the component renders?
- Does render read `getLatestValue()` to decide what to show?
- Does it write an LLC store directly (`partialNext`, `next`, `channel.state`, reordering items)
  instead of calling an LLC method?
- Is shared UI-only state in a class with a `StateStore` imported from `@stream-io/state-store`,
  and single-component state in `useState`?

### Channel or thread, Composer, Instance identity, Subscriptions

- Does the change work in a thread and in a channel, and in `MessageList` and
  `VirtualizedMessageList`? Does it resolve the host through `useChannel()`,
  `useMessagePaginator()` or `useMessageComposerController()`?
- Do custom submit paths use `useMessageComposerSubmitFn()`? Is a supplied composer left to
  whoever supplied it?
- Do dependencies use the instance, not `channel.cid`?
- Does every `registerSubscriptions()`, `channel.on()` and `client.on()` have its cleanup in the same
  effect? Does a StrictMode double run leave one working subscription?

### Contexts, Customization, Memoization

- Does a required context use `requireContext()`? Is every provider value memoized?
- Is new replaceable UI a `ComponentContext` slot with its default at the read site? Any new
  component or render-function prop on `Channel`, `Thread`, the message lists or
  `MessageComposer`? Any request customization outside `client.config`?
- Does a new `Message` prop reach `areMessagePropsEqual`, and a new `MessageContext` field the
  default UI renders reach `areMessageUIPropsEqual`?
- Is `useStableCallback()` misused: for a function that returns elements, or called during render?

### Missing data, List states, Errors and notices, Dialogs and popovers, Layout

- Does a component render its loading, missing or failed data as a state, instead of closing or
  navigating from an effect? Do its inputs carry what it needs to load that data?
- Does a list show its empty, loading, error and end states through the `List…UI` slots and
  `useFirstPageLoadRetry()`, not its own spinner or empty state?
- Are failures shown through `useNotificationApi()` (with a `type` or `incident`) or
  `useAddNotificationOnError()`? Any direct `client.notifications` call, local error list, or
  matching on English error text?
- Do menus, popovers and modals open through the dialog manager?
- Does `Channel` stay free of layout?

### Files, exports and plugins; Deprecations; Styling; Translations, accessibility, React versions

- Is a public API change documented, with `@deprecated` and its replacement where it replaces
  something, and a step in `ai-docs/` for v14 → v15 changes? Breaks are step 5.
- Is a new plugin wired in all five places? Does the main entry import from `src/plugins/`
  (`yarn validate-entry-isolation`)? New dependencies and the bundle delta are step 6.
- SCSS: in the component's `styling/`, registered, full `str-chat__` class names, tokens, inline
  `style` only for runtime values, works in the dark theme.
- **State modifier classes.** Is each UI state the SDK decides (empty, covered, hidden, active) a
  BEM modifier class with default styles in the SDK stylesheet (`PATTERNS.md`, Styling)? An inline
  `style` toggled for a state is a finding: integrators can't restyle it without `!important`. The
  fix is the modifier class, its default rule, and a docs line on restyling it.
- **No `!important`.** It stops integrators from overriding the SDK through CSS layers, which is
  how the SDK is themed. Every new `!important` is a finding; the only exceptions are the two in
  `PATTERNS.md`, Styling (overriding a third-party library's inline style, and reduced motion).
  The fix is a selector, a class on the right element, or a structural change, never another
  `!important`.
- Strings: dotted keys with inline English copy, `keys.ts` regenerated, runtime keys through
  `asDynamicKey()`. Interactive UI: the `src/a11y/` hooks, the announcer, and an `axe` check.

### Tests, Readable code

- Do the PR's tests fail when their rule is broken? Mutate the rule and run them.
- Do they use `src/mock-builders` and the real tree, mocking methods rather than whole modules?
- Is each rule named code, without stacked special cases or duplicated blocks? Propose the
  refactor, not only the bug.
- Does the code read on its own? Names say what a value holds or a function does; an intermediate
  result that needs explaining is a named variable, not a comment.
- Are comments short and needed? A comment that restates the code, or that a better name would
  replace, is a finding; propose the rename or the variable. A comment says why, not what, and not
  how the code got there.
- Is JSDoc a sentence or two on the whole contract, with `@param` / `@returns` only where the name
  and type don't say it, and `@example` only on public API?

### Behavior described as a feature

Read every place that says how the changed code behaves, and ask whether a user would call that
behavior a bug or find it odd:

- the PR body and the author's replies on the PR;
- the ticket, and the tickets bundled with it;
- the names and assertions of the PR's tests, and of existing tests it changes (an assertion
  rewritten to expect new output is a description too);
- JSDoc and comments in the diff;
- `ai-docs/`, the README, and the docs pages the PR changes or links.

A test, comment or reply that calls the behavior intended does not settle it. Flag it when it
leaves the user worse off than they would expect: content that disappears, a state that is
silently lost, a control that does nothing, a list that jumps. Flag it too when it differs from
how the SDK behaves in the same situation elsewhere: the other list, the other host (channel or
thread), React Native, or the docs.

For example, a PR hides the played mark on voice messages that are not the last in their group,
and the author says this is intended. A user who sends three voice notes in a row then never sees
that the first two were played.

Each such item gets a `T` code (step 8, "Outcome"): `T1`, `T2`, …. It is not a finding against
the PR and does not block it, even when the PR introduced it. It is for the user to take to
triage.

### Not findings

- The overlapping avatars in the group avatar and the thread-replies stack are by design.
- States before the connection handshake: no LLC query runs before `connection.ok`, so data from
  `me` (mutes, the user) is always there when a response is applied.

Behavior described as intended is never dropped for that reason alone. If it looks like a bug, it
is a triage item (above).

## 8. Verify

### Run the plan in the browser

Every scenario in the verification plan (step 4.3) whose result shows in the UI runs in the
browser. Tests do not replace it: jsdom has no layout, no scrolling and no real timing.

1. Run each scenario on the head. Record the result and the evidence: numbers read from the page,
   a screenshot, the network request.
2. Run every regression scenario on the base too, and every aim scenario that fails on the head.
   - Fails on the head, passes on the base: a regression. It blocks the PR.
   - Fails on both: pre-existing. Report it; it does not block.
   - An aim scenario that fails on the head: the aim is not met.
3. A scenario the browser cannot run (a real iOS device, server-side rules) is Unverified, with
   the reason.
4. A failing scenario becomes a finding. Pin it down with a test as well when one can show it.

Browser scenarios run one at a time: there is one browser pane, and only its front tab runs at full
speed. Parallel subagents suit tests and type snippets.

### Browser setup

1. In each worktree run `yarn build` once. The example consumes the built package through the
   workspace, not `src/`. After a trial edit, `yarn vite build` and a page reload are enough.
2. Copy `examples/vite/.env` from the main checkout with `cp`. Never read or print it: it holds
   credentials. Set `STREAM_CHAT_JS_PATH` in the server's environment; that overrides `.env`. Leave
   it empty to use the npm `stream-chat`, or point it at a built stream-chat-js checkout at the
   linked PR's SHA when the PR needs unreleased LLC code.
3. Start each worktree's example from the shell, in the background, on its own free port. Run it
   from inside the worktree, so the repo's Yarn 4 runs rather than a global Yarn:
   `cd <worktree> && STREAM_CHAT_JS_PATH=<empty or path> yarn workspace @stream-io/stream-chat-react-vite dev --port <port> --strictPort`.
   Open it with `preview_start` and `url: http://localhost:<port>`. The session's
   `.claude/launch.json` serves only the session's own checkout; do not edit it for a review.
4. Confirm which build the page loaded: in `performance.getEntriesByType('resource')`,
   `stream-chat-react` loads from `/@fs/<worktree>/dist/`. Version strings are the same on the head
   and the base, so they do not tell the builds apart.
5. Run every scenario in the visible browser pane. Check with `tabs_context` before each timed
   scenario. A hidden pane slows timers and animation frames, which stretches anything timed.
   - When the pane is hidden, show it (`mcp__ccd_view__show_pane` with pane `preview`, when the
     session has that tool) or ask the user to, and wait. A subagent stops and reports what is
     left instead of waiting.
   - A headless browser (Playwright, Puppeteer, headless Chromium) is not browser evidence. It
     cannot run every scenario (real images, the user's display and frame rate, the pane's
     sign-in), so its results do not count, even for the scenarios it can run.
   - A timed scenario is one whose result depends on animation frames or timers: scroll
     restores, debounced loads, animations. Most scenarios (a click, then the DOM checked) are
     not, and run the same in a throttled pane, only slower.
   - For a timed scenario, "displayed" in `tabs_context` is needed but not enough: the pane can
     be throttled while it says displayed, and `document.visibilityState` stays "visible".
     Measure the frame rate in the page around it, and drop the row when it falls under 40
     frames per second or has a frame gap over 250 ms. Background tabs are always throttled.
   - Use the pane's own size, and run the head and the base at the same size. Record it in the
     map (`window.innerWidth` × `window.innerHeight`).
   - When the layout needs more room than the pane has, set a size with `resize_window`. A size
     larger than the pane is scaled down to fit, and clicks at screenshot coordinates then miss:
     click by `ref` (from `find` or `read_page`) or from a script in the page. The app clears the
     size at the end of each turn, so set it again at the start of every turn that runs a
     scenario, and check `window.innerWidth` before the run.
   - A scenario that did not run in the visible pane is Unverified, with the reason. The
     Browser verification requirement is then unverified, not pass.
6. Pages opened from `file://` are static snapshots in the pane. Serve standalone test pages over
   HTTP.

### Simulate state with `window.streamDebug`

When the server's response does not matter for a scenario, create the state in the page instead
of through real server traffic. Examples: a message arriving, a typing event, a reaction, an unread
count, a failed send. The vite example publishes `window.streamDebug`
(`examples/vite/src/Debug/StreamDebugHandles.tsx`, described in `examples/vite/src/Debug/README.md`):

- `streamDebug.client`: the `StreamChat` client. `streamDebug.client.dispatchEvent({ type, cid, … })`
  delivers a WebSocket event locally. The LLC's own handlers apply it, as they would a real one.
- `streamDebug.channels['<cid>']`: a loaded channel, with its `messagePaginator`,
  `messageComposer` and `state`.
- `streamDebug.composers` and `streamDebug.uploads`: every composer, and the upload records.

Rules:

- Prefer a dispatched event over writing a store with `partialNext()`. A direct store write can
  create a state the LLC never would. A finding that comes from one needs the same state reached
  through an event or a real flow.
- Simulated state is local: the server and other tabs do not see it, a reload clears it, and the
  next server response can overwrite it.
- Use the same setup on the head and the base, and say in the evidence that the state was
  simulated.
- Use real traffic, or the Pagination Scenarios panel's fake backend, when the response is the
  point: pagination, ordering, what the server stores, error responses.

The example compiles with the React Compiler, which can hide re-render and memoization bugs that
integrators without it hit. Verify those with an integration test.

### Verify every finding

Each candidate, from step 2, 5, 6 or 7, becomes a claim: one sentence with the scenario, the
expected result and the actual result. Then it gets a repro on the head SHA: a browser scenario
(above), or one of the following.

### Breaking changes

- **A type or export break:** a small integrator snippet that uses the API as the base declares it,
  type-checked against the head's declarations. It compiles on the base and fails on the head.
  A component wrapped in `forwardRef` stays callable at the type level, so check the runtime
  change too.
- **A behavior break:** an integration test that asserts the base behavior. It passes on the base
  and fails on the head.
- **A CSS, key or package break:** the removed line in the diff is the evidence. Name the class,
  variable, key or path.

### Bloat and complexity

Write the smaller or split version in the head worktree and run the PR's tests and the module's tests
(`yarn test <Module>`). They pass: the finding is confirmed; give the byte saving when it shows in
the measurement from step 6. A test fails: the code is needed and the finding is refuted, unless
the failing test only checks the removed code itself. Run the finding's own repro against the
smaller version as well. Vitest runs with `css: false`, so a version that moves behavior into SCSS
needs its rule injected into the test document, or a browser check. A scope finding (moved code,
bundled tickets) needs no trial: the diff is the evidence. Revert the change when done.

### Integration test

Use it for logic that rendering, mocked API responses and dispatched events can show. For layout
and scroll logic, a module's own fake-element tests can show the cause, but the browser scenario
is the evidence.

1. In the review worktree, add a throwaway test next to the module:
   `src/components/<Module>/__tests__/<Unit>.review.test.tsx`.
2. Build a real LLC client with `src/mock-builders`: `initClientWithChannels()`, or
   `getTestClientWithUser()` with `useMockedApis()`. Drive events with the `dispatch…Event`
   helpers (`src/mock-builders/event/`). Render the real tree (`<Chat client={client}>`,
   `<Channel channel={channel}>`, the component) and act with Testing Library.
3. Assert the correct behavior. A failure confirms the claim. Check that it fails at the final
   assertion, not in setup.
4. Run it in the base worktree. It fails there too: the bug is pre-existing; label it so. It passes
   there: the PR introduced it. Code that exists only on the head is introduced by the PR; its base
   run shows nothing.

### Outcome

- **Confirmed:** the repro shows the claim. Keep the evidence.
- **Refuted:** the repro shows the correct behavior. Drop the finding and list it in one line in
  `review-<n>-comments.md`.
- **Unverified:** no repro can show it (server-side rules, a real device). Drop it, or keep it as
  a question that says why it could not be tested.

Give each candidate a code when its verification starts, whatever the outcome (confirmed,
pre-existing, refuted): `F1`, `F2`, … for findings, `B1`, `B2`, … for breaking changes (step 5),
`Q1`, `Q2`, … for kept questions, `T1`, `T2`, … for triage items (step 7, "Behavior described as
a feature"). Aims keep their `A` codes from the map.

A triage item needs a repro too: the scenario in the browser or a test that shows the behavior,
and where it is described as intended (a link, a test name, a quote). Run the same scenario on the
base, so the report can say whether the PR introduced the behavior or it was already there.
A code stays with its item everywhere: the map, the drafts, the pushback request, the report and
the page. A refuted item keeps its code, so a code is never reused.

### Choose the fix

A confirmed finding is a symptom. Before writing its fix, find why the failing code exists:

1. **Why does this code path exist?** Is it new in the PR? What need does it serve? Could the UI
   render that state instead of acting on it?
2. **Do its siblings do this?** If the unit is the only one that behaves this way, the fix may be
   to make it behave like the others.
3. **Does the model fit?** Does the unit's input (props, binding, kind) carry the data it needs,
   and does its name match what it shows?
4. **How is it really reached?** Trace the trigger through the navigation code: click handlers,
   URL restore, programmatic opens. Cite the code path. Check every claim about triggers (the
   PR's, the pushback's, your own scenario's) in the code before setting the severity.

Then write the fix options in this order, one line each:

1. **Remove the behavior:** delete the code path and render the state it was handling.
2. **Fix the model:** give the unit the input it needs, or the name that matches it.
3. **Guard the symptom:** add a condition around the failing path.

Draft the option that leaves the least code and the fewest special cases. Draft a guard only when
the other two are ruled out, and say why in the comment. Fixing the model of code the PR adds is in
scope. Fixing the model of code the PR only touches is a follow-up, proposed in the review body.
Record the options and the reasons in `review-<n>-comments.md`.

Independent findings can be verified in parallel subagents. Brief each one with the claim, the
scenario and the code, not with a conclusion to confirm.

Copy the throwaway tests, snippets and trial diffs to `trials/` in the notes folder, so the
evidence can be run again, then delete them from the worktrees. Never push them.

## 9. Ask the implementation session for pushback

The session that built the PR may know things the diff does not show: a decision agreed with the
user, a constraint found while building, a scenario it already tested. A finding can be grounded
in the code and still miss that context. Before drafting, let that session push back. The
review's own evidence comes first, so the author's view cannot shape it.

1. **Find the session.** Use the one the user names: a session id they give (`local_…`) works as
   `SendMessage`'s `to` as it is. Otherwise list the sessions you can message (`ListAgents`, when
   the tool is there) and match the PR's ticket, branch or topic in their titles. Act only on a single
   match. With none or several, ask the user. A subagent cannot ask: it writes the request file
   (9.2) anyway, goes on without pushback, and lists the candidates and the file's path in its
   report. If the PR has no implementation session, skip this step and say so in the report.
2. **Write the request** to `review-<n>-pushback-request.md` in the notes folder. One section per
   item, under its code from step 8: the severity, the claim in one or two sentences, the
   scenario, the evidence, and the proposed fix. Include every breaking change and every aim that
   is not Achieved, and every question kept from step 8. An aim whose only gap is a finding names
   that finding's id instead of restating it. Leave out refuted findings.
3. **Send it** with `SendMessage` to that session's id, in a short message that points at the file
   and asks, for each finding:
   - agree; or
   - push back, with the reason and its source: a decision agreed with the user (quoted, with
     where to find it: the session's title and the message's date, or a link), a ticket or PR
     comment (linked), or a scenario or test that shows otherwise.

   Ask it to answer only: no code changes, no pushes, no GitHub comments while answering. Ask it to
   write the answer to `review-<n>-pushback.md` in the notes folder, one section per finding id,
   and to end the file with a line that says `done`. If it cannot write to the notes folder (the
   folder is outside its worktree, so it may need the user's approval), it puts the answer in its
   reply message. Before sending, delete any `review-<n>-pushback.md` left from an earlier round.
4. **Wait for the answer** in a `Monitor` until-loop, up to 30 minutes:
   `until grep -qx done <notes>/review-<n>-pushback.md 2>/dev/null; do sleep 30; done`. A reply
   message goes to the sender's address. From a subagent, that is the session that started it.
   That session writes the reply, as received, to `review-<n>-pushback.md`, ending with `done`, so
   the loop ends. A subagent that must hand back before the answer arrives reports the request's
   path, the session id, the monitor's task id, and that every finding is kept for now; the session
   that started it then finishes 9.4–9.6 and the steps after. With no file and no reply after 30
   minutes, every finding is kept; say in the report that the session did not answer.
5. **Weigh each answer.** Pushback is input, not a verdict. The evidence decides. Each item ends
   with one outcome: **kept** (it stays in "To fix" at its severity), **downgraded**, **refuted** or
   **decided**.
   - **Agrees:** the finding is kept.
   - **New evidence** (a scenario, a test, a constraint): run the finding's own repro again on the
     head SHA. Refute the finding only when that repro now shows the correct behavior, or the new
     evidence shows the repro is invalid (a wrong setup, a state the LLC never reaches). A passing
     test of a different scenario does not refute it. Otherwise the finding is kept, and its
     comment answers the pushback.
   - **Agrees with the finding, pushes back on the fix:** the finding is kept. Check the proposed
     fix against `PATTERNS.md` and step 7 as you would the PR's own code, then try it against the
     finding's repro. Draft the fix that passes both. A fix that passes the repro but breaks a
     pattern is not drafted; propose the pattern's version instead.
   - **Downgrade:** lower the severity only when the evidence shows the problem reaches fewer
     integrators than the finding assumed. A downgraded finding stays in "To fix" at its new
     severity. A regression or an unplanned break is never downgraded on pushback.
   - **"Not a break, a bug fix":** refute the break only when a repro on the base shows the old
     behavior never worked, so no working integration can depend on it. Behavior that worked by
     accident still counts as working when an app could rely on its output. A refuted break goes in
     the report as a fix for the release note. Without that repro, the break stays listed with the
     pushback quoted.
   - **A decision agreed with the user, or a reviewer's ruling on the PR:** check the quote where
     the answer says it is (the transcript, the linked comment). A quote you cannot find counts as
     no source. A quote found in the named session's transcript counts; say in the report when its
     speaker or date could not be confirmed. Whether a break may ship in a minor is the user's call:
     a reviewer's ruling on it is quoted next to the break, and the break stays listed. A bloat,
     pattern or nit finding with no failing scenario, which the decision covers, moves to "Decided
     in implementation" with the quote, and is not drafted. A regression, a breaking change or an
     aim not achieved stays in "To fix" with the quote next to it: the user decides whether the
     decision still holds.
   - **No source** ("it is fine as is"): the finding is kept, and the report notes the
     disagreement.
6. **Record** each finding's answer and outcome (kept, downgraded, refuted, decided) in
   `review-<n>-comments.md`. Do not ask the session to fix anything: the user decides what goes to
   the PR.

## 10. Draft the comments

- Draft only confirmed findings that were kept or downgraded in step 9 (at their new severity), plus
  the questions kept from step 8. Write the drafts to `review-<n>-comments.md` in the notes folder,
  with their evidence and the refuted candidates. Triage items are not drafted as PR comments: they
  go to the user (Report, "For triage"), who decides where they are raised.
- Each comment has: the line on the head SHA (GitHub takes inline comments only on lines inside the
  diff; for a line outside it, use the nearest changed line or the review body); the problem in one
  or two short sentences; the scenario; the evidence ("this test fails on `<sha>`: expected …, got
  …", or the screenshot); the suggested fix or refactor; a severity: blocking, should fix, nit or
  pre-existing. A suggested fix follows the same rules as the PR: no `!important`, no new inline
  static styles, a state as a modifier class, and named code instead of comments.
- A bloat or complexity comment shows the proposed code as a suggestion. It is should fix when the
  PR adds a dependency, public surface or a noticeable byte delta, or when the code is hard to
  follow; a nit otherwise.
- A breaking change gets its own comment. It says what breaks for integrators, with the code that
  stops working, and either the non-breaking alternative or, when the major is planned, the
  missing `!` and migration step. An unplanned break is blocking. The review body lists every
  break at the top.
- Plain language, one idea per sentence. Link every external source: the ticket, the LLC code at
  a commit, the docs.
- No AI attribution in comments.
- Show the drafts to the user. Post only when they say so, as a single review with inline comments
  (`gh api repos/GetStream/stream-chat-react/pulls/<n>/reviews`, event `COMMENT` unless the user
  asks to approve or request changes).

## Report

Keep it short and plain. The user needs to see whether the PR does what it set out to do, and what
stops it. The detail goes to files. Name every item by its code and a short title (`F2, the empty
slot shows as a 478 px column`), never by the code alone.

1. **Verdict.** One sentence: ready, needs changes, or blocked, and why.
2. **Aims.** One row per aim from step 1.2: the aim in plain words, its status, and the evidence in
   one line (the scenarios run and how many passed).
   - **Achieved:** every aim scenario passed in the browser on the head, and the code behind the
     aim has no regression, unplanned break or unproven new pattern.
   - **Partly:** some aim scenarios passed, or the aim works but its code fails a requirement.
   - **Not achieved:** the aim scenarios fail on the head.
   - **Unverified:** the aim scenarios could not run.
3. **Requirements.** Every requirement below, in this order, each with pass, fail or unverified
   and the reason. A requirement passes when no finding against it is worse than a nit, and fails
   when a should-fix or blocking finding remains; the nits are named in the reason. A requirement
   that passes is listed too, with what was checked; one that could not be checked says why. Never
   leave one out.
   - Browser verification: how many plan scenarios (step 4.3) ran in the browser on the head, how
     many on the base, and each one skipped, with why.
   - No regressions: how many regression scenarios ran on the head and the base, and the ones that
     failed.
   - No breaking changes against the base (step 5): each break named, or none.
   - Existing patterns used (step 7): each new pattern and whether its proof held, or none; and no
     `!important`.
   - LLC ownership (step 3): the PR reads and writes state through the `stream-chat` service that
     owns it, or what it duplicates.
   - Smallest change (step 6, bloat): the bundle delta per entry (min+gzip bytes) and what could
     go.
   - Modular, readable code (step 6, complexity): the units checked and the verdict, with each
     complexity finding named.
   - Self-explaining code, short comments (step 7, "Readable code"): names and intermediate
     variables carry the meaning; comments and JSDoc are short, say why, and are needed. Name the
     comments to cut or replace with a name.
   - Tests: whether the PR's tests fail when its rule is broken.
   - `stream-chat` minimum: unchanged, or raised to what.
4. **To fix.** Each confirmed finding, most severe first, in one or two sentences: what goes wrong,
   the scenario that shows it, and the fix. Add the implementation session's pushback, when it
   gave any, and the finding's outcome (kept or downgraded).
5. **For triage.** Each triage item, in two or three sentences: the behavior a user sees and the
   scenario that shows it, where it is described as intended (linked), why it looks like a bug,
   and whether the base already behaves this way. Say "none found" when there are none.
6. **Decided in implementation.** Findings set aside by a decision the implementation session
   quoted (step 9), one line each with the quote. A decision that leaves behavior which looks like
   a bug is listed under "For triage" as well.
7. **Unverified.** What could not be checked, and why. Say here if the PR had no implementation
   session or it did not answer.

### Review page

Publish the review as a page the user can read and share: an HTML Artifact built from the notes.
The text report above is the reply; the page holds the same report plus its detail, laid out to be
scanned.

1. Call the artifact server's `guide` with intent `other`, then its `pages` topic, and follow the
   page guidance it returns. Write the page to `review-<n>.html` in the notes folder and publish
   it with `publish_files` (`as: index.html`, `path`: the file). `publish_files` refuses a file
   outside the session's folders, which the notes folder usually is: then copy the page to the
   session's scratchpad and publish the copy. The page's `<title>` is a short name with the PR
   number (`Review PR 3484`); the header carries the full PR title. Define colors as tokens on `:root`, redefined in an
   `@media (prefers-color-scheme: dark)` block and under `:root[data-theme=dark]`, as that guidance
   says. Do not use `light-dark()`: a viewer without it drops every color, and the page shows
   unstyled.
2. Lay it out in this order:
   - **Header:** the PR title with its link, the verdict as a colored badge (ready, needs changes,
     blocked), and a facts table, one row per fact: PR, tickets (each linked, bundled ones marked),
     head (SHA, "the PR's latest commit"), base (SHA, "where the PR branches from `master`"),
     where it was verified, review date, pushback date. Under the verdict, a short list: what must
     be fixed, what the user or the maintainers decide, and what goes to triage, each item a
     linked code with its title.
   - **Aims:** the aims table, each status as a colored chip, the evidence in one line.
   - **Requirements:** one row per requirement from the report's list, in the same order, each
     with a pass, fail or unverified chip and the reason. No requirement is left out, passing ones
     included.
   - **To fix:** one card per confirmed finding, most severe first. Each card has its severity,
     file and line (linked at the head SHA on GitHub), the problem, the scenario that shows it,
     the evidence (numbers, test results), the fix, the options ruled out (one line each, with
     why), the implementation session's answer and the
     outcome (kept, downgraded) when it pushed back, and the drafted PR comment in a collapsed
     section.
   - **For triage:** one card per triage item: the behavior and the scenario that shows it, where
     it is described as intended (linked), why it looks like a bug, and the head and base result.
     The card says plainly that the item does not block the PR.
   - **Verification plan:** every scenario from step 4.3 as a table, grouped by aim and by
     regression area, with the head and base result per combination as pass, fail or skipped
     chips.
   - **Breaking changes and bundle:** each break with its proof; the bundle delta per entry as a
     small table.
   - **Pushback:** one row per finding sent in step 9: the session's answer (agrees, pushes back),
     its source, and the outcome (kept, downgraded, refuted, decided). Findings decided in
     implementation show their quote here.
   - **Unverified and refuted:** one line each, with the reason.
   - **Change map:** the units table and the affected-but-unchanged list, collapsed by default.
3. Write for a reader who has not seen the notes, the transcript or the code, and who scans:
   - Facts that enumerate (links, SHAs, dates, counts, items, flows checked) go in a table, a
     list or a key-value block, never in a run of prose. Prose is for what a fact means: one or
     two sentences per cell or paragraph.
   - Every item shows its code with a short title, and the code links to the item's card or row.
     A table that refers to an item (Pushback, Aims) gives the title or a few words of it, not the
     code alone.
   - Each table starts with one sentence that says what it shows and how to read its columns.
   - Each cell is a plain sentence: what was checked, what happened, and why it matters. No
     shorthand (`H`/`B`, a bare ✓ or ✗, "session fix passes, drafted"), no internal labels without
     their meaning (a scenario code comes with the scenario in words; a trial file says what it
     tried).
   - A status chip carries a short label (one or two words); the cell next to it gives the reason.
   - Say once, in the header, what the head and the base are. Name sources plainly: "the
     implementation session", "oliverlaz's review comment" (linked), "a test added for this
     review".

   For example, instead of `F2 | Agrees; other fix | Code reasoning | stands, session fix passes`,
   write: "F2, the empty slot shows as a 478 px column | The implementation session agrees the
   column is a bug. It proposes hiding the empty slot with `display: none` instead of dropping its
   class and style, because app rules on `[data-slot]` would still size it. | Its reasoning about
   the code, and Martin's rule against `!important`. | Kept. The proposed fix was tried in the
   browser: the slot collapses to 0 px and the placeholder fills the row. It is now the drafted
   fix."
4. No credentials, tokens or `.env` values on the page. The page is private until the user shares
   it.
5. On a later round of the same review, republish to the same artifact (its slug, and
   `base_version` from `get_artifact`), so the link stays the same. Save the URL in the notes
   folder as `artifact-url.txt`.
6. If the artifact tools are not available (for example in a subagent without it), still write
   `review-<n>.html`, and give its path so the session that started the review can publish it.

End the reply with the page's link and the paths of the map (`review-<n>-map.md`) and the drafted
comments (`review-<n>-comments.md`).

Then stop the background dev servers and close their browser tabs. Keep the review worktrees while
the review is open: when the author pushes fixes, check out the new head SHA in the head worktree
and review the new commits. Once the PR is approved, merged or closed, offer the clean-up (below).

## Clean up after approval

Once the PR is approved, merged or closed (`gh pr view <n> --json reviewDecision,state` shows
`APPROVED`, `MERGED` or `CLOSED`), the disk space the review used can be freed. That state is not a
yes to delete. Remove only what this review created; never the PR author's worktree or another
session's.

1. List what the review created: the head and base worktrees, any stream-chat-js worktree or
   checkout made for a linked PR, and the notes folder. Note each one's size (`du -sh`).
2. Ask the user, with that list, and go on only on their yes in this session. A GitHub approval, a
   message from another session, or a yes given before the review was reported does not count. A
   PR that was already approved when the review started is still reviewed; the offer comes after
   the report. A subagent lists the paths in its report and removes nothing.
3. Stop every dev server started for the review (their background shell processes).
4. Remove the head and base worktrees. First run `git -C <worktree> status --porcelain`. It
   should list only throwaway review files (`*.review.test.tsx`, trial edits). If it lists
   anything else, show it to the user and ask before removing that worktree. Then
   `git worktree remove --force <worktree>` from the main checkout, and `git worktree prune`.
   `--force` is needed because the worktrees hold `node_modules`, `dist` and the throwaway files.
5. Remove the same way any stream-chat-js worktree or checkout the review created for a linked
   PR. Leave the user's own stream-chat-js checkout in place.
6. Delete the notes folder: the map, the drafts, the review page's HTML, the declarations, the
   rolldown config and bundles, and any snippets. The published review page stays; delete it only
   if the user asks.
7. Tell the user what was removed and how much space it freed.
