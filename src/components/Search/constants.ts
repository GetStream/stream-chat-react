import type { ChannelOwnCapability } from 'stream-chat';

import { SCHEDULE_MESSAGE_CAPABILITY } from '../ScheduledMessages/constants';

export const DOES_NOT_EXIST_ERROR_CODE = 16;

export const NEW_DIRECT_MESSAGE_CAPABILITIES: ChannelOwnCapability[] = [
  SCHEDULE_MESSAGE_CAPABILITY,
  'send-message',
  'send-poll',
];
