import { convertTimestampToDate } from 'stream-chat';
import type { ChannelMemberResponse } from 'stream-chat';
import React, { useCallback, useMemo } from 'react';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../../../context';
import { Avatar as DefaultAvatar } from '../../../../components/Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../../components/Avatar/utils';
import { ListItemLayout } from '../../../../components/ListItemLayout';
import { VirtualizedList } from '../../VirtualizedList';
import { Prompt } from '../../../../components/Dialog';
import { getMemberDisplayName, getMemberUserId } from './ChannelMembersView.utils';
import {
  ChannelDetailListLoadErrorUI,
  ChannelDetailListLoadingNextPageUI,
} from '../../ListStates';
import { useChannelDetailEmptyPlaceholder } from '../../hooks/useChannelDetailEmptyPlaceholder';
import { useChannelDetailFirstPageLoadRetry } from '../../hooks/useChannelDetailFirstPageLoadRetry';
import { ChannelMembersEmpty } from './ListStates';
import { ChannelDetailSearchInput } from '../../ChannelDetailSearchInput';
import { useChannelMembersSearch } from './useChannelMembersSearch';
import { useIsUserOnline } from '../../../../components/ChannelHeader/hooks/useIsUserOnline';
import { useChannelDetailContext } from '../../ChannelDetailContext';

const getMemberRoleTranslation = (
  member: ChannelMemberResponse,
  t: ReturnType<typeof useTranslationContext>['t'],
) => {
  if ([member.user?.role, member.channel_role].includes('admin'))
    return t('channelDetail.channelMembersBrowse.admin.label', 'Admin');
  if (member.channel_role === 'channel_moderator' || member.channel_role === 'moderator')
    return t('channelDetail.channelMembersBrowse.moderator.label', 'Moderator');
  if (member.role === 'owner')
    return t('channelDetail.channelMembersBrowse.owner.label', 'Owner');

  return undefined;
};

const getPresenceStatusText = (
  user: ChannelMemberResponse['user'],
  isOnline: boolean,
  t: ReturnType<typeof useTranslationContext>['t'],
) => {
  if (isOnline) return t('common.online.label', 'Online');

  if (user?.last_active != null) {
    return t(
      'channelDetail.channelMemberDetail.lastSeen.label',
      'Last seen {{ timestamp }}',
      {
        timestamp: t('timestamp.ChannelMembersLastActive', {
          timestamp: convertTimestampToDate(user.last_active),
        }),
      },
    );
  }

  return t('common.offline.label', 'Offline');
};

const ChannelMembersBrowseViewItem = ({
  isMuted,
  member,
  onMemberSelect,
}: {
  isMuted: boolean;
  member: ChannelMemberResponse;
  onMemberSelect?: (member: ChannelMemberResponse) => void;
}) => {
  const { t } = useTranslationContext();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const { channel } = useChannelDetailContext();
  const user = member.user;
  const isOnline = useIsUserOnline(channel, user);
  const displayName = getMemberDisplayName(member);
  const roleTranslation = getMemberRoleTranslation(member, t);

  const LeadingSlot = useMemo(
    () =>
      function MemberAvatar() {
        const displayInfo = toAvatarProps(
          extractDisplayInfo({ user: user ?? undefined }),
        );

        return <Avatar {...displayInfo} isOnline={isOnline} size='md' />;
      },
    [Avatar, extractDisplayInfo, isOnline, user],
  );

  const TrailingSlot = useMemo(
    () =>
      function MemberTrailingSlot() {
        const { IconMute } = useComponentContextIcons();
        return (
          <div className='str-chat__channel-detail__channel-members-view__list-item__trailing-slot'>
            {roleTranslation ? (
              <span className='str-chat__channel-detail__channel-members-view__role-label'>
                {roleTranslation}
              </span>
            ) : null}
            {isMuted ? (
              <IconMute className='str-chat__channel-detail__channel-members-view__list-item__indicator-icon str-chat__channel-detail__channel-members-view__list-item__indicator-icon--mute' />
            ) : null}
          </div>
        );
      },
    [isMuted, roleTranslation],
  );

  const rootProps = useMemo(
    () => ({
      'aria-label': t(
        'channelDetail.channelMembersBrowse.viewMemberDetails.ariaLabel',
        'View member details for {{ member }}',
        {
          member: displayName,
        },
      ),
      className: 'str-chat__channel-detail__channel-members-view__list-item',
      onClick: () => onMemberSelect?.(member),
    }),
    [displayName, member, onMemberSelect, t],
  );

  return (
    <ListItemLayout
      LeadingSlot={LeadingSlot}
      RootElement='button'
      rootProps={rootProps}
      subtitle={getPresenceStatusText(user, isOnline, t)}
      title={displayName}
      TrailingSlot={TrailingSlot}
    />
  );
};

const computeMemberItemKey = (_: number, member: ChannelMemberResponse) =>
  getMemberUserId(member) as string;

export type ChannelMembersBrowseViewProps = {
  onMemberSelect?: (member: ChannelMemberResponse) => void;
};

export const ChannelMembersBrowseView = ({
  onMemberSelect,
}: ChannelMembersBrowseViewProps) => {
  const { mutes } = useChatContext();
  const {
    displayedMembers,
    handleSearchChange,
    hasMembers,
    membersSearchSource,
    searchInputResetKey,
  } = useChannelMembersSearch();
  const mutedUserIdSet = useMemo(
    () => new Set(mutes.map((mute) => mute.target?.id)),
    [mutes],
  );

  // Only members with a resolvable user ID render; pre-filtering keeps the virtualized list's item
  // count in sync with what it can display.
  const renderableMembers = useMemo(
    () => displayedMembers.filter((member) => getMemberUserId(member)),
    [displayedMembers],
  );

  const firstPageLoadRetry = useChannelDetailFirstPageLoadRetry(membersSearchSource, {
    hasItemsToShow: renderableMembers.length > 0,
  });

  const renderItem = useCallback(
    (_: number, member: ChannelMemberResponse) => (
      <ChannelMembersBrowseViewItem
        isMuted={mutedUserIdSet.has(getMemberUserId(member) as string)}
        member={member}
        onMemberSelect={onMemberSelect}
      />
    ),
    [mutedUserIdSet, onMemberSelect],
  );

  // The members list shows its empty state whenever it has no members to show.
  const EmptyPlaceholder = useChannelDetailEmptyPlaceholder(ChannelMembersEmpty, true);

  const Footer = useMemo(
    () =>
      function ChannelMembersListFooter() {
        return <ChannelDetailListLoadingNextPageUI searchSource={membersSearchSource} />;
      },
    [membersSearchSource],
  );

  return (
    <Prompt.Body className='str-chat__channel-members-view__body'>
      {hasMembers && (
        <ChannelDetailSearchInput
          onSearchChange={handleSearchChange}
          resetKey={searchInputResetKey}
        />
      )}
      {firstPageLoadRetry.error ? (
        <ChannelDetailListLoadErrorUI
          error={firstPageLoadRetry.error}
          isRetrying={firstPageLoadRetry.isRetrying}
          retry={firstPageLoadRetry.retry}
        />
      ) : (
        <VirtualizedList
          className='str-chat__channel-detail__channel-members-view__list'
          computeItemKey={computeMemberItemKey}
          data={renderableMembers}
          EmptyPlaceholder={EmptyPlaceholder}
          Footer={Footer}
          itemContent={renderItem}
          loadNext={hasMembers ? membersSearchSource.search : undefined}
        />
      )}
    </Prompt.Body>
  );
};
