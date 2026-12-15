import React, { useMemo } from 'react';
import type { Channel } from 'stream-chat';

import { useOpenChannelSearchResult } from '../../hooks/useOpenChannelSearchResult';
import { useSearchResultOpenFeedback } from '../../hooks/useSearchResultOpenFeedback';
import {
  Avatar as DefaultAvatar,
  ChannelAvatar as DefaultChannelAvatar,
} from '../../../Avatar';
import { extractDisplayInfo as defaultExtractDisplayInfo } from '../../../Avatar/utils';
import { channelDisplayStateSelector } from '../../../ChannelListItem/channelDisplayState';
import { useChannelPreviewInfo } from '../../../ChannelListItem/hooks/useChannelPreviewInfo';
import { ListItemLayout } from '../../../ListItemLayout';
import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../../context';
import { useStateStore } from '../../../../store';

export type SearchSectionChannelItemProps = {
  /** The channel search result. */
  item: Channel;
};

/**
 * A channel row of the search sections view. A group shows its avatar, name and member count. A
 * direct chat shows the other person's avatar and name, and "Direct message". Selecting it opens,
 * watches and lists the channel.
 */
export const SearchSectionChannelItem = ({ item }: SearchSectionChannelItemProps) => {
  const { client } = useChatContext();
  const { t } = useTranslationContext();
  const { isChannelActive } = useWorkspaceNavigation();
  const { IconUsers } = useComponentContextIcons();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const runOpen = useSearchResultOpenFeedback({ emitter: 'SearchSectionChannelItem' });
  const openChannelResult = useOpenChannelSearchResult({
    channel: item,
    emitter: 'SearchSectionChannelItem',
    runOpen,
  });

  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({ channel: item });
  const { memberCount = 0, members } = useStateStore(
    item.state,
    channelDisplayStateSelector,
  );

  // The other person of a direct chat. `displayTitle` takes the channel's own name first, and
  // name-only matching finds only direct chats that have one, so the row reads the member instead.
  const otherUser = useMemo(() => {
    if (isGroupChannel) return undefined;
    return Object.values(members).find((member) => member.user?.id !== client.userID)
      ?.user;
  }, [client.userID, isGroupChannel, members]);

  const title =
    otherUser?.name || displayTitle || t('common.unnamedChannel.text', 'Unnamed channel');

  const membersText = isGroupChannel
    ? t('search.sections.channelMembers.text', {
        // `member_count` is 0 until the server reports it, so the loaded members count too.
        count: Math.max(memberCount, Object.keys(members).length),
        defaultValue_one: '{{ count }} member',
        defaultValue_other: '{{ count }} members',
      })
    : t('search.sections.channelRow.directMessage.text', 'Direct message');

  const LeadingSlot = useMemo(
    () =>
      function SearchSectionChannelItemAvatar() {
        if (otherUser) {
          return (
            <Avatar
              {...extractDisplayInfo({ user: otherUser })}
              aria-hidden='true'
              isOnline={otherUser.online}
              size='lg'
            />
          );
        }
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
      },
    [
      Avatar,
      IconUsers,
      avatarName,
      displayImage,
      extractDisplayInfo,
      groupChannelDisplayInfo.members,
      isGroupChannel,
      otherUser,
    ],
  );

  const active = isChannelActive(item.cid);

  const rootProps = useMemo(
    () => ({
      'aria-label': t(
        'search.sections.channelRow.ariaLabel',
        '{{ name }}, {{ members }}',
        {
          members: membersText,
          name: title,
        },
      ),
      // Set only on the open channel's row: `false` on every other row makes screen readers
      // announce "not selected" on each one.
      'aria-selected': active || undefined,
      className: 'str-chat__search-section-item str-chat__search-section-item--channel',
      'data-testid': 'search-section-channel-item',
      onClick: (event: React.MouseEvent) => openChannelResult(event),
      role: 'option',
    }),
    [active, membersText, openChannelResult, t, title],
  );

  return (
    <ListItemLayout
      LeadingSlot={LeadingSlot}
      RootElement='button'
      rootProps={rootProps}
      selected={active}
      subtitle={membersText}
      subtitleClassName='str-chat__search-section-item__subtitle'
      title={title}
      titleClassName='str-chat__search-section-item__title'
    />
  );
};
