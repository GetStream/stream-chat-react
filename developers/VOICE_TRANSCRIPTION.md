# Voice note transcription: build and architecture overview

Developer notes on how voice note transcripts work in `stream-chat-js` (the LLC) and `stream-chat-react`: the backend contract, the UI states, the architecture and how to build and test it.

## 1. Status

| Part                                                                | State                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------ |
| Backend                                                             | Available; Stream enables it per app.                  |
| LLC types (`voice_transcript`, `voice_transcription`)               | Released in `stream-chat` 10.3.0.                      |
| LLC on-demand API (`transcribeMessage`, `transcribe-voice-message`) | On `stream-chat-js` `master`, not released.            |
| React: show the transcript text                                     | Implemented on `feat/voice-note-transcript` (phase 1). |
| React: collapse, full transcript modal, language line               | Implemented on `feat/voice-note-transcript` (phase 2). |
| React: unavailable and no-speech states, language opt-in            | Implemented on `feat/voice-note-transcript` (phase 2). |
| React: pending ("Transcribing…"), on-demand Transcribe              | Planned (phases 3 to 5).                               |

## 2. Sources

- API docs: https://getstream.io/chat/docs/javascript/voice-transcription/

## 3. Backend contract

### Data

`voice_transcript` on a `voiceRecording` attachment (generated `AttachmentTranscriptResponse`):

| Field                            | Meaning                                                                                                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status?: string`                | `pending` (queued, no other fields), `completed` or `failed`. Transcripts stored before the field existed have no status and are final.                                                                                      |
| `text?: string`                  | The transcript. Set when `status` is `completed`; missing when there was no speech.                                                                                                                                          |
| `languages?: { code: string }[]` | Detected languages. Missing when unidentified.                                                                                                                                                                               |
| `error?: string`                 | Set when `status` is `failed`: `too_large`, `unsupported_format` or `unavailable`. Older transcripts may carry `fetch_failed`, `blocked_url`, `invalid_response` or `provider_error`. Treat unknown values as `unavailable`. |

A recording without `voice_transcript` was not queued: transcription is off for the channel or the app, or the message predates it.

`stream-chat` 10.5.0's generated type does not declare `status` yet; React reads it through `VoiceTranscript` (`src/components/Attachment/VoiceRecordingTranscript/types.ts`) until the LLC types are regenerated.

### Flow

1. The client sends a message with a `voiceRecording` attachment that has an `asset_url`. Stream's SDKs already do this.
2. When transcription is on for the channel, the server sets `voice_transcript: { status: 'pending' }` on the recording before storing the message, so the send response and `message.new` already carry it.
3. The server transcribes each recording, replaces the pending value with the `completed` or `failed` transcript and sends `message.updated` (no push notification). Thread replies are transcribed too.
4. Temporary failures are retried by the server. When the retries run out, the transcript is stored as `failed` with `error: 'unavailable'`, so a recording never stays pending.

Not transcribed: other attachment types, recordings without `asset_url`, channels with transcription off, deleted messages, and message types other than `regular` and `reply`.

Clients cannot write `voice_transcript`; the server ignores it. An edit that keeps the same file keeps the transcript; replacing the file transcribes the new one.

### Switches

- Per app: Stream enables voice transcription for the app.
- Per channel type: `voice_transcription: true` (default `false`), set server-side with `updateChannelType`.
- Per channel: `config_overrides.voice_transcription` overrides the channel type in either direction.
- Turning it on does not transcribe older recordings. Turning it off stops pending ones.

### On demand

- `client.transcribeMessage({ id })` → `POST /api/v2/chat/messages/{id}/transcribe`, returns `{ duration }`. Generated in `src/gen/chat/ChatApi.ts`; `StreamChat` extends `ChatApi`.
- Works without the channel's `voice_transcription` setting.
- Gated by the own capability `transcribe-voice-message` (`ChannelOwnCapability.TRANSCRIBE_VOICE_MESSAGE`).
- The server does not store a pending status for an on-demand request; only the requesting client knows it is waiting.
- The result arrives the same way: `message.updated` with `voice_transcript`.

### Limits

- 25 MiB per recording.
- Formats: AAC (Stream SDK voice notes), M4A, MP4, MP3, WAV, WebM, OGG, FLAC.
- Language is detected automatically. Supported: af, ar, hy, az, be, bg, ca, zh, cs, da, nl, en, et, tl, fi, fr, gl, de, el, hi, hu, id, it, ja, ko, lv, lt, mk, no, fa, pl, pt, ro, ru, sr, sk, sl, es, sv, th, tr, uk, vi. Others are best effort.
- Usage is billed as `transcription_seconds`, rounded up per recording.

## 4. Design spec

All sections are drawn with the mobile components. On the web, the "sheet" is a modal.

| Section            | Spec                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transcript         | Under the player, inside the same bubble. Header: sparkle icon, **Transcript**, chevron on the right. With a transcript the player's bottom padding is 2 instead of 8. Collapsed clamps the text to 3 lines; tapping the header expands it in place. The chevron is hidden for short transcripts (decided by character count, see below). It shows automatically once it arrives. |
| States             | Pending: muted, shimmering "Transcribing…" while `status` is `pending`. Failed: muted "Transcript unavailable", final, no retry. No speech: muted "No speech detected" for a final transcript without text, no retry. No transcript (e.g. older messages): no block.                                                                                                              |
| Caption            | Player and transcript share the tinted container; the caption stays below it. The transcript text is smaller than the caption.                                                                                                                                                                                                                                                    |
| Long transcript    | Expanded stops at 12 lines; longer transcripts (by character count) show a "View full transcript" link that opens the full text in a sheet (a modal on the web).                                                                                                                                                                                                                  |
| Language           | Off by default (`showLanguage`). When on, lists every detected language ("Transcribed in English, Spanish, German") below the text, above "View full transcript".                                                                                                                                                                                                                 |
| Request transcript | Without a transcript, "✦ Transcribe" requests one; while the request runs it shows "Transcribing…".                                                                                                                                                                                                                                                                               |

### Character count instead of line count

Line counts are known only after the text renders, so the chevron and "View full transcript" would appear a frame late on every platform. Both are decided by the transcript's character count instead; CSS still does the visual clamping. React defaults: `COLLAPSED_TRANSCRIPT_CHARACTER_LIMIT = 120`, `EXPANDED_TRANSCRIPT_CHARACTER_LIMIT = 480`, overridable through the `collapsedCharacterLimit` and `expandedCharacterLimit` props.

A short transcript is never clamped, so text cannot be cut off without a control to reveal it.

## 5. Architecture

### 5.1 Data flow

```
                         server
                           │  message.new / message.updated (attachment.voice_transcript)
                           ▼
 LLC   Channel._handleChannelEvent
         ├─ messagePaginator.ingestItem(message)          (channel list)
         ├─ thread messagePaginator (via client.threads)  (thread replies)
         └─ voiceTranscriptionRequests.reflectMessage()   (phase 4: clears an on-demand request)

       channel.state       ── ownCapabilities              (phase 4: transcribe-voice-message)
       client.transcribeMessage({ id })                    (phase 4)
                           │
                           ▼  useStateStore(store, selector)
 React MessageList → Message → Attachment → AttachmentContainer → VoiceRecordingContainer
         → VoiceRecording → VoiceRecordingPlayer
              ├─ VoiceRecordingPlayerUI        (play, waveform, speed)
              └─ VoiceRecordingTranscript      (ComponentContext slot, NullComponent turns it off)
                    └─ status → text | pending | unavailable | no speech | transcribe button | nothing
```

The paginators already re-emit the updated message, so the attachment re-renders with its transcript without new event code in React. Automatic transcription needs no client state: whether a recording is pending comes from `voice_transcript.status`.

### 5.2 Ownership

| Concern                        | LLC                                                       | React                                 |
| ------------------------------ | --------------------------------------------------------- | ------------------------------------- |
| Transcript data and its types  | Generated `Attachment.voice_transcript`                   | Reads it from the attachment          |
| Can the user request one       | `channel.state.ownCapabilities`                           | Reads it with a selector              |
| On-demand request and its wait | `transcribeMessage` + a request store per channel         | Calls the store, renders its state    |
| What to show                   | Pure `getVoiceTranscriptStatus()`                         | Maps the status to a view             |
| Errors of a request            | `client.notifications.addError` with a typed notification | Translator for that notification type |
| Layout, clamping, modal, a11y  |                                                           | All of it                             |

Keeping the on-demand request state in the LLC lets it survive virtualized rows remounting, and React Native gets the same behaviour.

### 5.3 LLC (`stream-chat-js`)

| File                                                       | Change                                                                                                                                                                                                                                                             | Phase        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| `src/gen/*`                                                | `transcribeMessage`, `TranscribeMessageResponse`, `TRANSCRIBE_VOICE_MESSAGE` (already on `master`); `status` on `AttachmentTranscriptResponse` once the types are regenerated                                                                                      | release only |
| `src/voiceTranscription/constants.ts`                      | `VoiceTranscriptError` and `VoiceTranscriptStatus` const objects with same-named types                                                                                                                                                                             | 3            |
| `src/voiceTranscription/utils/getVoiceTranscriptStatus.ts` | `({ attachment, isRequested, canRequest }) → VoiceTranscriptStatus`                                                                                                                                                                                                | 3            |
| `src/voiceTranscription/VoiceTranscriptionRequests.ts`     | `StateStore<{ requestedMessageIds: string[] }>`; `request(messageId)` calls `client.transcribeMessage`, `reflectMessage(message)` clears an id once its recordings carry a final `voice_transcript`; a failed request clears the id and adds an error notification | 4            |
| `src/channel.ts`                                           | `channel.voiceTranscriptionRequests`; the `message.updated` case calls `reflectMessage`                                                                                                                                                                            | 4            |
| `src/notifications`                                        | Notification type for a failed request, e.g. `api:message:transcribe:failed`                                                                                                                                                                                       | 4            |
| `src/index.ts`                                             | Export the constants, the util and the store type                                                                                                                                                                                                                  | 3, 4         |

Statuses: `transcribed`, `pending`, `unavailable`, `noSpeech`, `requestable`, `none`.

```
voice_transcript.text                                        → transcribed
voice_transcript.error, or status failed                     → unavailable
status pending                                               → pending
requested on demand and still waiting                        → pending
status completed, or no status, without text                 → noSpeech
no transcript and the user has transcribe-voice-message      → requestable
otherwise                                                    → none
```

`messageComposer.ts` (`subscribeMessageUpdated`) calls `initState({ composition: event.message })` when the updated message is the one being edited, so a transcript landing mid-edit must not wipe the edit.

### 5.4 React (`stream-chat-react`)

Target layout once phases 3 to 5 land:

```
src/components/Attachment/VoiceRecordingTranscript/
├── VoiceRecordingTranscript.tsx            # text, header, language line, full transcript modal (phase 2)
├── VoiceRecordingTranscriptHeader.tsx      # sparkle, title, chevron toggle (phase 2)
├── VoiceRecordingTranscriptLanguage.tsx    # "Transcribed in English" (phase 2)
├── FullTranscriptViewer.tsx                # Modal slot + Dialog Viewer (phase 2)
├── TranscriptPending.tsx                   # "Transcribing…" with shimmer (phase 3)
├── VoiceRecordingTranscriptStatus.tsx      # "Transcript unavailable", "No speech detected" (phase 2)
├── TranscribeButton.tsx                    # (phase 4)
├── hooks/
│   ├── useTranscriptDisclosure.ts          # clamped, expanded, capped and modal state from the character limits (phase 2)
│   ├── useVoiceTranscriptStatus.ts         # voice_transcript + ownCapabilities + request store → status (phase 3)
│   └── useTranscribeVoiceMessage.ts        # (phase 4)
├── utils.ts                                # getTranscriptDisplay (text | failed | noSpeech | none), getTranscriptOverflow
│                                           # (character limits), getTranscriptLanguagesLabel ("English, Spanish, German")
├── constants.ts                            # character limits, root class name, TranscriptDisplay, TranscriptStatus
├── types.ts                                # component props, VoiceTranscript; only VoiceRecordingTranscriptProps is public
├── __tests__/
└── index.ts
```

Styles live in `src/components/Attachment/styling/VoiceRecordingTranscript.scss`, next to the other attachment styles.

Integration points:

- `VoiceRecordingPlayer` (`src/components/Attachment/VoiceRecording.tsx`) renders the slot under `VoiceRecordingPlayerUI`, inside the attachment container, which gives the tinted background from the design. Quoted messages do not render it.
- `ComponentContext.VoiceRecordingTranscript?: ComponentType<VoiceRecordingTranscriptProps>`; `NullComponent` hides it.
- Icons: `IconSparkles` is in `icons.tsx` as a placeholder drawing until the final export replaces its path. There is no `IconChevronUp`; the chevron is `IconChevronDown` rotated by CSS.
- Styles: muted text uses `--str-chat__text-secondary`, links and the button `--str-chat__accent-primary`, the shimmer stops under `prefers-reduced-motion`. The player's bottom padding drops to `--str-chat__spacing-xxxs` through `:has(+ transcript)`, so the player needs no prop.
- i18n (`attachment.voiceRecording.transcript.*`): `title`, `pending.text`, `unavailable.text`, `transcribe.label`, `viewFull.label`, `language.text` ("Transcribed in {{ languages }}"), `noSpeech.text`, `expand.ariaLabel`, `collapse.ariaLabel`. Plus a translator for the failed-request notification in `src/i18n/TranslationBuilder/notifications/`.
- Accessibility: the header is a `<button aria-expanded aria-controls>` when the transcript is collapsible, plain text otherwise; it is at least 24px tall (WCAG 2.5.8) and 48px on coarse pointers (touch); the transcript follows the player in reading order. The play button does not get `aria-describedby`: a screen reader would read the whole transcript every time the button is focused. A transcript the user requested is announced through the aria-live announcer (phase 4).

Not in the design, so unchanged: quoted messages, the channel list preview, the composer.

## 6. Phase 1, implemented

| File                                                                               | Change                                                                                                                        |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/components/Attachment/VoiceRecordingTranscript.tsx`                           | New. Renders the "Transcript" title and `voice_transcript.text`; nothing without `text` (not transcribed, failed, no speech). |
| `src/components/Attachment/VoiceRecording.tsx`                                     | `VoiceRecordingPlayer` renders the slot under the player.                                                                     |
| `src/context/ComponentContext.tsx`                                                 | `VoiceRecordingTranscript` slot, `NullComponent` turns it off.                                                                |
| `src/components/Attachment/index.ts`                                               | Exports the component and its props type.                                                                                     |
| `src/components/Attachment/styling/VoiceRecording.scss`                            | Transcript styles; player bottom padding when a transcript follows.                                                           |
| `src/i18n/keys.ts`, `src/i18n/__tests__/catalog.fixture.json`                      | Regenerated for `attachment.voiceRecording.transcript.title`.                                                                 |
| `__tests__/VoiceRecordingTranscript.test.tsx`, `__tests__/VoiceRecording.test.tsx` | States, placement, quoted message, custom slot, `NullComponent` slot, axe.                                                    |

## 6b. Phase 2, implemented

| File                                                              | Change                                                                                                                                                                                                                    |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/Attachment/VoiceRecordingTranscript/`             | The phase 1 file became a folder: header toggle, 3-line clamp, 12-line cap, "View full transcript" modal, language line.                                                                                                  |
| `src/components/Icons/icons.tsx`                                  | `IconSparkles` (placeholder path).                                                                                                                                                                                        |
| `src/components/Attachment/styling/VoiceRecordingTranscript.scss` | Transcript and viewer styles, moved out of `VoiceRecording.scss`.                                                                                                                                                         |
| `src/i18n/keys.ts`, `catalog.fixture.json`                        | `attachment.voiceRecording.transcript.language.text`, `attachment.voiceRecording.transcript.viewFull.label`.                                                                                                              |
| `__tests__/` (component and `utils.test.ts`)                      | Collapse, expand, cap, modal open and close, language line, custom limits, whitespace-only text, every `status`, axe collapsed and expanded.                                                                              |
| `VoiceRecordingTranscriptStatus.tsx`, `getTranscriptDisplay`      | "Transcript unavailable" for an `error` or `status: 'failed'`; "No speech detected" only for a final transcript without text (`status: 'completed'`, or no status). A `pending` transcript renders nothing until phase 3. |
| `getTranscriptLanguagesLabel`, `showLanguage` prop                | The language line is opt-in and lists every detected language.                                                                                                                                                            |

Behaviour: with `showLanguage`, the language line lists every detected language named in the user's language. The root carries `--clamped` (collapsed) and `--capped` (expanded past the limit) modifiers, and the default styles hide the language line while clamped, so integrators can change that in CSS. The header, language line, status and full transcript are replaceable through the `Header`, `Language`, `Status` and `FullTranscript` props. Expanded state is React state, so it resets when a virtualized row remounts.

Checked end to end against a live app with transcription on: pending, completed and multi-sentence transcripts arrive through `message.updated` and render without a reload.

Known gaps: the sparkle path is a placeholder and the character limits are provisional.

## 7. Build, dependencies and release

### Dependency chain

```
stream-chat 10.3.0  ── voice_transcript types ──► React phase 1–3
stream-chat next    ── transcribeMessage + phase 3/4 LLC work ──► React phase 3–4
```

- `master` already requires `stream-chat` `^10.5.0`, which carries `voice_transcript`, so this branch needs no bump of its own.
- Phases 3 and 4 need an LLC release containing `transcribeMessage` and the LLC work above (a `feat` commit, so semantic-release cuts the next minor), then a `stream-chat` bump in React `package.json` (`peerDependencies` and `devDependencies`).

### Local development against an unreleased LLC

1. In `stream-chat-js`: `yarn build` (or `yarn start` to watch).
2. In `stream-chat-react`: `rm -rf node_modules/stream-chat && ln -s ../../stream-chat-js node_modules/stream-chat`. `yarn install` undoes it.
3. Dedupe `@stream-io/state-store`: replace `stream-chat-js/node_modules/@stream-io/state-store` with a symlink to `stream-chat-react/node_modules/@stream-io/state-store`; otherwise `yarn types` fails with hundreds of TS2769 errors.
4. `examples/vite` reads `STREAM_CHAT_JS_PATH` from `examples/vite/.env.local`; run `yarn build` in React before `yarn start:vite`.

### Trying it against the backend

1. Make sure voice transcription is enabled for the app.
2. Server-side: `client.chat.updateChannelType({ name: 'messaging', voice_transcription: true })`, or per channel `channel.updateChannelPartial({ set: { config_overrides: { voice_transcription: true } } })`.
3. Record a voice note in `examples/vite`; it carries `{ status: 'pending' }` at once and the transcript replaces it a few seconds after sending.

### Gates

| Repo  | Commands                                                                                                                                                                                                                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LLC   | `yarn types`, `yarn lint`, `yarn test-unit`, `yarn build`                                                                                                                                                                                                         |
| React | `yarn lint`, `yarn types`, `yarn types:scripts`, `yarn test`, `yarn build-translations` (commit `keys.ts`), `yarn validate-translations` (passes only once `keys.ts` is committed), `yarn build`, `yarn validate-cjs`, `yarn validate-esm`, `yarn examples:build` |

## 8. Delivery plan

| Phase | Repo        | Scope                                                                                                                                                                              | Depends on             |
| ----- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 1     | React       | Show the transcript text under the player, slot, styles, i18n, tests. **Done.**                                                                                                    | `stream-chat` ≥ 10.3.0 |
| 2     | React       | Design polish without LLC changes: sparkle icon, 3-line clamp with chevron, 12-line cap + "View full transcript" modal, language line, unavailable and no-speech states. **Done.** | Phase 1                |
| 3     | LLC → React | `VoiceTranscriptError` / `VoiceTranscriptStatus`, `getVoiceTranscriptStatus`; React pending ("Transcribing…") state from `voice_transcript.status`.                                | LLC release            |
| 4     | LLC → React | `VoiceTranscriptionRequests` store, failed-request notification; React "Transcribe" button, capability check, notification translator, arrival announcement.                       | LLC release            |
| 5     | React       | Docs page for React, `examples/vite` toggle, cookbook recipe if wanted.                                                                                                            | Phases 1–4             |

Each phase ships tests in the matching `__tests__/` folder: pure utils with unit tests, hooks, components with an axe check, and a test that `message.updated` turns pending into transcribed.

## 9. Risks

- Virtualized lists remount rows; any pending or expanded state kept in React state resets. On-demand request state lives in the LLC; expanded state may reset, which is acceptable.
- Collapsing is decided by character count (see 4), so it does not depend on layout; a transcript of few characters but many short lines is never clamped.
- Bumping `stream-chat` pulls in unrelated LLC changes; land the bump with the branch that already handles them.
