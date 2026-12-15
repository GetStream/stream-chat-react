import type { Channel, StreamChat } from 'stream-chat';

import type { TranslationContextValue } from '../../../context';

/**
 * Reports that a channel opened from a search result failed to load, which nothing else on screen
 * shows: the channel keeps only what the search loaded and gets no new messages. For a user
 * result, the direct-messaging channel was not created.
 */
export const reportSearchResultLoadFailed = ({
  channel,
  client,
  emitter,
  error,
  t,
}: {
  channel: Channel;
  client: StreamChat;
  emitter: string;
  error: unknown;
  t: TranslationContextValue['t'];
}) => {
  client.notifications.addError({
    message: t('search.results.loadChannelFailed.text', 'Failed to load the channel'),
    options: {
      originalError: error instanceof Error ? error : new Error(String(error)),
      type: 'api:channel:watch:failed',
    },
    origin: { context: { channel }, emitter },
  });
};
