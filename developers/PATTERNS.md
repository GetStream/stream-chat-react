# SDK patterns

The patterns stream-chat-react follows, with the code that shows each one. Use them when you write a
change, and check a pull request against them when you review one. The `react-pr-review` skill
(`.agents/skills/react-pr-review/SKILL.md`) refers to the sections below by name.

`AGENTS.md` keeps the short rules for agents. This page explains each pattern, points to an example
in `src/`, and says what to avoid. Where `AGENTS.md` already has the detail, the section links to it.
Older code that does not follow a pattern yet is listed in "Known exceptions", so it is not copied.

## Where logic lives

`stream-chat` (the LLC) owns the data and its rules. This package renders that data and binds user
actions to LLC methods.

- **In the LLC:** state, pagination, sorting, dedupe, WebSocket event handling, optimistic updates,
  retries, offline queueing, reconnect recovery, error classification.
- **In React:** rendering, layout, focus, scrolling, keyboard navigation, dialogs, translations,
  and state that exists only for the UI (which popover is open, which audio player plays).

A quick test: would the React Native SDK need the same logic? Then it belongs in the LLC. Open a
stream-chat-js ticket instead of adding it here.

Before adding logic near an LLC object, check what the LLC already owns. The `llc-services` skill in
stream-chat-js maps it: `.claude/skills/llc-services/SKILL.md` in
[GetStream/stream-chat-js](https://github.com/GetStream/stream-chat-js/blob/master/.claude/skills/llc-services/SKILL.md).

**Avoid:** a cursor or page list next to a paginator, a `client.on()` listener that filters by
`cid` to keep its own copy, a retry loop, an optimistic write with rollback next to
`messageOperations`.

## Reading state

Read an LLC store with `useStateStore(store, selector)`
([`useStateStore.ts`](../src/store/hooks/useStateStore.ts)). The hook compares the selector's result
key by key with `===` and re-renders only when a key changes.

- Define the selector at module scope, so its reference never changes. Example: `selector` in
  [`ThreadList.tsx`](../src/components/Threads/ThreadList/ThreadList.tsx).
- When the selector needs a prop, wrap it in `useCallback` with that prop as its dependency.
  Example: `useDialogIsOpen` in [`useDialog.ts`](../src/components/Dialog/hooks/useDialog.ts).
- Return a small flat object with only the fields the component renders. A field the selector does
  not pick never re-renders the component.
- A field that builds a new array or object on each call (`.map()`, a spread, `?? []`) differs on
  every store change and re-renders the component each time. Use a module-level constant as the
  empty fallback (`noThreads` in `ThreadList.tsx`).
- `store.getLatestValue()` is not reactive. Use it in handlers and effects, not to decide what to
  render.

**Avoid:** copying store values into `useState`, an effect that syncs a store into React, a
selector that returns the whole state of a large store. Returning a small store whole is fine when
every field is rendered.

## Writing state

Change LLC state by calling LLC methods. The LLC applies the result and the WebSocket events, and
`useStateStore` delivers the update.

- Load more: `messagePaginator.toTail()` / `toHead()`
  ([`MessageList.tsx`](../src/components/MessageList/MessageList.tsx)), `paginator.toTail()`
  ([`ChannelList.tsx`](../src/components/ChannelList/ChannelList.tsx)).
- Send and edit: through the composer (see "Composer").
- Mark read: `client.messageDeliveryReporter.throttledMarkRead(thread ?? channel)`
  ([`useMarkRead.ts`](../src/components/MessageList/hooks/useMarkRead.ts)).

Two stores are set from React on purpose: the paginator's `unreadStateSnapshot` (`useMarkRead.ts`),
and the composer's stores when a cancelled edit restores the text from before the edit
([`preEditSnapshot.ts`](../src/components/MessageComposer/preEditSnapshot.ts)).

**Avoid:** writing messages into `channel.state`, reordering a paginator's items, `partialNext` or
`next` on any other store the LLC owns.

## UI-only state

State that only the UI needs, and that several components share, lives in a React-side class with a
`StateStore`, read with `useStateStore` like LLC state. Examples:
[`DialogManager`](../src/components/Dialog/service/DialogManager.ts) (open dialogs),
[`AudioPlayer`](../src/components/AudioPlayback/AudioPlayer.ts) and `AudioPlaybackArbiter` (audio
playback). State used by one component stays in `useState`.

Import `StateStore` from `@stream-io/state-store`, never from `stream-chat` (`AGENTS.md`, "Where
`StateStore` comes from").

## Missing data is a state

A component whose data is loading, missing or failed renders that state: a skeleton, a "not
found" message, an error with a retry. Lists do the same through their shared slots (see "List
states"). A component does not close, navigate or reset from an effect to get rid of such a state.

Its inputs carry what it needs to load its own data. A member panel gets the channel and the user
id. It does not look the member up in whatever channel another part of the layout holds, which
changes without it.

**Avoid:** an effect that closes or navigates because data is missing; a panel that reads its
context from a sibling slot.

## Channel or thread

The same components render a channel and a thread. Hooks resolve the thread first, then the
channel:

- `useChannel()` ([`useChannel.ts`](../src/context/useChannel.ts)): the thread's channel, else the
  `Channel` subtree's.
- `useMessagePaginator()` ([`useMessagePaginator.ts`](../src/hooks/useMessagePaginator.ts)): the
  thread's replies, else the channel's messages.
- `useMessageComposerController()` (see "Composer").

A component gets the `Thread` instance from where it renders:

- Inside a `<Thread>` subtree: `useThreadContext()`
  ([`ThreadContext.tsx`](../src/components/Threads/ThreadContext.tsx)). It returns `undefined` in a
  channel's subtree, which is how a shared component tells a thread from a channel (see
  [`useDeleteHandler.ts`](../src/components/Message/hooks/useDeleteHandler.ts)).
- Inside a thread list item: `useThreadListItemContext()`
  ([`ThreadListItem.tsx`](../src/components/Threads/ThreadList/ThreadListItem.tsx)).
- From the layout, outside any thread subtree: `useSlotThread()` or `useSlotThreads()` from
  `stream-chat-react/slot-layout`
  ([`useSlotEntity.ts`](../src/plugins/SlotLayout/hooks/useSlotEntity.ts)).

A thread to render comes from `client.threads.ensure()` or `client.threads.get()`, so the
`ThreadManager` registers it and it receives events. Its state is read with
`useStateStore(thread.state, selector)`.

A feature in the message list or composer must work in both. It must also work in both lists,
`MessageList` and `VirtualizedMessageList`.

**Avoid:** reading `channel.messagePaginator` directly in shared components, assuming replies are
in the channel's list. Passing the thread down as a prop through a `<Thread>` subtree, or building
a `Thread` with `new Thread(…)` in a component instead of getting it from `client.threads`.

## Composer

The `stream-chat` `MessageComposer` owns the text, attachments, polls and drafts. The details are in
`AGENTS.md`, "Composer state". In short:

- `useMessageComposerController()`
  ([`useMessageComposerController.ts`](../src/components/MessageComposer/hooks/useMessageComposerController.ts))
  picks a supplied composer, else the thread's, else the channel's. It registers the composer's
  subscriptions for the component's lifetime and caches composers that edit a message.
- Custom submit controls use `useMessageComposerSubmitFn()`, so they send or update exactly like the
  send button and the Enter key.
- A supplied composer belongs to whoever supplied it. The SDK clears only the channel's and the
  thread's own composers.

## Instance identity

Depend on the instance (`channel`, `thread`, `messageComposer`), not on `channel.cid`. Two `Channel`
instances can share a `cid`, for example after `disconnectUser()` and a reconnect. A subscription
bound to `cid` would stay on the old instance. See `AGENTS.md`, "Critical gotchas & invariants".

## Subscriptions

Subscribe in an effect and return the cleanup from the same effect.

- LLC managers: `registerSubscriptions()` on mount, `unregisterSubscriptions()` (or the returned
  release function) on unmount. Example: [`useChat.ts`](../src/components/Chat/hooks/useChat.ts),
  `useMessageComposerController.ts`.
- Events: `channel.on(type, handler)` and `client.on(type, handler)` return a subscription; call
  `subscription.unsubscribe()` in the cleanup. Example: `useMarkRead.ts`.
- StrictMode runs the cleanup and the effect again while the component stays mounted. Cleanup must
  leave the state so the next run works. Example: `useDialog` defers the dialog's removal
  ([`useDialog.ts`](../src/components/Dialog/hooks/useDialog.ts)).

**Avoid:** subscribing during render, a listener without cleanup, an effect whose dependencies miss
the instance it subscribes to.

## Contexts

- A context whose provider is required uses `requireContext()`
  ([`requireContext.ts`](../src/context/requireContext.ts)), which throws an error naming the hook
  and the provider. Example: `useMessageContext()` in
  [`MessageContext.tsx`](../src/context/MessageContext.tsx).
- An optional context returns `undefined` or a documented empty value outside its provider, and
  callers handle it. Example: `useThreadContext()` returns `undefined` outside a thread.
- A provider memoizes its value with `useMemo` and stable dependencies. Example:
  [`WithComponents.tsx`](../src/context/WithComponents.tsx).

**Avoid:** a context that holds a copy of LLC state. Pass the instance and let consumers read its
stores.

## Customization

- **Replaceable UI** is a slot in `ComponentContextValue`
  ([`ComponentContext.tsx`](../src/context/ComponentContext.tsx)). The component that renders it
  reads the slot with its default at the read site:
  `const { MessageUI = DefaultMessageUI } = useComponentContext();`
  ([`Message.tsx`](../src/components/Message/Message.tsx)). Integrators set slots with
  `<WithComponents overrides={…}>`.
- **Icons** come from `useComponentContextIcons()`, which fills every slot with a default.
- **Requests** are customized with request handlers on `client.config`, not with props.
- `Channel`, `Thread`, the message lists and `MessageComposer` take no component props. The few
  render-function props that remain (`renderText`, `renderMessages`) are not a model for new ones.

**Avoid:** a new `Custom…` prop on a top-level component, a boolean prop that switches between two
built-in UIs.

## Memoization

- Messages are memoized at two levels in [`Message/utils.tsx`](../src/components/Message/utils.tsx).
  `areMessagePropsEqual` compares the props of `Message`. `areMessageUIPropsEqual` compares the
  `MessageContext` value that the default `MessageUI` renders. A new prop or context field that
  neither comparator checks never updates the message.
- A callback passed down or listed as a dependency, which must not change on every render, uses
  `useStableCallback()` ([`useStableCallback.ts`](../src/utils/useStableCallback.ts)). Prefer
  `useCallback` when it works. Never use it for a function that returns elements, and never call it
  during render: it reads a ref set during render.
- No new object or array literal goes into a memoized child or a context value on each render.

## List states

Every paginated list shows its empty, loading, error and end states through the shared slots in
`ComponentContextValue`: `ListEmptyUI`, `ListFirstPageLoadingUI`, `ListLoadErrorUI`,
`ListLoadingNextPageUI` and `ListEndReachedUI`. The first-page error comes from
`getFirstPageLoadError()`, the retry from `useFirstPageLoadRetry()`
([`ListStates/`](../src/components/ListStates/)).

**Avoid:** a list with its own spinner, empty state or error message.

## Errors and notices

- Tell the user about a failure or a result with `useNotificationApi().addNotification()`
  ([`useNotificationApi.ts`](../src/components/Notifications/hooks/useNotificationApi.ts)). It
  targets the panel the user is in. Pass `emitter`, `message`, `severity`, and a `type` of the form
  `domain:entity:operation:status` (or an `incident`, from which the `type` is built), so
  translations and integrators can route the notice.
- A list's load error comes from its paginator's `lastQueryError`. Report it with
  `useAddNotificationOnError()`
  ([`useAddNotificationOnError.ts`](../src/components/Notifications/hooks/useAddNotificationOnError.ts)).
  Example: `ThreadList.tsx`, `ChannelList.tsx`.
- A failed message shows its failed state from the message itself (`status: 'failed'`), set by the
  LLC.
- A notice targets the panel of the nearest `NotificationTargetProvider`
  ([`NotificationTargetContext.tsx`](../src/components/Notifications/NotificationTargetContext.tsx));
  a component that owns a panel wraps its subtree in one (example: `ThreadList.tsx`). A notice
  `stream-chat` publishes is routed by its tags and `origin.context` instead
  (`getNotificationTargetPanels()` in
  [`notificationTarget.ts`](../src/components/Notifications/notificationTarget.ts)).
- A thread's notice shows only in that thread, or in the `channel` panel while the thread is closed
  ([`notificationThread.ts`](../src/components/Notifications/notificationThread.ts)). Every other
  target waits for a list of its panel and never falls back.

**Avoid:** a component-local error list or toast, calling `client.notifications` directly from a
component (the notice gets no target panel), matching error messages by their English text.

## Dialogs and popovers

Menus, popovers and modals open through the dialog manager: `useDialog()` /
`useDialogOnNearestManager()` for the dialog, `DialogAnchor` to place it, `useDialogIsOpen()` to read
whether it is open ([`useDialog.ts`](../src/components/Dialog/hooks/useDialog.ts),
[`DialogAnchor.tsx`](../src/components/Dialog/service/DialogAnchor.tsx)). The manager keeps the order
of stacked dialogs and closes the others when a dialog opens with `closeRest` (`toggle` with
`closeAll`). `DialogPortal` handles clicks outside.

**Avoid:** an `isOpen` `useState` and a hand-made click-outside listener for a popover.

## Layout

`Channel` renders no layout. Layout comes from the integrator or from `ChatView` slots in the
`slot-layout` plugin ([`ChatView.tsx`](../src/plugins/SlotLayout/ChatView.tsx),
`useSlotChannels()`, `ThreadSlot`).

## Files, exports and plugins

- A component folder holds the component, its `hooks/`, `styling/`, `utils`, `__tests__/` and an
  `index.ts` (`AGENTS.md`, "Code organization standards").
- Public API is what the entry's `index.ts` re-exports. Adding or removing an export is an API
  change.
- A plugin is a separate entry point, wired in five places: its folder under `src/plugins/` with an
  index, an entry in `vite.config.ts`, an `exports` path and a `typesVersions` entry in
  `package.json`, and, when it has styles, its own target in the `build-styling` script.
- The main entry never imports from `src/plugins/`.

## Deprecations

A public API that is replaced stays for the rest of the major. It gets `@deprecated` with the
replacement and a reason, and is removed in the next major (`developers/DEPRECATIONS.md`).

## Styling

- Each component's SCSS lives in its `styling/` folder, with an `index.scss` registered in
  [`src/styling/index.scss`](../src/styling/index.scss). A plugin with styles builds its own
  stylesheet instead.
- Class names use the `str-chat__` prefix and BEM, written out in full
  (`.str-chat__badge--variant-primary`), so they can be searched. Example:
  [`Badge.scss`](../src/components/Badge/styling/Badge.scss).
- Colors, radii and type come from tokens (`var(--str-chat__…)`). The dark theme works through the
  same tokens.
- Static styling never goes in an inline `style`. Inline `style` is for values computed at runtime
  (position, size, progress), preferably by setting a `--str-chat__…` custom property.
- **State modifier classes.** A UI state the SDK decides (empty, covered, hidden, active) is a BEM
  modifier class on the element the SDK renders (`str-chat__chat-view__slot--empty`), with its
  default styles in the SDK stylesheet. Integrators restyle the state from their own layer. A
  state is never toggled through an inline `style`, which only `!important` can override. The
  class follows the SDK's own state, not a DOM guess such as `:empty`. Make the safe state the
  default: when only one of several elements shows, the default hides and the modifier shows
  (`str-chat__chat-view__slot-layer--top`), so a missing class never shows them all. Modifiers
  are kebab-case.
- No `!important`, except to override a third-party library's inline style or for reduced motion.
  Integrators override through CSS layers (`AGENTS.md`, "Styling architecture").

## Translations, accessibility, React versions

- Translations: `AGENTS.md`, "i18n system". Keys are dotted, with the English copy inline.
- Accessibility: reuse the hooks in [`src/a11y/`](../src/a11y/) (`useListboxKeyboardNavigation`,
  `useVirtualizedListboxKeyboardNavigation` for virtualized lists) and the announcer in
  [`src/components/Accessibility/`](../src/components/Accessibility/) (`useAriaLiveAnnouncer`). New
  interactive UI has an `axe` check in its test.
- React 17, 18 and 19: `AGENTS.md`, "React version compatibility".

## Tests

- Tests live in the module's `__tests__/` and use `src/mock-builders`: a real LLC client
  (`initClientWithChannels()`, or `getTestClientWithUser()` with `useMockedApis()`), events from
  `src/mock-builders/event/`, and the real tree (`<Chat>`, `<Channel>`, the component).
- New tests mock methods on the client or channel, not whole modules or objects. Older tests that
  mock whole modules (`context`, `stream-chat`) are not a model.
- A test must fail when the rule it covers is broken. Break the rule once and run it.

## Readable code

- Code explains itself through names. A variable, function or prop name says what it holds or does
  (`isCoveredByLayer`, not `flag` or `check`).
- A rule reads as named code. A condition used once is a well-named local variable. A condition
  used in several places is one named helper. An intermediate result that would need a comment
  gets a named variable instead.
- No special case stacked on another, no duplicated blocks.
- A comment is for what the code cannot say: why it is written this way (a constraint, a browser
  quirk, a decision). A comment that restates the code is deleted. Prefer renaming or extracting a
  variable over adding a comment.
- Comments are short: one or two lines. JSDoc is a sentence or two on what the unit does, plus
  `@param` / `@returns` only where the name and type don't already say it. `@example` is for
  public API only.
- Comments say what the code is for, not how it got there (no "now", "previously", "fix for").
  JSDoc describes the whole contract.

For example, instead of:

```ts
// show the placeholder when no slot has a binding with a renderer and no layer is open
if (!slots.some((s) => s.binding && registry.has(s.binding.kind)) && layers.length === 0) {
```

write:

```ts
const someSlotShowsABinding = slots.some((slot) => isShowingBinding(slot, registry));
const hasOpenLayer = layers.length > 0;
if (!someSlotShowsABinding && !hasOpenLayer) {
```

## Known exceptions

Code that predates a pattern. Do not copy it; moving it to the pattern is welcome.

- `Form/Dropdown.tsx` and the emoji picker (`plugins/Emojis/EmojiPicker.tsx`) keep their own open
  state and click-outside listener instead of the dialog manager.
- `usePinHandler.ts` pins and unpins with its own optimistic write and rollback, which belongs in
  the LLC.
- `useMessageAlsoSentInChannelNavigation.ts` and `SearchResultItem.tsx` call
  `client.notifications.addError()` directly. Several message hooks still report through the
  `notify` / `getErrorNotification` props.
- `useChat.ts` keeps the user's mutes in React state, and `useManagePollVotesRealtime.ts` keeps its
  own vote list from poll events.
- Some selectors use `?? []` as a fallback (`MessageList.tsx`, `VirtualizedMessageList.tsx` and
  others), and some providers pass an inline value without `useMemo`.
