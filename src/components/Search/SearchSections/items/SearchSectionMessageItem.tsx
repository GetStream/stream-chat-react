import React, { useCallback, useMemo } from 'react';
import { convertTimestampToDate } from 'stream-chat';
import type {
  ChannelLifecycleState,
  ChannelResponse,
  MessageFocusSignalState,
  MessageResponse,
  SearchControllerState,
} from 'stream-chat';

import { highlightQueryWords } from './highlightQueryWords';
import { useSearchResultOpenFeedback } from '../../hooks/useSearchResultOpenFeedback';
import {
  Avatar as DefaultAvatar,
  ChannelAvatar as DefaultChannelAvatar,
} from '../../../Avatar';
import { extractDisplayInfo as defaultExtractDisplayInfo } from '../../../Avatar/utils';
import { useChannelPreviewInfo } from '../../../ChannelListItem/hooks/useChannelPreviewInfo';
import { ListItemLayout } from '../../../ListItemLayout';
import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../../context';
import type { WorkspaceNavigationTriggerEvent } from '../../../../context';
import { getDateString } from '../../../../i18n/utils';
import { useStateStore } from '../../../../store';

export type SearchSectionMessageItemProps = {
  /** The message search result, carrying the channel it was found in. */
  item: MessageResponse & { channel?: ChannelResponse };
};

const pendingDisposalSelector = (state: ChannelLifecycleState) => ({
  pendingDisposal: state.pendingDisposal,
});

const messageFocusSignalSelector = (state: MessageFocusSignalState) => ({
  focusedMessageId: state.signal?.messageId,
});

const searchQuerySelector = (state: SearchControllerState) => ({
  searchQuery: state.searchQuery,
});

/**
 * A message row of the search sections view: the sender's avatar and name, " · " and the channel
 * for a group channel, the time, and the message text with the searched words marked. A system
 * message shows the channel in the sender's place. Selecting it jumps to the message: in its
 * thread for a thread reply, in its channel otherwise.
 *
 * Draws nothing for a message whose channel the search did not store.
 */
export const SearchSectionMessageItem = ({ item }: SearchSectionMessageItemProps) => {
  const { channelManager, client, searchController } = useChatContext();
  const { t, tDateTimeParser } = useTranslationContext();
  const { isChannelActive, isThreadActive, openChannel, openThread } =
    useWorkspaceNavigation();
  const { IconUsers } = useComponentContextIcons();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();

  // Looked up, not created: the search stores every result's channel and keeps it while the
  // search is active. A message without a stored channel shows no row.
  const cid = item.cid ?? item.channel?.cid;
  const storedChannel = cid ? channelManager.get(cid) : undefined;
  // An ended channel (deleted, user removed, logout) leaves the store without re-rendering this
  // row, so the row subscribes to its disposal state and renders nothing once it is pending.
  const { pendingDisposal } = useStateStore(
    storedChannel?.state,
    pendingDisposalSelector,
  ) ?? { pendingDisposal: false };
  const channel = storedChannel && !pendingDisposal ? storedChannel : undefined;

  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({ channel });
  const { searchQuery } = useStateStore(searchController.state, searchQuerySelector);

  const parentId = item.parent_id;
  const isSystemMessage = item.type === 'system';

  // Selected while its channel (a reply: its thread) is open and focused on this message.
  const threadOpen = !!parentId && isThreadActive(parentId);
  const channelOpen = !parentId && isChannelActive(channel?.cid);
  const openThreadInstance = threadOpen ? client.threads.get(parentId) : undefined;
  const { focusedMessageId } = useStateStore(
    parentId
      ? openThreadInstance?.messagePaginator.messageFocusSignal
      : channel?.messagePaginator.messageFocusSignal,
    messageFocusSignalSelector,
  ) ?? { focusedMessageId: undefined };
  const selected = (threadOpen || channelOpen) && focusedMessageId === item.id;

  const runOpen = useSearchResultOpenFeedback({ emitter: 'SearchSectionMessageItem' });

  const openReplyInThread = useCallback(
    async (
      threadId: string,
      isLatest: () => boolean,
      event?: WorkspaceNavigationTriggerEvent,
    ) => {
      let thread = client.threads.get(threadId);
      if (!thread) {
        const fetchedThread = await client.getThreadAndHydrate(
          { message_id: threadId },
          { watch: true },
        );
        // A newer open from search, or a search exit, while the thread loaded: don't navigate.
        if (!isLatest()) return;
        // An instance registered while the request was in flight (e.g. by a thread list query)
        // wins, so there is only one live instance per thread.
        thread = client.threads.get(threadId) ?? fetchedThread;
      }
      // After a fetch, this runs once the click has been dispatched: the event still carries its
      // modifier keys, but no `currentTarget`.
      openThread(thread, { event });
      await thread.messagePaginator.jumpToMessage(item.id);
    },
    [client, item.id, openThread],
  );

  const handleSelect = useCallback(
    (event: React.MouseEvent) => {
      // Read at click time: the rendered instance may have ended since.
      const current = cid ? channelManager.get(cid) : undefined;
      if (!current || current.pendingDisposal) return;
      // Kept now: React clears `currentTarget` once the click has been dispatched.
      const row = event.currentTarget;
      if (parentId) {
        // The thread opens only once it is fetched; "Opening…" covers the fetch and the jump. Only
        // a failed fetch rejects, so only it adds "Couldn't open".
        void runOpen((isLatest) => openReplyInThread(parentId, isLatest, event), row);
        return;
      }
      void runOpen(() => {
        openChannel(current, { event });
        channelManager.ingestChannel(current);
        // One request loads the page around the message and the channel state, and watches a
        // channel not watched yet (e.g. one a thread created), so it receives its events. A failed
        // jump resolves `false` with the LLC's own notice, in the message list the user now sees,
        // so it takes away "Opening…" and adds no "Couldn't open".
        return current.messagePaginator.jumpToMessage(item.id, { watchChannel: true });
      }, row);
    },
    [channelManager, cid, item.id, openChannel, openReplyInThread, parentId, runOpen],
  );

  const normalizedTimestamp = item.created_at
    ? convertTimestampToDate(item.created_at)?.toISOString()
    : undefined;
  const time = useMemo(() => {
    const when = getDateString({
      messageCreatedAt: normalizedTimestamp,
      t,
      tDateTimeParser,
      timestampTranslationKey: 'timestamp.SearchResultTimestamp',
    });
    return when == null ? '' : String(when);
  }, [normalizedTimestamp, t, tDateTimeParser]);

  const channelTitle = displayTitle || t('common.unnamedChannel.text', 'Unnamed channel');
  const senderName = item.user?.name || item.user?.id || '';
  const text = item.text ?? '';
  const highlightedText = useMemo(
    () => highlightQueryWords(text, searchQuery),
    [searchQuery, text],
  );

  const accessibleLabel = isSystemMessage
    ? t(
        'search.sections.systemMessageRow.ariaLabel',
        '{{ channel }}: {{ text }}, {{ time }}',
        {
          channel: channelTitle,
          text,
          time,
        },
      )
    : isGroupChannel
      ? t(
          'search.sections.messageRow.ariaLabel',
          '{{ sender }} in {{ channel }}: {{ text }}, {{ time }}',
          { channel: channelTitle, sender: senderName, text, time },
        )
      : t(
          'search.sections.directMessageRow.ariaLabel',
          '{{ sender }}: {{ text }}, {{ time }}',
          { sender: senderName, text, time },
        );

  const LeadingSlot = useMemo(
    () =>
      function SearchSectionMessageItemAvatar() {
        if (isSystemMessage) {
          return (
            <DefaultChannelAvatar
              aria-hidden='true'
              displayMembers={groupChannelDisplayInfo.members}
              FallbackIcon={isGroupChannel ? IconUsers : undefined}
              imageUrl={displayImage}
              size='lg'
              userName={avatarName}
            />
          );
        }
        return (
          <Avatar
            {...extractDisplayInfo({ user: item.user ?? undefined })}
            aria-hidden='true'
            size='lg'
          />
        );
      },
    [
      Avatar,
      IconUsers,
      avatarName,
      displayImage,
      extractDisplayInfo,
      groupChannelDisplayInfo.members,
      isGroupChannel,
      isSystemMessage,
      item.user,
    ],
  );

  const rootProps = useMemo(
    () => ({
      'aria-label': accessibleLabel,
      // Set only on the selected row: `false` on every other row makes screen readers announce
      // "not selected" on each one.
      'aria-selected': selected || undefined,
      className: 'str-chat__search-section-item str-chat__search-section-item--message',
      'data-testid': 'search-section-message-item',
      onClick: handleSelect,
      role: 'option',
    }),
    [accessibleLabel, handleSelect, selected],
  );

  if (!channel) return null;

  const title = isSystemMessage ? (
    channelTitle
  ) : (
    <>
      <span className='str-chat__search-section-item__sender'>{senderName}</span>
      {isGroupChannel && (
        <span className='str-chat__search-section-item__channel'>
          {' · '}
          {channelTitle}
        </span>
      )}
    </>
  );

  return (
    <ListItemLayout
      description={
        time ? (
          <time
            className='str-chat__search-section-item__timestamp'
            dateTime={normalizedTimestamp}
          >
            {time}
          </time>
        ) : undefined
      }
      descriptionClassName='str-chat__search-section-item__description'
      LeadingSlot={LeadingSlot}
      RootElement='button'
      rootProps={rootProps}
      selected={selected}
      subtitle={highlightedText}
      subtitleClassName='str-chat__search-section-item__subtitle'
      title={title}
      titleClassName='str-chat__search-section-item__title'
    />
  );
};
