# Message list scroll scenarios

Scroll behavior in `<MessageList/>` and `<VirtualizedMessageList/>` breaks easily, and jsdom cannot
show it: it has no layout. Any PR that touches a message list, its scroll hooks, message rendering
(heights), the composer's height, attachments, images or the paginator runs every scenario below in
the browser, on the head and on the base.

## Run each scenario in

- **Both lists:** Settings (gear) → General → Message list → Standard, then Virtualized.
- **Both hosts:** a channel, and a thread's replies (open a thread from a message with replies).
- **Both anchoring modes:** Chromium as is (it keeps the scroll position itself when content above
  the viewport changes), and Chromium with
  `.str-chat__message-list-scroll { overflow-anchor: none }` injected. The second stands in for
  browsers without scroll anchoring. iOS flings need a real device: mark those Unverified.

Skip a combination only when the PR cannot reach it, and say why in the plan (for example,
`<VirtualizedMessageList/>` does not use `useScrollLocationLogic`). Scenarios 2 and 19 do not
apply to threads. Scenario 20 in a thread is Unverified: the panel fakes only the channel query.

The standard `<MessageList/>` does not keep itself at the bottom when content or the window
resizes (scenarios 4, 13 and 21), apart from the typing indicator and a new reaction or reply on
the last message. Judge those by head against base: a failure on both is pre-existing.

## How to set up the cases

- **A real channel with history:** several pages of messages, some with images, and threads. Use
  it for scenarios 2, 4, 6, 9–19 and 21, and for every thread case.
- **The Pagination Scenarios test channel** (⚡ Actions menu → Pagination Scenarios) is filled with
  as many messages as needed without touching the server. It suits scenarios 1, 3, 5, 7, 8 and
  20, and its "Jumps & stale head" group covers 15–17 without images. It has no images and no threads, only this tab can post to it, `markRead` is off on it, and
  the API refuses UI actions on its `sim-*` messages.
- **Another member:** open a second tab with `?user_id=<another member's id>`, and send from it to
  make messages arrive live. The example fetches a token for any user id only with the public
  demo key or the shared-chat-redesign key. The second tab also overwrites `localStorage.user_id`,
  so reloading the first tab can switch its user; keep `?user_id=` in both URLs.
- **A message arriving without a second tab:** the vite example exposes `window.streamDebug`.
  Deliver a `message.new` event locally with `streamDebug.client.dispatchEvent(…)` (see the
  skill's "Simulate state with `window.streamDebug`"). It suits scenarios 10 and 12–14. Use a real
  message from the second tab when the scenario checks marking read (9), since the read request
  goes to the server.
- **Late layout:** images that finish loading late. Use real image messages, or inject a script
  that grows a message's height over about a second after a page lands.
- **Measurements:** read `scrollTop`, `scrollHeight` and the top visible message from the list's
  scroll element, `.str-chat__message-list-scroll` (in a thread, the one inside the thread panel).
  Generic selectors such as `.str-chat__infinite-scroll-paginator` match the channel list first.
  Record numbers, not impressions.
- **Run in the visible browser pane.** A hidden pane slows `requestAnimationFrame` to about 2
  frames per second, which stretches every timed restore. Check with `tabs_context` before each
  run. A headless browser is not evidence (see the skill's "Browser setup"): a scenario that did
  not run in the visible pane is Unverified.

## Scenarios

Each gives the start state, the action, and what must happen. "Stays" means the message the user is
reading does not move on screen by more than a few pixels.

### Opening

1. **Open a channel with more than a page of messages.** The newest message is at the bottom. No
   older page loads by itself.
2. **Open a channel with unread messages.** The unread separator is shown and stays after the
   channel is marked read on open. When the separator is above the viewport, the unread
   notification shows, and its jump goes to the first unread message. Channel only: threads have
   no unread notification.
3. **Open an empty channel, and one with fewer messages than fit on screen.** No loading loop, no
   repeated requests.
4. **Content finishes loading after the list opens** (images, link previews, fonts). The list stays
   at the newest message.

### Older pages

5. **Scroll to the top.** An older page loads and the message being read stays. Repeat for three
   pages in a row.
6. **The same, with images in the new page that finish loading late.** The message being read
   stays.
7. **Keep scrolling while a page loads.** The restore uses the latest scroll position. Reaching the
   top again loads the next page, and that page also keeps the place. Until
   [REACT-1560](https://linear.app/stream/issue/REACT-1560) lands, a scroll made while the
   position is being restored (for up to 1.2 s) is undone. A failure on both head and base there is
   pre-existing.
8. **Reach the oldest message.** Loading stops. No further requests.

### New messages

9. **At the bottom, another member sends a message.** The list follows it, and the channel is
   marked read.
10. **Scrolled up, another member sends a message.** The list stays. The new-messages notification
    or the scroll-to-latest button shows the count. The channel is not marked read.
11. **Scrolled up, with the newest messages loaded, the user sends a message.** The list goes to
    the bottom. It does not after a jump to older messages, or while an older page loads.
12. **At the bottom, the last message gets a reaction or a thread reply.** The list stays at the
    bottom while the message grows.
13. **At the bottom, the typing indicator appears, or the composer grows** (several lines, an
    attachment preview). The newest message stays visible.
14. **A message above the viewport is edited or deleted.** The message being read stays.

### Jumps

15. **Jump to a message that is not loaded** (a search result, a quoted message, a pinned message).
    The list shows it, highlighted.
16. **From the jumped-to page, scroll down towards the newest messages.** Each newer page loads
    below, and the message being read stays: the list does not jump. Continue until the newest
    messages are loaded. Reaching them does not move the list either, and does not scroll it to the
    bottom. Repeat with images in the new pages that finish loading late.
17. **From the jumped-to page, scroll up towards the oldest messages.** Each older page loads
    above, and the message being read stays: the list does not jump. Repeat for three pages, and
    with images that finish loading late.
18. **Scroll-to-latest button after a jump.** It goes to the newest message.
19. **Jump to the first unread message** from the unread notification.

### Reconnect

20. **A reconnect across a gap.** On the test channel, open Manual controls in the Pagination
    Scenarios panel: clear "online (events arrive)", add more than a page, then Reload. The list
    shows the newest messages or keeps the user's place, by the panel's rules. Run its "On screen:
    the message list" and "Reconnect & gaps" groups too; their ✓/✗ checks read the real paginator
    and the list on screen. Going offline in DevTools does not make a gap: the socket reconnects
    within seconds.

### Layout

21. **Resize the window, and open and close the thread panel.** A list at the bottom stays at the
    bottom. A list scrolled up keeps the message being read.

## Recording results

One row per scenario and combination: head result, base result, and the evidence (the numbers
read, a screenshot). A scenario that fails on the head and passes on the base is a regression. One
that fails on both is pre-existing: report it, but it does not block the PR.
