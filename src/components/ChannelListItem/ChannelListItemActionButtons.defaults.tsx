import {
  type ComponentPropsWithoutRef,
  type ComponentPropsWithRef,
  forwardRef,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { Channel, ChannelConfig } from 'stream-chat';
import { nowNs } from 'stream-chat';

import {
  useChatContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../context';
import { useStateStore } from '../../store';
import { useChannelMembershipState, useChannelMembersState } from '../ChannelList';
import { useChannelListItemContext } from './ChannelListItem';
import { Button } from '../Button';
import { useIsChannelMuted } from './hooks/useIsChannelMuted';
import {
  ContextMenuButton,
  useContextMenuContext,
  useDialogIsOpen,
  useDialogOnNearestManager,
} from '../Dialog';
import { useNotificationApi } from '../Notifications';
import { isBlockableUser, useUserBlock } from '../../hooks/useUserBlock';
import { ChannelListItemActionButtons } from './ChannelListItemActionButtons';

const CHANNEL_LIST_ITEM_ACTIONS_EMITTER = 'ChannelListItemActionButtons';

type ChannelActionBehavior = {
  /** Toggle state of the action; omitted for one-shot actions such as leave. */
  'aria-pressed'?: boolean;
  title: string;
  toggle: () => Promise<void>;
};

// The core actions call the API and report the result. The placement wrappers below own the busy
// and menu-close behavior.
const useMuteAction = (): ChannelActionBehavior => {
  const { addNotification } = useNotificationApi();
  const { channel } = useChannelListItemContext();
  const { t } = useTranslationContext();
  const { muted: isMuted } = useIsChannelMuted(channel);

  const toggle = async () => {
    try {
      if (isMuted) {
        await channel.unmute();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('common.channelUnmuted.text', 'Channel unmuted'),
          severity: 'success',
          type: 'api:channel:unmute:success',
        });
      } else {
        await channel.mute();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('common.channelMuted.text', 'Channel muted'),
          severity: 'success',
          type: 'api:channel:mute:success',
        });
      }
    } catch (error) {
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        error: error instanceof Error ? error : new Error('An unknown error occurred'),
        message: t(
          'channelListItem.failedUpdateChannelMute.text',
          'Failed to update channel mute status',
        ),
        severity: 'error',
        type: isMuted ? 'api:channel:unmute:failed' : 'api:channel:mute:failed',
      });
    }
  };

  return {
    'aria-pressed': isMuted,
    title: isMuted ? t('common.unmute.title', 'Unmute') : t('common.mute.title', 'Mute'),
    toggle,
  };
};

const useArchiveAction = (): ChannelActionBehavior => {
  const { channel } = useChannelListItemContext();
  const { addNotification } = useNotificationApi();
  const membership = useChannelMembershipState(channel);
  const { t } = useTranslationContext();

  const isArchived = membership.archived_at != null;

  const toggle = async () => {
    try {
      if (isArchived) {
        await channel.unarchive();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('channelListItem.channelUnarchived.text', 'Channel unarchived'),
          severity: 'success',
          type: 'api:channel:unarchive:success',
        });
      } else {
        await channel.archive();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('channelListItem.channelArchived.text', 'Channel archived'),
          severity: 'success',
          type: 'api:channel:archive:success',
        });
      }
    } catch (error) {
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        error: error instanceof Error ? error : new Error('An unknown error occurred'),
        message: t(
          'channelListItem.failedUpdateChannelArchive.text',
          'Failed to update channel archive status',
        ),
        severity: 'error',
        type: isArchived ? 'api:channel:unarchive:failed' : 'api:channel:archive:failed',
      });
    }
  };

  return {
    'aria-pressed': isArchived,
    title: isArchived
      ? t('channelListItem.unarchive.title', 'Unarchive')
      : t('channelListItem.archive.title', 'Archive'),
    toggle,
  };
};

// Quick (hover/focus-revealed) action button. Busy state uses `aria-disabled` and `aria-busy`, not
// `disabled`, which would blur the button and collapse its hover-revealed row.
const useQuickActionButtonProps = ({
  'aria-pressed': ariaPressed,
  title,
  toggle,
}: ChannelActionBehavior) => {
  // A ref latch flips synchronously, so two clicks in the same tick cannot both call `toggle()`;
  // the `aria-*` state only guards after the rerender, too late for non-idempotent actions.
  const inProgressRef = useRef(false);
  const [inProgress, setInProgress] = useState(false);

  return {
    'aria-busy': inProgress || undefined,
    'aria-disabled': inProgress || undefined,
    'aria-pressed': ariaPressed,
    onClick: async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (inProgressRef.current) return;
      inProgressRef.current = true;
      try {
        setInProgress(true);
        await toggle();
      } finally {
        inProgressRef.current = false;
        setInProgress(false);
      }
    },
    title,
  } satisfies ComponentPropsWithoutRef<'button'>;
};

// Dropdown menu item: activating closes the menu, which returns focus to the toggle, and runs the
// action in the background, so the item needs no busy state.
//
// The action runs on the next animation frame, after the close commits. The open menu is an
// aria-modal dialog with its own `AriaLiveOutlet` (the root outlet is inert meanwhile), so a
// notification raised synchronously can land in that outlet as it unmounts and never be spoken.
const useDropdownActionButtonProps = ({
  'aria-pressed': ariaPressed,
  title,
  toggle,
}: ChannelActionBehavior) => {
  const { closeMenu } = useContextMenuContext();

  return {
    'aria-pressed': ariaPressed,
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      closeMenu();
      requestAnimationFrame(() => void toggle());
    },
    title,
  } satisfies ComponentPropsWithoutRef<'button'>;
};

const useOtherMemberId = () => {
  const { client } = useChatContext();
  const { channel } = useChannelListItemContext();
  const members = useChannelMembersState(channel);

  const otherMemberId = Object.keys(members).find((userId) => userId !== client.userId);

  return otherMemberId;
};

const useBlockUserAction = (): ChannelActionBehavior => {
  const { t } = useTranslationContext();
  const { channel } = useChannelListItemContext();
  const otherMemberId = useOtherMemberId();
  const failedBlockUserMessage = t(
    'channelListItem.failedBlockUser.text',
    'Failed to block user',
  );
  const { isBlocked, toggleBlock } = useUserBlock({
    context: { channel },
    emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
    errorMessages: {
      blockFailed: failedBlockUserMessage,
      unblockFailed: failedBlockUserMessage,
    },
    userId: otherMemberId,
  });

  return {
    'aria-pressed': isBlocked,
    title: isBlocked
      ? t('channelListItem.unblockUser.title', 'Unblock User')
      : t('common.blockUser.title', 'Block User'),
    toggle: toggleBlock,
  };
};

// One-shot, so it returns no `aria-pressed`.
const useLeaveAction = (): ChannelActionBehavior => {
  const { t } = useTranslationContext();
  const { channel } = useChannelListItemContext();
  const { client } = useChatContext();
  const { addNotification } = useNotificationApi();

  const toggle = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      await channel.removeMembers({ members: [client.userID!] });
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        message: t('common.leftChannel.text', 'Left channel'),
        severity: 'success',
        type: 'api:channel:leave:success',
      });
    } catch (error) {
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        error: error instanceof Error ? error : new Error('An unknown error occurred'),
        message: t('common.failedLeaveChannel.text', 'Failed to leave channel'),
        severity: 'error',
        type: 'api:channel:leave:failed',
      });
    }
  };

  return { title: t('channelListItem.leaveChannel.title', 'Leave Channel'), toggle };
};

const readEventsEnabledSelector = ({ readEvents }: ChannelConfig) => ({
  readEventsEnabled: readEvents.enabled,
});

/**
 * Whether the channel accepts read events from the current user (`channel.readEventsEnabled`).
 * Subscribes to `channel.configState`, so a change to `readEvents.enabled` in the client's channel
 * configuration re-renders; the channel type's setting and the `read-events` capability come with
 * `channel.data`.
 */
const useChannelReadEventsEnabled = (channel: Channel) => {
  useStateStore(channel.configState, readEventsEnabledSelector);
  return channel.readEventsEnabled;
};

// `hasUnread` is a getter over the own read row, so the selector calls it on every emission and
// re-renders only when its answer changes.
const createHasUnreadSelector = (channel: Channel) => () => ({
  hasUnread: channel.state.hasUnread,
});

// One toggle: "Mark as Unread" on a read channel, "Mark as Read" on one with a dot or a count. The
// server ignores a mark unread on a channel that is already unread, so the item never offers it
// there. Follows the channel's real state, muted or not: a muted channel hides its dot and count, and
// still offers "Mark as Read" to clear them. Two actions under two labels, so no `aria-pressed`.
const useMarkUnreadAction = (): ChannelActionBehavior & { hasUnread: boolean } => {
  const { t } = useTranslationContext();
  const { addNotification } = useNotificationApi();
  const { channel } = useChannelListItemContext();
  const selector = useMemo(() => createHasUnreadSelector(channel), [channel]);
  const { hasUnread } = useStateStore(channel.state, selector);

  const toggle = async () => {
    // Decided at click time, so a read state that changed while the menu closed is honoured.
    if (channel.state.hasUnread) {
      try {
        // The path `useMarkRead()` takes, so an app's `markReadRequest` handler and the local
        // unread count still apply.
        await channel.markReadViaReporter();
        // Clears the snapshot the unread separator and banner render from, as `useMarkRead()`
        // does on catch-up. Neither the LLC nor `Channel` clears a message marked unread, and
        // `useMarkRead()` holds off while one is set, so the separator would outlive the read.
        const { lastReadMessageId } =
          channel.messagePaginator.unreadStateSnapshot.getLatestValue();
        channel.messagePaginator.setUnreadSnapshot({
          firstUnreadMessageId: null,
          lastReadAt: nowNs(),
          lastReadMessageId:
            channel.messagePaginator.latestMessage?.id ?? lastReadMessageId,
          unreadCount: 0,
        });
      } catch (error) {
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          error: error instanceof Error ? error : new Error('An unknown error occurred'),
          message: t(
            'channelListItem.failedMarkRead.text',
            'Failed to mark channel as read',
          ),
          severity: 'error',
          type: 'api:channel:markRead:failed',
        });
      }
      return;
    }

    // No success notification: the dot appearing is the confirmation.
    try {
      await channel.markUnread();
    } catch (error) {
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        error: error instanceof Error ? error : new Error('An unknown error occurred'),
        message: t(
          'channelListItem.failedMarkUnread.text',
          'Failed to mark channel as unread',
        ),
        severity: 'error',
        type: 'api:channel:markUnread:failed',
      });
    }
  };

  return {
    hasUnread,
    title: hasUnread
      ? t('channelListItem.markRead.title', 'Mark as Read')
      : t('channelListItem.markUnread.title', 'Mark as Unread'),
    toggle,
  };
};

const usePinAction = (): ChannelActionBehavior => {
  const { t } = useTranslationContext();
  const { addNotification } = useNotificationApi();
  const { channel } = useChannelListItemContext();
  const membership = useChannelMembershipState(channel);

  const isPinned = membership.pinned_at != null;

  const toggle = async () => {
    try {
      if (isPinned) {
        await channel.unpin();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('channelListItem.channelUnpinned.text', 'Channel unpinned'),
          severity: 'success',
          type: 'api:channel:unpin:success',
        });
      } else {
        await channel.pin();
        addNotification({
          context: { channel },
          emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
          message: t('channelListItem.channelPinned.text', 'Channel pinned'),
          severity: 'success',
          type: 'api:channel:pin:success',
        });
      }
    } catch (error) {
      addNotification({
        context: { channel },
        emitter: CHANNEL_LIST_ITEM_ACTIONS_EMITTER,
        error: error instanceof Error ? error : new Error('An unknown error occurred'),
        message: t(
          'channelListItem.failedUpdateChannelPinned.text',
          'Failed to update channel pinned status',
        ),
        severity: 'error',
        type: isPinned ? 'api:channel:unpin:failed' : 'api:channel:pin:failed',
      });
    }
  };

  return {
    'aria-pressed': isPinned,
    title: isPinned ? t('common.unpin.title', 'Unpin') : t('common.pin.title', 'Pin'),
    toggle,
  };
};

/**
 * An item of a channel-list row's action set: a `quick` button shown on the row, a `dropdown`
 * item in the row's actions menu, or the `quick-dropdown-toggle` button that opens that menu.
 * `type` is unique within the set and is what `useBaseChannelActionSetFilter` filters by. A
 * `dropdown` item's `Component` should render a `ContextMenuButton`, so it gets the `menuitem`
 * role and the menu's keyboard navigation reaches it.
 */
export type ChannelActionSetItem =
  | (({ placement: 'quick' } | { placement: 'dropdown' }) & {
      type: string;
      Component: React.ComponentType;
    })
  | {
      placement: 'quick-dropdown-toggle';
      Component: React.ComponentType<ComponentPropsWithRef<'button'>>;
    };

const defaultComponents = {
  dropdown: {
    Archive() {
      const { IconArchive } = useComponentContextIcons();
      const behaviorProps = useDropdownActionButtonProps(useArchiveAction());

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-archive'
          Icon={IconArchive}
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
    BlockUser() {
      const { IconNoSign } = useComponentContextIcons();
      const behaviorProps = useDropdownActionButtonProps(useBlockUserAction());

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-ban'
          Icon={IconNoSign}
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
    Leave() {
      const { IconLeave } = useComponentContextIcons();
      const behaviorProps = useDropdownActionButtonProps(useLeaveAction());

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-leave'
          Icon={IconLeave}
          variant='destructive'
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
    MarkUnread() {
      const { IconNotification, IconSquareCheck } = useComponentContextIcons();
      const { hasUnread, ...action } = useMarkUnreadAction();
      const behaviorProps = useDropdownActionButtonProps(action);

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-mark-unread'
          Icon={hasUnread ? IconSquareCheck : IconNotification}
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
    Mute() {
      const { IconMute } = useComponentContextIcons();
      const behaviorProps = useDropdownActionButtonProps(useMuteAction());

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-mute'
          Icon={IconMute}
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
    Pin() {
      const { IconPin } = useComponentContextIcons();
      const behaviorProps = useDropdownActionButtonProps(usePinAction());

      return (
        <ContextMenuButton
          aria-label={behaviorProps.title}
          data-testid='dropdown-action-pin'
          Icon={IconPin}
          {...behaviorProps}
        >
          {behaviorProps.title}
        </ContextMenuButton>
      );
    },
  },
  quick: {
    Archive() {
      const { IconArchive } = useComponentContextIcons();
      const behaviorProps = useQuickActionButtonProps(useArchiveAction());

      return (
        <Button
          appearance='ghost'
          aria-label={behaviorProps.title}
          circular
          data-testid='quick-action-archive'
          size='sm'
          variant='secondary'
          {...behaviorProps}
        >
          <IconArchive />
        </Button>
      );
    },
    Mute() {
      const { IconMute } = useComponentContextIcons();
      const behaviorProps = useQuickActionButtonProps(useMuteAction());

      return (
        <Button
          appearance='ghost'
          aria-label={behaviorProps.title}
          circular
          data-testid='quick-action-mute'
          size='sm'
          variant='secondary'
          {...behaviorProps}
        >
          <IconMute />
        </Button>
      );
    },
  },
  QuickDropdownToggle: forwardRef<HTMLButtonElement>((_, ref) => {
    const { IconMore } = useComponentContextIcons();
    const { channel } = useChannelListItemContext();
    const { t } = useTranslationContext();

    const dialogId = ChannelListItemActionButtons.getDialogId({
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      channelId: channel.id!,
    });
    const { dialog, dialogManager } = useDialogOnNearestManager({ id: dialogId });
    const dialogIsOpen = useDialogIsOpen(dialogId, dialogManager?.id);

    return (
      <Button
        appearance='ghost'
        aria-expanded={dialogIsOpen}
        aria-label={t(
          'channelListItem.openChannelActionsMenu.ariaLabel',
          'Open Channel Actions Menu',
        )}
        aria-pressed={dialogIsOpen}
        circular
        data-testid='channel-list-item-dropdown-toggle'
        onClick={(e) => {
          e.stopPropagation();

          dialog.toggle();
        }}
        ref={ref}
        size='sm'
        variant='secondary'
      >
        <IconMore />
      </Button>
    );
  }),
};

defaultComponents.QuickDropdownToggle.displayName = 'QuickDropdownToggle';

/**
 * The channel-list row's default actions: the menu toggle, Mute as a quick action, and Archive,
 * Block User, Pin and Leave in the menu. Start from it to filter, reorder or extend the set passed to
 * `ChannelListItemActionButtons` as `channelActionSet`.
 */
export const defaultChannelActionSet: ChannelActionSetItem[] = [
  {
    Component: defaultComponents.QuickDropdownToggle,
    placement: 'quick-dropdown-toggle',
  },
  {
    Component: defaultComponents.quick.Mute,
    placement: 'quick',
    type: 'mute',
  },
  {
    Component: defaultComponents.dropdown.Archive,
    placement: 'dropdown',
    type: 'archive',
  },
  {
    Component: defaultComponents.dropdown.BlockUser,
    placement: 'dropdown',
    type: 'blockUser',
  },
  {
    Component: defaultComponents.dropdown.Pin,
    placement: 'dropdown',
    type: 'pin',
  },
  {
    Component: defaultComponents.dropdown.Leave,
    placement: 'dropdown',
    type: 'leave',
  },
];

/**
 * "Mark as Unread" on a read channel, "Mark as Read" on a channel with a dot or a count. Not in
 * {@link defaultChannelActionSet}: add it to the set passed as `channelActionSet`. Offered only to
 * members of a channel with read events on, and the app must have the feature turned on by Stream,
 * or every mark fails with the `api:channel:markUnread:failed` notification.
 *
 * Build the set once, at module scope, so the filter's memo holds across renders:
 *
 * ```tsx
 * const channelActionSet = defaultChannelActionSet.flatMap((item) =>
 *   'type' in item && item.type === 'leave' ? [markUnreadChannelAction, item] : [item],
 * );
 * const ChannelActions = () => (
 *   <ChannelListItemActionButtons channelActionSet={channelActionSet} />
 * );
 *
 * <WithComponents overrides={{ ChannelListItemActionButtons: ChannelActions }}>
 *   <ChannelList />
 * </WithComponents>;
 * ```
 */
export const markUnreadChannelAction: ChannelActionSetItem = {
  Component: defaultComponents.dropdown.MarkUnread,
  placement: 'dropdown',
  type: 'markUnread',
};

/**
 * Drops the items of the default types that the connected user cannot perform on the row's
 * channel: `mute` and `leave` without the matching capability, `archive` and `pin` for a
 * non-member, `blockUser` unless the user is a member of a two-member channel whose other member
 * can be blocked, and `markUnread` for a non-member or a channel with read events off. The toggle
 * and items of any other `type` are kept.
 */
export const useBaseChannelActionSetFilter = (
  channelActionSet: ChannelActionSetItem[],
) => {
  const { client } = useChatContext();
  const { channel } = useChannelListItemContext();
  const membership = useChannelMembershipState(channel);
  const otherMemberId = useOtherMemberId();
  const memberCount = channel.data?.member_count ?? 0;
  const connectedUserIsMember = typeof membership.user !== 'undefined';
  const isDirectMessageChannel = connectedUserIsMember && memberCount === 2;
  const canBlockUser =
    isDirectMessageChannel && isBlockableUser(otherMemberId, client.userId);

  const ownCapabilities = channel.data?.own_capabilities;
  // Outside the memo, so the cached result follows config and capability changes.
  const readEventsEnabled = useChannelReadEventsEnabled(channel);

  return useMemo(() => {
    const filtered = channelActionSet.filter((action) => {
      if (action.placement === 'quick-dropdown-toggle') return true;

      switch (action.type) {
        case 'archive':
          return connectedUserIsMember;
        case 'mute':
          return ownCapabilities?.includes('mute-channel');
        case 'blockUser':
          return canBlockUser;
        case 'leave':
          return ownCapabilities?.includes('leave-channel');
        case 'markUnread':
          // Without read events the LLC throws before sending, and the server ignores a
          // non-member's mark.
          return connectedUserIsMember && readEventsEnabled;
        case 'pin':
          return connectedUserIsMember;
        default:
          return true;
      }
    });

    return filtered;
  }, [
    canBlockUser,
    channelActionSet,
    connectedUserIsMember,
    ownCapabilities,
    readEventsEnabled,
  ]);
};
