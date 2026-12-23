import { type SearchSourceState, type UserResponse, UserSearchSource } from 'stream-chat';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  useChatContext,
  useComponentContext,
  useTranslationContext,
} from '../../../../context';
import { useStateStore } from '../../../../store';
import { Avatar as DefaultAvatar } from '../../../../components/Avatar';
import {
  extractDisplayInfo as defaultExtractDisplayInfo,
  toAvatarProps,
} from '../../../../components/Avatar/utils';
import { Checkbox } from '../../../../components/Form';
import { useComponentContextIcons } from '../../../../context';
import { ListItemLayout } from '../../../../components/ListItemLayout';
import { VirtualizedList } from '../../VirtualizedList';
import { Prompt } from '../../../../components/Dialog';
import { useChannelDetailContext } from '../../ChannelDetailContext';
import { canUpdateChannelMembers, getUserDisplayName } from './ChannelMembersView.utils';
import { useChannelMemberIds } from './useChannelMemberIds';
import { useIsUserOnline } from '../../../../components/ChannelHeader/hooks/useIsUserOnline';
import type { ChannelMembersModeViewProps } from './ChannelMembersView';
import { useNotificationApi } from '../../../../components/Notifications';
import { ChannelDetailSearchInput } from '../../ChannelDetailSearchInput';
import {
  ChannelDetailListLoadErrorUI,
  ChannelDetailListLoadingNextPageUI,
} from '../../ListStates';
import { useChannelDetailEmptyPlaceholder } from '../../hooks/useChannelDetailEmptyPlaceholder';
import { useChannelDetailFirstPageLoadRetry } from '../../hooks/useChannelDetailFirstPageLoadRetry';
import { ChannelMembersAddEmpty } from './ListStates';

export type ChannelMembersAddViewProps = ChannelMembersModeViewProps & {
  searchSource?: UserSearchSource;
};

const USER_SEARCH_PAGE_SIZE = 30;

const searchSourceItemsStateSelector = (state: SearchSourceState<UserResponse>) => ({
  isLoading: state.isLoading,
  users: state.items,
});

const EMPTY_USERS: UserResponse[] = [];

const computeUserItemKey = (_: number, user: UserResponse) => user.id;

const MuteIndicator = () => {
  const { IconMute } = useComponentContextIcons();

  return (
    <IconMute className='str-chat__channel-detail__action-icon str-chat__channel-detail__action-icon--mute' />
  );
};

const readOnlyRootProps = {
  className: 'str-chat__channel-detail__channel-members-view__list-item',
};

const ChannelMembersAddViewItem = ({
  canManageChannelMembers,
  isMember,
  isMuted,
  isSelected,
  toggleSelectedUser,
  user,
}: {
  canManageChannelMembers: boolean;
  isMember: boolean;
  isMuted: boolean;
  isSelected: boolean;
  toggleSelectedUser: (userId: string) => void;
  user: UserResponse;
}) => {
  const { t } = useTranslationContext();
  const { Avatar = DefaultAvatar, extractDisplayInfo = defaultExtractDisplayInfo } =
    useComponentContext();
  const { channel } = useChannelDetailContext();
  const isOnline = useIsUserOnline(channel, user);
  const displayName = getUserDisplayName(user);

  const LeadingSlot = useMemo(
    () =>
      function MemberAvatar() {
        const displayInfo = toAvatarProps(extractDisplayInfo({ user }));

        return <Avatar {...displayInfo} isOnline={isOnline} size='md' />;
      },
    [Avatar, extractDisplayInfo, isOnline, user],
  );

  const SelectableTrailingSlot = useMemo(
    () =>
      function SelectCheckbox() {
        return <Checkbox aria-hidden checked={isSelected} />;
      },
    [isSelected],
  );

  const selectableRootProps = useMemo(
    () => ({
      'aria-pressed': isSelected,
      className: 'str-chat__channel-detail__channel-members-view__list-item',
      onClick: () => toggleSelectedUser(user.id),
    }),
    [isSelected, toggleSelectedUser, user.id],
  );

  // Only non-members can be selected for adding. Existing members are listed (and flagged below)
  // but render as a non-actionable row, like the read-only no-permission case.
  if (canManageChannelMembers && !isMember) {
    return (
      <ListItemLayout
        LeadingSlot={LeadingSlot}
        RootElement='button'
        rootProps={selectableRootProps}
        title={displayName}
        TrailingSlot={SelectableTrailingSlot}
      />
    );
  }

  return (
    <ListItemLayout
      LeadingSlot={LeadingSlot}
      rootProps={readOnlyRootProps}
      subtitle={
        isMember
          ? t('channelDetail.channelMembersAdd.alreadyMember.label', 'Already a member')
          : undefined
      }
      title={displayName}
      TrailingSlot={isMuted ? MuteIndicator : undefined}
    />
  );
};

export const ChannelMembersAddView = ({
  modeController,
  searchSource,
}: ChannelMembersAddViewProps) => {
  const { client, mutes } = useChatContext();
  const { t } = useTranslationContext();
  const { channel } = useChannelDetailContext();
  const canManageChannelMembers = canUpdateChannelMembers(channel);
  const { addNotification } = useNotificationApi();

  const memberUserIds = useChannelMemberIds(channel);
  const memberIdSet = useMemo(() => new Set(memberUserIds), [memberUserIds]);

  const userSearchSource = useMemo(
    () =>
      searchSource ??
      new UserSearchSource(client, {
        allowEmptySearchString: true,
        pageSize: USER_SEARCH_PAGE_SIZE,
        resetOnNewSearchQuery: false,
      }),
    [client, searchSource],
  );

  const { isLoading, users } = useStateStore(
    userSearchSource.state,
    searchSourceItemsStateSelector,
  );

  const firstPageLoadRetry = useChannelDetailFirstPageLoadRetry(userSearchSource, {
    hasItemsToShow: !!users?.length,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  useEffect(() => {
    userSearchSource.activate();
    userSearchSource.search('');

    return () => userSearchSource.cancelScheduledQuery();
  }, [userSearchSource]);

  const selectedUserIdSet = useMemo(() => new Set(selectedUserIds), [selectedUserIds]);
  const mutedUserIdSet = useMemo(
    () => new Set(mutes.map((mute) => mute.target?.id)),
    [mutes],
  );

  const handleSearchChange = useCallback(
    (query: string) => {
      userSearchSource.search(query);
    },
    [userSearchSource],
  );

  const toggleSelectedUser = useCallback(
    (userId: string) =>
      setSelectedUserIds((currentSelectedUserIds) =>
        currentSelectedUserIds.includes(userId)
          ? currentSelectedUserIds.filter((id) => id !== userId)
          : [...currentSelectedUserIds, userId],
      ),
    [],
  );

  const renderItem = useCallback(
    (_: number, user: UserResponse) => (
      <ChannelMembersAddViewItem
        canManageChannelMembers={canManageChannelMembers}
        isMember={memberIdSet.has(user.id)}
        isMuted={mutedUserIdSet.has(user.id)}
        isSelected={selectedUserIdSet.has(user.id)}
        toggleSelectedUser={toggleSelectedUser}
        user={user}
      />
    ),
    [
      canManageChannelMembers,
      memberIdSet,
      mutedUserIdSet,
      selectedUserIdSet,
      toggleSelectedUser,
    ],
  );

  // `users` is undefined until the first page resolves, so "no results" shows only after a query.
  const EmptyPlaceholder = useChannelDetailEmptyPlaceholder(
    ChannelMembersAddEmpty,
    !isLoading && !!users,
  );

  const Footer = useMemo(
    () =>
      function ChannelMembersAddListFooter() {
        return <ChannelDetailListLoadingNextPageUI searchSource={userSearchSource} />;
      },
    [userSearchSource],
  );

  const handleSave = async () => {
    if (!canManageChannelMembers || !selectedUserIds.length || isSaving) return;

    setIsSaving(true);
    try {
      await channel.addMembers({ members: selectedUserIds });
      addNotification({
        context: { channel },
        emitter: 'ChannelMembersView',
        message: t('channelDetail.channelMembersAdd.membersAdded.text', {
          count: selectedUserIds.length,
          defaultValue_one: '{{ count }} member added',
          defaultValue_other: '{{ count }} members added',
        }),
        severity: 'success',
        type: 'api:channel:addMembers:success',
      });
      setSelectedUserIds([]);
      setIsSaving(false);
      modeController.setMode('browse');
    } catch (error) {
      setIsSaving(false);
      addNotification({
        context: { channel },
        emitter: 'ChannelMembersView',
        error: error as Error,
        message: t(
          'channelDetail.channelMembersAdd.errorAddingMembers.text',
          'Error adding members',
        ),
        severity: 'error',
        type: 'api:channel:addMembers:failed',
      });
    }
  };

  return (
    <>
      <Prompt.Body className='str-chat__channel-members-view__body'>
        <ChannelDetailSearchInput autoFocus onSearchChange={handleSearchChange} />
        {firstPageLoadRetry.error ? (
          <ChannelDetailListLoadErrorUI
            error={firstPageLoadRetry.error}
            isRetrying={firstPageLoadRetry.isRetrying}
            retry={firstPageLoadRetry.retry}
          />
        ) : (
          <VirtualizedList
            className='str-chat__channel-detail__channel-members-view__list'
            computeItemKey={computeUserItemKey}
            data={users ?? EMPTY_USERS}
            EmptyPlaceholder={EmptyPlaceholder}
            Footer={Footer}
            itemContent={renderItem}
            loadNext={userSearchSource.search}
          />
        )}
      </Prompt.Body>
      {canManageChannelMembers && selectedUserIds.length > 0 && (
        <Prompt.Footer>
          <Prompt.FooterControls>
            <Prompt.FooterControlsButtonPrimary disabled={isSaving} onClick={handleSave}>
              {t('channelDetail.channelMembersAdd.addMembers.text', {
                count: selectedUserIds.length,
                defaultValue_one: 'Add {{ count }} member',
                defaultValue_other: 'Add {{ count }} members',
              })}
            </Prompt.FooterControlsButtonPrimary>
          </Prompt.FooterControls>
        </Prompt.Footer>
      )}
    </>
  );
};
