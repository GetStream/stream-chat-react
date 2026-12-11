import type { Channel, LocalMessage, ThreadState } from 'stream-chat';

import { useTranslationContext } from '../../../context/TranslationContext';
import { useStateStore } from '../../../store';
import { useThreadContext } from '../../Threads';
import { useChannelDisplayNameWithLabel } from '../../ChannelListItem/hooks/useChannelDisplayName';

/** The name the channel was given, as opposed to one derived from its members. */
const getChannelOwnName = (channel: Channel) => {
  const name = (channel.data as { name?: unknown } | undefined)?.name;
  return typeof name === 'string' && name ? name : undefined;
};

/** The name of the user who wrote the thread's parent message. */
const threadAuthorSelector = (state: ThreadState) => ({
  authorName: state.parentMessage?.user?.name || undefined,
});

export type UseMessageListAriaLabelParams = {
  /** The channel the list belongs to. */
  channel: Channel;
  /** The parent message of the thread opened from the channel, read when `threadList` is set. */
  thread?: LocalMessage | null;
  /** Whether the list shows a thread's replies. */
  threadList?: boolean;
};

/**
 * The accessible name of a message list's region. Each list names what it shows, so lists shown
 * side by side are distinct landmarks:
 * - a channel's list: "Messages in General", the channel's display name (its own name, else its
 *   other members' names), else "Messages";
 * - a thread's list: "Replies to Anna in General", the parent message's author and the channel's own
 *   name. A channel with no name of its own (a DM, a group named after its members) is left out, as
 *   its members' names would repeat the author's. With no author name it is "Thread replies".
 *
 * @returns The translated label.
 */
export const useMessageListAriaLabel = ({
  channel,
  thread,
  threadList,
}: UseMessageListAriaLabelParams) => {
  const { t } = useTranslationContext('useMessageListAriaLabel');
  // The empty placeholder keeps the "Direct message" name of a DM whose other user has no name out
  // of the list's name: two such DMs side by side would share it.
  const displayName = useChannelDisplayNameWithLabel(channel, '') || undefined;
  // A thread opened from the threads view has no parent message in the channel's state; the
  // thread instance in context holds it.
  const threadInstance = useThreadContext();
  const { authorName: threadInstanceAuthorName } =
    useStateStore(threadInstance?.state, threadAuthorSelector) ?? {};

  if (!threadList) {
    return displayName
      ? t('aria/Messages in {{ channelName }}', { channelName: displayName })
      : t('aria/Messages');
  }
  // The channel's thread is the one `Thread` shows when both are present, so it wins even when its
  // author has no name.
  const authorName = thread ? thread.user?.name : threadInstanceAuthorName;
  if (!authorName) return t('aria/Thread replies');
  const ownName = getChannelOwnName(channel);
  return ownName
    ? t('aria/Replies to {{ userName }} in {{ channelName }}', {
        channelName: ownName,
        userName: authorName,
      })
    : t('aria/Replies to {{ userName }}', { userName: authorName });
};
