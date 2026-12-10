import { useCallback } from 'react';
import type { ChannelState, ThreadState } from 'stream-chat';

import { useChannel, useChatContext, useTranslationContext } from '../../../context';
import { useStateStore } from '../../../store';
import { useThreadContext } from '../../Threads';
import {
  channelDisplayStateSelector,
  deriveChannelDisplayName,
} from '../../ChannelListItem/channelDisplayState';

type ChannelStateValue = ReturnType<ChannelState['getLatestValue']>;

/** The name the channel was given, as opposed to one derived from its members. */
const getChannelOwnName = (state: ChannelStateValue) => {
  const name = state.data?.custom?.name;
  return typeof name === 'string' && name ? name : undefined;
};

/** The name of the user who wrote the thread's parent message. */
const threadAuthorSelector = (state: ThreadState) => ({
  authorName: state.parentMessage?.user?.name || undefined,
});

/**
 * The accessible name of a message list's scroll region. Each list names what it shows, so lists
 * shown side by side are distinct landmarks:
 * - a channel's list: "Messages in General", the channel's display name (its own name, else its
 *   other members' names), else "Messages";
 * - a thread's list: "Replies to Anna in General", the parent message's author and the channel's own
 *   name. A channel with no name of its own (a DM, a group named after its members) is left out, as
 *   its members' names would repeat the author's. With no author name it is "Thread replies".
 *
 * Subscribes to the names alone, so member and message updates that leave them as they were
 * (presence, reactions) do not re-render the list.
 *
 * @returns The translated label.
 */
export const useMessageListAriaLabel = () => {
  const channel = useChannel();
  const thread = useThreadContext();
  const { client } = useChatContext();
  const { t } = useTranslationContext();
  const currentUserId = client.userID ?? undefined;

  const channelNamesSelector = useCallback(
    (state: ChannelStateValue) => ({
      // The empty placeholder keeps the "Direct message" label of a DM whose other user has no
      // name out of the list's name: two such DMs side by side would share it.
      displayName:
        deriveChannelDisplayName(channelDisplayStateSelector(state), '', currentUserId) ||
        undefined,
      ownName: getChannelOwnName(state),
    }),
    [currentUserId],
  );
  const { displayName, ownName } = useStateStore(channel.state, channelNamesSelector);
  const { authorName } = useStateStore(thread?.state, threadAuthorSelector) ?? {};

  if (!thread) {
    return displayName
      ? t('messageList.channelMessages.ariaLabel', 'Messages in {{ channelName }}', {
          channelName: displayName,
        })
      : t('messageList.messages.ariaLabel', 'Messages');
  }
  if (!authorName) return t('messageList.threadReplies.ariaLabel', 'Thread replies');
  return ownName
    ? t(
        'messageList.threadRepliesInChannel.ariaLabel',
        'Replies to {{ userName }} in {{ channelName }}',
        { channelName: ownName, userName: authorName },
      )
    : t('messageList.threadRepliesToUser.ariaLabel', 'Replies to {{ userName }}', {
        userName: authorName,
      });
};
