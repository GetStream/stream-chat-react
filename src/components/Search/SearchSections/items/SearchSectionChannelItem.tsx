import React, { useCallback, useMemo } from 'react';
import type { ChannelResponse } from 'stream-chat';

import { useOpenChannelSearchResult } from '../../hooks/useOpenChannelSearchResult';
import { useSearchResultOpenFeedback } from '../../hooks/useSearchResultOpenFeedback';
import {
  channelDisplayStateFromResponse,
  getResponseMemberCount,
} from './channelDisplayStateFromResponse';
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

export type SearchSectionChannelItemProps = {
  /** The channel search result: the channel's data, with the members the search returned. */
  item: ChannelResponse;
};

/**
 * A channel row of the search sections view. A group shows its avatar, name and member count. A
 * direct chat shows the other person's avatar, its name (its own, else the other person's), and
 * "Direct message". Drawn from the result, so it stores no channel; selecting it gets the
 * `Channel`, then opens, watches and lists it.
 */
export const SearchSectionChannelItem = ({ item }: SearchSectionChannelItemProps) => {
  const { client } = useChatContext();
  const { t } = useTranslationContext();
  const { isChannelActive } = useWorkspaceNavigation();
  const { IconUsers } = useComponentContextIcons();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const runOpen = useSearchResultOpenFeedback({ emitter: 'SearchSectionChannelItem' });
  // The `Channel` is `client.channel(type, id)`, resolved only when the row is opened: the instance
  // the app already holds for it, else a new one, stored then. Drawing the row stores nothing.
  const resolveChannel = useCallback(
    () => client.channel(item.type, item.id),
    [client, item.id, item.type],
  );
  const openChannelResult = useOpenChannelSearchResult({
    channel: resolveChannel,
    emitter: 'SearchSectionChannelItem',
    runOpen,
  });

  const fallbackDisplayState = useMemo(
    () => channelDisplayStateFromResponse(item),
    [item],
  );
  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({ channel: undefined, fallbackDisplayState });

  // The other person of a direct chat, for its avatar.
  const otherUser = useMemo(() => {
    if (isGroupChannel) return undefined;
    return item.members?.find((member) => member.user_id !== client.userID)?.user;
  }, [client.userID, isGroupChannel, item.members]);

  // As the channel list names it: the channel's own name, else in a direct chat the other person's
  // name. The search matches channel names, so a named direct chat shows the name that was found,
  // and the row reads as the channel it opens.
  const title =
    displayTitle || otherUser?.name || t('common.unnamedChannel.text', 'Unnamed channel');

  const membersText = isGroupChannel
    ? t('search.sections.channelMembers.text', {
        count: getResponseMemberCount(item),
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
              {...toAvatarProps(extractDisplayInfo({ user: otherUser }))}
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
