---
name: sdk-docs-writing
description:
  Write or update the JavaScript (stream-chat) and React (stream-chat-react) docs pages in the
  getstream.io repo for one Linear docs issue, from the feature spec and the SDK code, following the
  shared docs rules in rules.md, then run the docs checks and hand the change to sdk-docs-review.
  Use when a session is started for a docs issue, or when Martin asks to document an SDK change,
  fix docs a change made stale, or draft docs for a merged or open SDK PR.
---

# SDK docs writing

One session writes the docs for one Linear docs issue. The rules every page follows are in [rules.md](rules.md), each with an ID (V1, T2, RX6, …). This file says how to do the work; rules.md says what the result must meet. Read rules.md in full before the first edit, and read `content/docs/AGENTS.md` in the getstream.io checkout, which rules.md builds on.

Paths are relative to the workspace folder, as rules.md defines it at its top.

## Inputs

- **The Linear docs issue.** It names the pages or the topic, the SDK PRs or commits it documents, and what is out of scope.
- **The feature spec**, when there is one: the "what" and the "why". It isn't evidence of behaviour (S1).
- **The SDK commit** being documented: a merged commit on `master`, or an open PR's head commit (S2). Write it down; every claim, sample and check is tied to it.
- **The workspace folder's absolute path and the base branch**, from the brief (rules.md top, S5).
- **A stream-chat-js worktree for snippet tests**, when the pages have `JavaScript` snippets (K8).

When one of these is missing, ask whoever started the session. The snippet worktree is needed only for pages with `JavaScript` snippets. Don't guess the commit.

## Steps

1. **Set up.** Work in the worktree the coordinator named, or create one as S5 describes.
2. **Read the change.** Read the SDK diff at the commit: the public API (types, defaults, JSDoc), the tests that pin the behaviour, the CSS, and any migration notes in the SDK repo (`ai-docs/` in stream-chat-react). Note every name, default and behaviour the docs will mention.
3. **Find the pages** (P1, P2, P4, K9). List the pages to create or update, and the page and section that explains each topic.
4. **Write.** Edit the pages against rules.md. Purpose first (H1), short sentences (V1), owners named (T1, T2), examples boxed (H7), samples complete (C1). For React pages, apply the RX section as well; for a UI Cookbook recipe, also follow `react-ui-cookbook` (RX4).
5. **Visuals.** Retake or add screenshots and diagrams the change needs (I1–I4, RX5, RX5a). A visual that the change made wrong is fixed in the same issue.
6. **Run the checks** (K1–K9, and RX6 for React pages) on the changed files. Fix every failure. A sample that fails against the documented commit is a wrong sample or a wrong commit; find out which.
7. **Review loop.** Start a review session or subagent with the `sdk-docs-review` skill. Give it the diff, the SDK commit and the issue, not your own conclusions. Fix what it confirms, then have it check the fixes. Repeat until it reports nothing in scope.
8. **Report.** Tell whoever started the session:
   - the pages changed, as paths;
   - the SDK commit the docs were checked against;
   - each check run and its result;
   - what you found but left out of scope (S4), as proposals;
   - where the spec and the code disagreed (S1).

   Commit and open a PR only when asked (G1–G4).

## When a rule doesn't fit

If following a rule would make a page wrong or unclear, keep the page right and say in the report which rule you set aside and why. Don't change rules.md from a docs session; propose the change to Martin.
