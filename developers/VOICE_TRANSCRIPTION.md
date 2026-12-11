# Voice note transcription: backend contract

What the Chat backend sends for voice note transcripts and how it is switched on. `stream-chat` types these fields; `VoiceRecordingTranscript` (`src/components/Attachment/VoiceRecordingTranscript/`) renders them.

API docs: https://getstream.io/chat/docs/javascript/voice-transcription/

## Data

`voice_transcript` on a `voiceRecording` attachment (generated `AttachmentTranscriptResponse`):

| Field                            | Meaning                                                                                                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status?: string`                | `pending` (queued, no other fields), `completed` or `failed`. Transcripts stored before the field existed have no status and are final.                                                                                      |
| `text?: string`                  | The transcript. Set when `status` is `completed`; missing when there was no speech.                                                                                                                                          |
| `languages?: { code: string }[]` | Detected languages. Missing when unidentified.                                                                                                                                                                               |
| `error?: string`                 | Set when `status` is `failed`: `too_large`, `unsupported_format` or `unavailable`. Older transcripts may carry `fetch_failed`, `blocked_url`, `invalid_response` or `provider_error`. Treat unknown values as `unavailable`. |

A recording without `voice_transcript` was not queued: transcription is off for the channel or the app, or the message predates it.

## Flow

1. The client sends a message with a `voiceRecording` attachment that has an `asset_url`. Stream's SDKs already do this.
2. When transcription is on for the channel, the server sets `voice_transcript: { status: 'pending' }` on the recording before storing the message, so the send response and `message.new` already carry it.
3. The server transcribes each recording, replaces the pending value with the `completed` or `failed` transcript and sends `message.updated` (no push notification). Thread replies are transcribed too.
4. Temporary failures are retried by the server. When the retries run out, the transcript is stored as `failed` with `error: 'unavailable'`, so a recording never stays pending.

Not transcribed: other attachment types, recordings without `asset_url`, channels with transcription off, deleted messages, and message types other than `regular` and `reply`.

Clients cannot write `voice_transcript`; the server ignores it. An edit that keeps the same file keeps the transcript; replacing the file transcribes the new one.

## Switches

- Per app: Stream enables voice transcription for the app.
- Per channel type: `voice_transcription: true` (default `false`), set server-side with `updateChannelType`.
- Per channel: `config_overrides.voice_transcription` overrides the channel type in either direction.
- Turning it on does not transcribe older recordings. Turning it off stops pending ones.

Server-side, with the API secret:

```ts
await client.chat.updateChannelType({ name: 'messaging', voice_transcription: true });

await client.chat
  .channel('messaging', channelId)
  .updateChannelPartial({ set: { config_overrides: { voice_transcription: true } } });
```

A loaded channel shows the switch in `channel.data?.config?.voice_transcription`.

## On demand

- `client.transcribeMessage({ id })` → `POST /api/v2/chat/messages/{id}/transcribe`, returns `{ duration }`. Generated in `stream-chat`'s `src/gen/chat/ChatApi.ts`; `StreamChat` extends `ChatApi`.
- Works without the channel's `voice_transcription` setting.
- Gated by the own capability `transcribe-voice-message` (`ChannelOwnCapability.TRANSCRIBE_VOICE_MESSAGE`).
- The server does not store a pending status for an on-demand request; only the requesting client knows it is waiting.
- The result arrives the same way: `message.updated` with `voice_transcript`.

## Limits

- 25 MiB per recording.
- Formats: AAC (Stream SDK voice notes), M4A, MP4, MP3, WAV, WebM, OGG, FLAC.
- Language is detected automatically. Supported: af, ar, hy, az, be, bg, ca, zh, cs, da, nl, en, et, tl, fi, fr, gl, de, el, hi, hu, id, it, ja, ko, lv, lt, mk, no, fa, pl, pt, ro, ru, sr, sk, sl, es, sv, th, tr, uk, vi. Others are best effort.
- Usage is billed as `transcription_seconds`, rounded up per recording.
