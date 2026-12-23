import type { LocalMessage, MessageResponse, MessageSearchSource } from 'stream-chat';
import React, { useCallback, useMemo } from 'react';

import {
  useComponentContext,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../../context';
import { getDateString } from '../../../../i18n/utils';
import { Avatar as DefaultAvatar } from '../../../../components/Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../../components/Avatar/utils';
import { ListItemLayout } from '../../../../components/ListItemLayout';
import { VirtualizedList } from '../../VirtualizedList';
import { Prompt } from '../../../../components/Dialog';
import {
  SectionNavigatorHeader,
  type SectionNavigatorSectionContentProps,
} from '../../SectionNavigator';
import { ChannelDetailSearchInput } from '../../ChannelDetailSearchInput';
import { getUserDisplayName } from '../ChannelMembersView/ChannelMembersView.utils';
import {
  ChannelDetailListLoadErrorUI,
  ChannelDetailListLoadingNextPageUI,
} from '../../ListStates';
import { useChannelDetailEmptyPlaceholder } from '../../hooks/useChannelDetailEmptyPlaceholder';
import { useChannelDetailFirstPageLoadRetry } from '../../hooks/useChannelDetailFirstPageLoadRetry';
import { PinnedMessagesEmpty } from './ListStates';
import { usePinnedMessagesSearch } from './usePinnedMessagesSearch';
import { useChannelDetailContext } from '../../ChannelDetailContext';
import { convertTimestampToDate } from 'stream-chat';

type PinnedMessage = MessageResponse | LocalMessage;

const computeItemKey = (_: number, message: PinnedMessage) => message.id;

/**
 * A wire timestamp as an ISO string, for `getDateString` and the `dateTime` attribute. A
 * nanosecond value is out of `Date`'s range, so it goes through `convertTimestampToDate`.
 */
const normalizeTimestamp = (timestamp: PinnedMessage['created_at']) =>
  timestamp == null ? undefined : convertTimestampToDate(timestamp)?.toISOString();

const getPinnedMessagePreview = (
  message: PinnedMessage,
  t: ReturnType<typeof useTranslationContext>['t'],
) => {
  const text = message.text?.trim();
  if (text) return text;

  const attachment = message.attachments?.[0];
  const attachmentPreview =
    attachment?.title || attachment?.text || attachment?.fallback || attachment?.type;

  return (
    attachmentPreview ||
    t('channelDetail.pinnedMessagesView.pinnedMessage.label', 'Pinned message')
  );
};

const PinnedMessageDate = ({ message }: { message: PinnedMessage }) => {
  const { t, tDateTimeParser } = useTranslationContext();
  const normalizedTimestamp = normalizeTimestamp(message.created_at);

  const when = useMemo(
    () =>
      getDateString({
        messageCreatedAt: normalizedTimestamp,
        t,
        tDateTimeParser,
        timestampTranslationKey: 'timestamp.ChannelDetailPinnedMessageTimestamp',
      }),
    [normalizedTimestamp, t, tDateTimeParser],
  );

  if (!when) return null;

  return (
    <time
      className='str-chat__channel-detail__pinned-messages-view__list-item__date'
      dateTime={normalizedTimestamp}
    >
      {when}
    </time>
  );
};

const PinnedMessagesViewItem = ({
  message,
  onSelect,
}: {
  message: PinnedMessage;
  onSelect: (message: PinnedMessage) => void;
}) => {
  const { t } = useTranslationContext();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const displayName = getUserDisplayName(message.user ?? undefined);

  const LeadingSlot = useMemo(
    () =>
      function MessageAuthorAvatar() {
        const displayInfo = toAvatarProps(
          extractDisplayInfo({ user: message.user ?? undefined }),
        );

        return <Avatar {...displayInfo} size='md' />;
      },
    [Avatar, extractDisplayInfo, message.user],
  );

  const TrailingSlot = useMemo(
    () =>
      function MessageDate() {
        return <PinnedMessageDate message={message} />;
      },
    [message],
  );

  const rootProps = useMemo(
    () => ({
      className: 'str-chat__channel-detail__pinned-messages-view__list-item',
      onClick: () => onSelect(message),
    }),
    [message, onSelect],
  );

  return (
    <ListItemLayout
      LeadingSlot={LeadingSlot}
      RootElement='button'
      rootProps={rootProps}
      subtitle={getPinnedMessagePreview(message, t)}
      subtitleClassName='str-chat__channel-detail__pinned-messages-view__list-item__message-preview'
      title={displayName}
      TrailingSlot={TrailingSlot}
    />
  );
};

export type PinnedMessagesViewProps = SectionNavigatorSectionContentProps & {
  /** Custom message search source for pinned messages. */
  searchSource?: MessageSearchSource;
};

export const PinnedMessagesView: React.ComponentType<PinnedMessagesViewProps> = ({
  searchSource,
}) => {
  const { openChannel } = useWorkspaceNavigation();
  const { t } = useTranslationContext();
  const { channel, close } = useChannelDetailContext();
  const {
    displayedMessages,
    handleSearchChange,
    hasPinnedMessages,
    hasSearchResultsLoaded,
    pinnedMessagesSearchSource,
  } = usePinnedMessagesSearch({ searchSource });
  const firstPageLoadRetry = useChannelDetailFirstPageLoadRetry(
    pinnedMessagesSearchSource,
    {
      hasItemsToShow: displayedMessages.length > 0,
    },
  );
  // A channel without pinned messages shows "No pinned messages" and queries nothing.
  const listLoadError = hasPinnedMessages ? firstPageLoadRetry.error : undefined;

  const handleSelectMessage = useCallback(
    (message: PinnedMessage) => {
      openChannel(channel);
      void channel.messagePaginator.jumpToMessage(message.id);
      close?.();
    },
    [channel, close, openChannel],
  );

  const renderItem = useCallback(
    (_: number, message: PinnedMessage) => (
      <PinnedMessagesViewItem message={message} onSelect={handleSelectMessage} />
    ),
    [handleSelectMessage],
  );

  // A channel without pinned messages queries nothing, so it shows as empty; one with pinned
  // messages shows its empty state once a search has loaded.
  const EmptyPlaceholder = useChannelDetailEmptyPlaceholder(
    PinnedMessagesEmpty,
    !hasPinnedMessages || hasSearchResultsLoaded,
  );

  const Footer = useMemo(
    () =>
      function PinnedMessagesListFooter() {
        return (
          <ChannelDetailListLoadingNextPageUI searchSource={pinnedMessagesSearchSource} />
        );
      },
    [pinnedMessagesSearchSource],
  );

  return (
    <div className='str-chat__channel-detail__pinned-messages-view'>
      <SectionNavigatorHeader
        close={close}
        description={t(
          'channelDetail.pinnedMessagesView.browsePinnedMessages.description',
          'Browse pinned messages',
        )}
        title={t(
          'channelDetail.pinnedMessagesView.pinnedMessages.title',
          'Pinned messages',
        )}
      />
      <Prompt.Body className='str-chat__channel-detail__pinned-messages-view__body'>
        {hasPinnedMessages && (
          <ChannelDetailSearchInput onSearchChange={handleSearchChange} />
        )}
        {listLoadError ? (
          <ChannelDetailListLoadErrorUI
            error={listLoadError}
            isRetrying={firstPageLoadRetry.isRetrying}
            retry={firstPageLoadRetry.retry}
          />
        ) : (
          <VirtualizedList
            className='str-chat__channel-detail__pinned-messages-view__list'
            computeItemKey={computeItemKey}
            data={displayedMessages}
            EmptyPlaceholder={EmptyPlaceholder}
            Footer={Footer}
            itemContent={renderItem}
            loadNext={hasPinnedMessages ? pinnedMessagesSearchSource.search : undefined}
          />
        )}
      </Prompt.Body>
    </div>
  );
};
