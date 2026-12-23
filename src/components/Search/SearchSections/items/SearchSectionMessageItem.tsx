import React, { useCallback, useMemo } from 'react';
import { convertTimestampToDate } from 'stream-chat';
import type {
  MessageFocusSignalState,
  SearchControllerState,
  SearchResultMessage,
} from 'stream-chat';

import { channelDisplayStateFromResponse } from './channelDisplayStateFromResponse';
import { highlightQueryWords } from './highlightQueryWords';

/**
 * The message text is one line cut at its end. When the first match comes later, the line starts
 * shortly before it, after "…": at most 2 words and 18 characters, so the matched word stays in
 * view in a narrow panel.
 */
const MESSAGE_SNIPPET = { charsBeforeMatch: 18, wordsBeforeMatch: 2 };
import { useSearchResultOpenFeedback } from '../../hooks/useSearchResultOpenFeedback';
import {
  Avatar as DefaultAvatar,
  ChannelAvatar as DefaultChannelAvatar,
} from '../../../Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../Avatar/utils';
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
  /** The message search result, carrying the channel it was found in, with its members. */
  item: SearchResultMessage;
};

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
 * Drawn from the result and its `channel`, so it stores no channel; draws nothing for a result
 * without one. Selecting it gets the `Channel` then.
 */
export const SearchSectionMessageItem = ({ item }: SearchSectionMessageItemProps) => {
  const { channelManager, client, searchController } = useChatContext();
  const { t, tDateTimeParser } = useTranslationContext();
  const { isChannelActive, isThreadActive, openChannel, openThread } =
    useWorkspaceNavigation();
  const { IconUsers } = useComponentContextIcons();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();

  const resultChannel = item.channel;
  const fallbackDisplayState = useMemo(
    () => (resultChannel ? channelDisplayStateFromResponse(resultChannel) : undefined),
    [resultChannel],
  );
  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({ channel: undefined, fallbackDisplayState });
  const { searchQuery } = useStateStore(searchController.state, searchQuerySelector);

  const parentId = item.parent_id;
  const isSystemMessage = item.type === 'system';

  // Selected while its channel (a reply: its thread) is open and focused on this message.
  const threadOpen = !!parentId && isThreadActive(parentId);
  const channelOpen = !parentId && isChannelActive(resultChannel?.cid);
  // The focus signal lives on the open instance. Both lookups only read, and never store.
  const openThreadInstance = threadOpen ? client.threads.get(parentId) : undefined;
  const openChannelInstance =
    channelOpen && resultChannel ? channelManager.get(resultChannel.cid) : undefined;
  const { focusedMessageId } = useStateStore(
    parentId
      ? openThreadInstance?.messagePaginator.messageFocusSignal
      : openChannelInstance?.messagePaginator.messageFocusSignal,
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
      if (!resultChannel) return;
      // Kept now: React clears `currentTarget` once the click has been dispatched.
      const row = event.currentTarget;
      if (parentId) {
        // The thread opens only once it is fetched; "Opening…" covers the fetch and the jump. Only
        // a failed fetch rejects, so only it adds "Couldn't open".
        void runOpen((isLatest) => openReplyInThread(parentId, isLatest, event), row);
        return;
      }
      void runOpen(() => {
        // The instance the app already holds for the channel, else a new one, stored now: only a
        // click stores a channel.
        const channel = client.channel(resultChannel.type, resultChannel.id);
        openChannel(channel, { event });
        // One request loads the page around the message and the channel state, and watches a
        // channel not watched yet (e.g. one a thread created), so it receives its events. A failed
        // jump resolves `false` with the LLC's own notice, in the message list the user now sees,
        // so it takes away "Opening…" and adds no "Couldn't open". The channel is listed once the
        // jump settles, and only with its data loaded: the lists match a channel by its data, and a
        // failed request leaves a new instance without any.
        return channel.messagePaginator
          .jumpToMessage(item.id, { watchChannel: true })
          .then(() => {
            if (channel.initialized) channelManager.ingestChannel(channel);
          });
      }, row);
    },
    [
      channelManager,
      client,
      item.id,
      openChannel,
      openReplyInThread,
      parentId,
      resultChannel,
      runOpen,
    ],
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
    () => highlightQueryWords(text, searchQuery, MESSAGE_SNIPPET),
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
            {...toAvatarProps(extractDisplayInfo({ user: item.user ?? undefined }))}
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

  if (!resultChannel) return null;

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
