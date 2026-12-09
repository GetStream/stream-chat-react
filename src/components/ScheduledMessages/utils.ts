import {
  CORE_NOTIFICATION_TYPE,
  dateToNs,
  getScheduledMessageLimits,
  SCHEDULED_MESSAGE_STATUS,
  ScheduledMessageErrorReason,
  toScheduledMessagePreview,
} from 'stream-chat';
import type {
  Channel,
  LocalScheduledMessage,
  MessageComposer,
  MessageComposerSubmitResult,
  ScheduledMessageChannelResponse,
  ScheduledMessageSubmitResult,
  StreamChat,
  UserResponse,
} from 'stream-chat';

import type { ChannelDisplayState } from '../ChannelListItem/channelDisplayState';
import type { AddNotificationParams } from '../Notifications';
import {
  SCHEDULED_MESSAGE_REQUEST_STATE,
  SCHEDULED_MESSAGE_ROW_FALLBACK_FOCUS_SELECTOR,
  SCHEDULED_MESSAGE_ROW_FOCUS_TARGET_SELECTOR,
  SCHEDULED_MESSAGES_EMITTER,
} from './constants';

const padTwoDigits = (value: number) => String(value).padStart(2, '0');

const atLocalHour = (date: Date, dayOffset: number, hour: number) => {
  const localDate = new Date(date);
  localDate.setDate(date.getDate() + dayOffset);
  localDate.setHours(hour, 0, 0, 0);
  return localDate;
};

export const getChannelByCid = (client: StreamChat, cid: string) => {
  const [type, id] = cid.split(':');
  const channel = client.channel(type, id);
  return channel;
};

export const getChannelDisplayStateFromSummary = (
  channelSummary: ScheduledMessageChannelResponse | undefined,
): ChannelDisplayState | undefined => {
  if (!channelSummary) return undefined;

  const { image, member_count, members, name } = channelSummary;

  const membersByUserId = Object.fromEntries(
    members.map((member) => [member.user_id, member]),
  );

  // The summary carries at most 4 members: `member_count` tells a group from a DM.
  return {
    data: { custom: { image, name } },
    memberCount: member_count,
    members: membersByUserId,
  };
};

export const getScheduleDialogId = ({
  channel,
  threadId,
}: Pick<MessageComposer, 'channel' | 'threadId'>) =>
  ['schedule-message-dialog', channel.cid, threadId].filter(Boolean).join('-');

export const toCompositionPreview = ({
  attachmentManager,
  channel,
  client,
  id,
  textComposer,
}: MessageComposer) => {
  const now = dateToNs(new Date());
  const user = (client.user ?? { id: client.userID ?? '' }) as UserResponse;

  const preview = toScheduledMessagePreview({
    cid: channel.cid,
    created_at: now,
    id,
    message: {
      attachments: attachmentManager.attachments,
      custom: {},
      text: textComposer.text,
    },
    scheduled_at: now,
    status: SCHEDULED_MESSAGE_STATUS.Scheduled,
    updated_at: now,
    user,
  });
  return preview;
};

export const isFailedScheduledMessage = ({ status }: LocalScheduledMessage) =>
  status === SCHEDULED_MESSAGE_STATUS.Failed;

export const isScheduledMessageRequestInFlight = ({
  localMetadata,
}: LocalScheduledMessage) =>
  localMetadata?.requestState === SCHEDULED_MESSAGE_REQUEST_STATE.inFlight;

export const toDateInputValue = (date: Date) =>
  `${date.getFullYear()}-${padTwoDigits(date.getMonth() + 1)}-${padTwoDigits(date.getDate())}`;

export const toTimeInputValue = (date: Date) =>
  `${padTwoDigits(date.getHours())}:${padTwoDigits(date.getMinutes())}`;

export const fromInputValues = (dateValue: string, timeValue = '00:00') => {
  if (!dateValue || !timeValue) return undefined;
  const date = new Date(`${dateValue}T${timeValue}`);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

export const getScheduleTimeBounds = (channel: Channel, now = new Date()) => {
  const limits = getScheduledMessageLimits(channel);
  const nowMs = now.getTime();
  const clockSkewBufferMs = 60 * 1000;

  const bounds: { earliest: Date; latest?: Date } = {
    earliest: new Date(
      nowMs + (limits?.minLeadTimeSeconds ?? 0) * 1000 + clockSkewBufferMs,
    ),
    latest: limits && new Date(nowMs + limits.maxLeadTimeSeconds * 1000),
  };
  return bounds;
};

export const getScheduleTimeError = (
  scheduledAt: Date,
  { earliest, latest }: ReturnType<typeof getScheduleTimeBounds>,
) => {
  if (scheduledAt < earliest) return ScheduledMessageErrorReason.TooSoon;
  if (latest && scheduledAt > latest) return ScheduledMessageErrorReason.TooFar;
  return undefined;
};

export const getDefaultScheduledAt = ({
  earliest,
  latest,
}: ReturnType<typeof getScheduleTimeBounds>) => {
  const nextFullHour = new Date(earliest);
  nextFullHour.setHours(nextFullHour.getHours() + 1, 0, 0, 0);
  if (!latest || nextFullHour <= latest) return nextFullHour;

  const firstWholeMinute = new Date(earliest);
  if (firstWholeMinute.getSeconds() || firstWholeMinute.getMilliseconds()) {
    firstWholeMinute.setMinutes(firstWholeMinute.getMinutes() + 1, 0, 0);
  }
  return firstWholeMinute;
};

export const getSchedulePresets = (
  now: Date,
  bounds: ReturnType<typeof getScheduleTimeBounds>,
) => {
  const daysUntilMonday = (8 - now.getDay()) % 7 || 7;
  const presets = [
    atLocalHour(now, 1, 9),
    atLocalHour(now, 1, 13),
    ...(daysUntilMonday === 1 ? [] : [atLocalHour(now, daysUntilMonday, 9)]),
  ];
  return presets.filter((preset) => !getScheduleTimeError(preset, bounds));
};

export const formatTimeZoneOffset = (date: Date) => {
  const timeZoneName = new Intl.DateTimeFormat('en-US', { timeZoneName: 'shortOffset' })
    .formatToParts(date)
    .find(({ type }) => type === 'timeZoneName')?.value;
  return timeZoneName ?? 'GMT';
};

export const getScheduleSubmitError = ({
  error,
  status,
}: ScheduledMessageSubmitResult) => {
  if (status === 'scheduled' || status === 'sent') return undefined;
  const submitError = error ?? new Error(`Message not scheduled: ${status}`);
  return submitError;
};

export const isScheduledMessageEditSaved = (
  submitResult: MessageComposerSubmitResult | ScheduledMessageSubmitResult,
) => typeof submitResult === 'object' && submitResult.status === 'scheduled';

export const getScheduleFailureNotification = ({
  error,
  status,
}: ScheduledMessageSubmitResult): AddNotificationParams | undefined => {
  if (status === 'blocked') {
    const blockedNotification: AddNotificationParams = {
      emitter: SCHEDULED_MESSAGES_EMITTER,
      message: "This message can't be scheduled",
      severity: 'warning',
      type: CORE_NOTIFICATION_TYPE.scheduledMessageBlocked,
    };
    return blockedNotification;
  }

  if (status !== 'failed') return undefined;

  const failedNotification: AddNotificationParams = {
    emitter: SCHEDULED_MESSAGES_EMITTER,
    error: error instanceof Error ? error : undefined,
    message: "Couldn't schedule message. Try again",
    severity: 'error',
    type: CORE_NOTIFICATION_TYPE.scheduledMessageCreateFailed,
  };
  return failedNotification;
};

export const getFocusTargetAfterRowRemoval = (row: HTMLElement) => {
  const listItem = row.closest('li');
  const neighbours = [listItem?.nextElementSibling, listItem?.previousElementSibling];
  const neighbourTarget = neighbours
    .map((neighbour) =>
      neighbour?.querySelector<HTMLElement>(SCHEDULED_MESSAGE_ROW_FOCUS_TARGET_SELECTOR),
    )
    .find(Boolean);
  const focusTarget =
    neighbourTarget ??
    row.closest<HTMLElement>(SCHEDULED_MESSAGE_ROW_FALLBACK_FOCUS_SELECTOR);
  return focusTarget;
};
