---
name: sdk-docs-review
description:
  Review a change to the JavaScript (stream-chat) or React (stream-chat-react) docs in the
  getstream.io repo - a docs PR, a branch or an uncommitted diff - against the shared docs rules
  in the sdk-docs-writing skill's rules.md and the SDK code it documents, and report verified findings by
  severity, each with the rule ID it breaks and a proposed fix. Use when a docs-review session is
  started for a docs issue or PR, or when a docs-writing session asks for a review of its diff.
---

# SDK docs review

A review checks a docs change against two things: the SDK code it documents, and the docs rules. The rules are in the `sdk-docs-writing` skill's `rules.md` (`stream-chat-react/.agents/skills/sdk-docs-writing/rules.md` in the workspace folder), each with an ID. Read that file in full first; this skill doesn't restate any rule. Read `content/docs/AGENTS.md` in the getstream.io checkout too, which the rules build on.

Paths are relative to the workspace folder, as rules.md defines it at its top.

## Inputs

- **The change:** a getstream.io PR (number or URL), a branch, or a worktree with uncommitted edits. In a worktree, the change is the tracked edits plus the new, untracked files (`??` in `git status --porcelain`): writers commit nothing, so new pages appear only there.
- **The base branch:** the brief's, or the PR's base. Every check that compares against a base uses it (K3, K9).
- **The SDK commit** the docs describe: a merged commit, or an open PR's head commit. When the change doesn't say, ask; a review without it can't check claims.
- **The Linear issue and the spec**, when there are any: they say what the change is meant to cover.

This is a read-only review. In the docs worktree and the SDK checkouts, change no tracked file, and don't commit, stash or switch branches. Output git ignores, such as a build's `dist` or caches, is fine, so K7's build may run. To read the SDK at the commit, use `git show <commit>:<path>` or `git grep <pattern> <commit>`. For a repro, or for K8's base run, add a detached worktree at the commit in your session's scratchpad directory, and remove it when done.

## Procedure

1. **Read the diff in context.** Include the untracked pages from Inputs. For each changed page, read the whole section around every hunk, and the sections it links to. Note the page's terms and what it introduces where (H3, V8).
2. **Check every claim against the code** (S1). For each prop, type, default, condition and behaviour the diff states, find the code at the SDK commit that makes it true. When reading isn't enough (ordering, rendering, CSS matching), write a throwaway test or a small repro against that commit. A claim you couldn't confirm is reported as unverified, not as wrong.
3. **Check against the rules.** Go through rules.md group by group (S, P, H, V, T, C, I, L, and RX for React pages) over the changed text. Existing text the diff doesn't touch is out of scope, unless the change makes it wrong.
4. **Look for stale pages** (P4, K9). A page the diff didn't touch is a finding when the change makes it wrong.
5. **Run the checks** K1–K9 (and RX6 for React pages) without writing: `npx prettier --check`, not `--write`; `check:duplicates` as K9 describes for uncommitted or committed changes; K1 and K2 also on the untracked pages; for K8, only the read-only check K8 describes, never the `docs-sync` skill, which writes tests. For every check: a failure on a page or fence the change doesn't touch that also fails on the base goes under "Seen, out of scope". Every other failure is a finding.
6. **Check the links** (L3): every new or changed `#anchor` against the target page's heading slugs.
7. **Report** in the format below. When asked to verify fixes, rerun only the steps the fixes touch and report each earlier finding as fixed or not.

## Severity

| Severity    | Meaning                                                                 | Rule IDs                                                                                                  |
| ----------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Blocker** | The page is wrong or broken: a reader following it gets a wrong result. | S1, P4, C1, C2, I1, L3, K1–K9, RX6                                                                        |
| **Major**   | The page misleads or can't be followed without guessing.                | S2, S3, S5, P1, H3, V2, V3, V6, V7, T1–T6, I3, L1, G3, RX2, RX3                                           |
| **Minor**   | A rule is broken, but the meaning is still clear.                       | S4, P2, P3, P5, H1, H2, H4–H7, V1, V4, V5, V8, T7, C3–C5, I2, I4, L2, L4, G1, G2, G4, RX1, RX4, RX5, RX5a |
| **Nit**     | Wording or polish, no rule broken.                                      | none                                                                                                      |

RX7 is never a finding. A finding can be raised one level when its consequence is worse than the default, for example a T1 gap that makes a sample impossible to follow. Say why.

## Output

One entry per finding, most severe first:

- **Severity:** blocker, major, minor or nit, from the table in [Severity](#severity).
- **Where:** `file:line`, relative to the docs folder.
- **Rule:** the rule ID, "claim" for a claim the code contradicts, or "none" for a nit.
- **What:** the quoted text, and what is wrong with it.
- **Scenario:** for a claim, the concrete case where the page and the code disagree (inputs, then what the page says, then what happens).
- **Fix:** the text or change you propose.

Then one line per rule group with no findings: "Nothing found in H (structure)." Then the claims you couldn't verify, and how you tried.

Keep the report under the length the requester asked for. Post findings to a PR only when asked, and post only the ones you verified (step 2).

## Known non-issues

Don't report these:

- Text the diff doesn't touch and the change doesn't make wrong (step 3).
- What RX7 lists.
- A finding the brief or the requester says Martin decided to keep as is.
- A pre-existing problem the rules forbid but the change didn't introduce. List it at the end as "Seen, out of scope" instead, so it can be filed.

Report these all the same: the cases RX2 and K5 name, which look like existing conventions or passing checks but aren't.
