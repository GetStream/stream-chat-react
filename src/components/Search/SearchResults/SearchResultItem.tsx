import React, { useCallback, useMemo } from 'react';
import type { ComponentType } from 'react';
import { convertTimestampToDate, formatMessage } from 'stream-chat';
import type {
  Channel,
  ChannelLifecycleState,
  ChannelResponse,
  MessageFocusSignalState,
  MessageResponse,
  UserResponse,
} from 'stream-chat';

import { useOpenChannelSearchResult } from '../hooks/useOpenChannelSearchResult';
import { useOpenUserSearchResult } from '../hooks/useOpenUserSearchResult';
import { reportSearchResultLoadFailed } from '../hooks/reportSearchResultLoadFailed';
import { Avatar as DefaultAvatar } from '../../../components/Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../components/Avatar/utils';
import { ChannelListItem } from '../../../components/ChannelListItem';
import {
  useChatContext,
  useComponentContext,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../context';
import { Timestamp as DefaultTimestamp } from '../../../components/Message/Timestamp';
import { useStateStore } from '../../../store';

type SearchResultMessage = MessageResponse & { channel?: ChannelResponse };

const pendingDisposalSelector = (state: ChannelLifecycleState) => ({
  pendingDisposal: state.pendingDisposal,
});

const messageFocusSignalSelector = (state: MessageFocusSignalState) => ({
  focusedMessageId: state.signal?.messageId,
});

export type ChannelSearchResultItemProps = {
  item: Channel;
  /** Replaces the default selection, which opens the channel in a layout slot. */
  onSelect?: (event: React.MouseEvent) => void;
};

export const ChannelSearchResultItem = ({
  item,
  onSelect,
}: ChannelSearchResultItemProps) => {
  const openChannelResult = useOpenChannelSearchResult({
    channel: item,
    emitter: 'ChannelSearchResultItem',
  });

  const handleSelect = useCallback(
    (event: React.MouseEvent) => {
      if (onSelect) {
        onSelect(event);
        return;
      }
      openChannelResult(event);
    },
    [onSelect, openChannelResult],
  );

  return (
    <ChannelListItem
      channel={item}
      className='str-chat__search-result'
      onSelect={handleSelect}
    />
  );
};

export type ChannelByMessageSearchResultItemProps = {
  item: SearchResultMessage;
  /** Replaces the default selection, which jumps to the message and opens its channel. */
  onSelect?: (event: React.MouseEvent) => void;
};

export const MessageSearchResultItem = ({
  item,
  onSelect,
}: ChannelByMessageSearchResultItemProps) => {
  const { channelManager, client } = useChatContext();
  const { isChannelActive, openChannel } = useWorkspaceNavigation();
  const { t } = useTranslationContext();

  // Looked up, not created: message search stores every result's channel and keeps it while the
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

  const channelOpenInSlot = isChannelActive(channel?.cid ?? undefined);
  const { focusedMessageId } = useStateStore(
    channel?.messagePaginator.messageFocusSignal,
    messageFocusSignalSelector,
  ) ?? { focusedMessageId: undefined };

  const handleSelect = useCallback(
    (event: React.MouseEvent) => {
      if (onSelect) {
        onSelect(event);
        return;
      }
      // Read at click time: the rendered instance may have ended since.
      const current = cid ? channelManager.get(cid) : undefined;
      if (!current || current.pendingDisposal) return;
      openChannel(current, { event });
      channelManager.ingestChannel(current);
      // One request loads the page around the message and the channel state, and watches a
      // channel not watched yet (e.g. one a thread created), so it receives its events.
      current.messagePaginator
        .jumpToMessage(item.id, { watchChannel: true })
        .catch((error) =>
          reportSearchResultLoadFailed({
            channel: current,
            client,
            emitter: 'MessageSearchResultItem',
            error,
            t,
          }),
        );
    },
    [cid, item, openChannel, channelManager, client, onSelect, t],
  );

  // The row previews the matched message, not the channel's latest.
  const previewedMessage = useMemo(() => formatMessage(item), [item]);

  if (!channel) return null;

  return (
    <ChannelListItem
      active={channelOpenInSlot && focusedMessageId === item.id}
      channel={channel}
      className='str-chat__search-result'
      onSelect={handleSelect}
      previewedMessage={previewedMessage}
    />
  );
};

export type UserSearchResultItemProps = {
  item: UserResponse;
  /** Replaces the default selection, which opens a direct-messaging channel with the user. */
  onSelect?: (event: React.MouseEvent) => void;
};

export const UserSearchResultItem = ({ item, onSelect }: UserSearchResultItemProps) => {
  const { t } = useTranslationContext();
  const {
    Avatar = DefaultAvatar,
    extractDisplayInfo = defaultExtractDisplayInfo,
    Timestamp = DefaultTimestamp,
  } = useComponentContext();
  const openUserResult = useOpenUserSearchResult({
    emitter: 'UserSearchResultItem',
    user: item,
  });

  const onClick = useCallback(
    (event: React.MouseEvent) => {
      if (onSelect) {
        onSelect(event);
        return;
      }
      openUserResult(event);
    },
    [onSelect, openUserResult],
  );

  return (
    <div className='str-chat__search-result-container'>
      <button
        aria-label={t(
          'search.resultItem.selectUserChannel.ariaLabel',
          'Select User Channel: {{ name }}',
          {
            name: item.name || '',
          },
        )}
        className='str-chat__search-result str-chat__search-result--user'
        data-testid='search-result-user'
        onClick={onClick}
        role='option'
      >
        <Avatar
          {...toAvatarProps(extractDisplayInfo({ user: item }))}
          isOnline={item.online}
          size='xl'
        />
        <div className='str-chat__search-result-data'>
          <div className='str-chat__search-result__display-name'>
            {/* @ts-expect-error username is not typed */}
            {item.name || item.custom?.username || item.id}
          </div>
          <Timestamp
            customClass='str-chat__search-result__last-active-timestamp'
            timestamp={convertTimestampToDate(item.last_active)}
          />
        </div>
      </button>
    </div>
  );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SearchResultItemComponents = Record<string, ComponentType<{ item: any }>>;

export const DefaultSearchResultItems: SearchResultItemComponents = {
  channels: ChannelSearchResultItem,
  messages: MessageSearchResultItem,
  users: UserSearchResultItem,
};
