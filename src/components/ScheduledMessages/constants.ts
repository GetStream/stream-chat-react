import type { ScheduledMessageRequestState } from 'stream-chat';

export const SCHEDULED_MESSAGE_NOTIFICATION_TYPE = {
  copyFailed: 'browser:scheduled-message:copy:failed',
  deleteFailed: 'api:scheduled-message:delete:failed',
  sendNowFailed: 'api:scheduled-message:send-now:failed',
  sendNowSucceeded: 'api:scheduled-message:send-now:success',
  sentNow: 'api:scheduled-message:create:sent-now',
  stillSending: 'validation:scheduled-message:still-sending',
  updateSucceeded: 'api:scheduled-message:update:success',
} as const;

export const SCHEDULED_MESSAGES_EMITTER = 'ScheduledMessages';

export const SCHEDULED_MESSAGE_ROW_FOCUS_TARGET_SELECTOR =
  '.str-chat__scheduled-message-actions-button';

export const SCHEDULED_MESSAGE_ROW_FALLBACK_FOCUS_SELECTOR =
  '[role="dialog"], [role="alertdialog"]';

export const SCHEDULE_MESSAGE_CAPABILITY = 'schedule-message';

export const SCHEDULED_MESSAGE_REQUEST_STATE = {
  inFlight: 'inFlight',
  queued: 'queued',
} as const satisfies Record<string, ScheduledMessageRequestState>;
