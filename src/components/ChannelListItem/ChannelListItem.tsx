import throttle from 'lodash.throttle';
import type React from 'react';
import { useContext, useEffect, useMemo, useState } from 'react';
import type { Channel, LocalMessage, MessagePaginatorAggregateState } from 'stream-chat';

import { useStateStore } from '../../store';

import { ChannelListItemUI as DefaultChannelListItemUI } from './ChannelListItemUI';
import { useIsChannelMuted } from './hooks/useIsChannelMuted';
import { useChannelPreviewInfo } from './hooks/useChannelPreviewInfo';
import type { MessageDeliveryStatus } from './hooks/useMessageDeliveryStatus';
import { useMessageDeliveryStatus } from './hooks/useMessageDeliveryStatus';
import type { GroupChannelDisplayInfo } from './utils';
import type { ChannelListItemLabelConfig } from './utils.a11y';
import {
  useChatContext,
  useComponentContext,
  useWorkspaceNavigation,
} from '../../context';
import { useChannelMembershipState } from '../ChannelList';
import { requireContext } from '../../context/requireContext';
import { ChannelListItemContext } from '../../context/ChannelListItemContext';

export type ChannelListItemUIProps = ChannelListItemProps & {
  /**
   * Configures the row's accessible name: part overrides, order, separator, or a full `build`.
   * Supply it from a `ComponentContext`-provided `ChannelListItemUI`. See
   * `composeChannelListItemAccessibleLabel`.
   */
  accessibleLabelConfig?: ChannelListItemLabelConfig;
  /**
   * Name the avatar's initials come from: the channel's `name`, or in a DM the other member's name.
   * `null` when the channel has neither, so the avatar shows its fallback icon. When left out, the
   * avatar uses `displayTitle`. A wrapper that passes its own `displayTitle` and wants the avatar to
   * follow it passes `avatarName` too.
   */
  avatarName?: string | null;
  displayImage?: string;
  displayTitle?: string;
  /** Members for the group avatar; empty unless the channel has more than 2 members. */
  groupChannelDisplayInfo?: GroupChannelDisplayInfo;
  /** Whether the channel has more than 2 members, so its avatar falls back to the people icon. */
  isGroupChannel?: boolean;
  /**
   * Whether the user marked the whole channel unread without picking a message
   * (`channel.state.softUnread`). The default row then shows a dot instead of a count, unless
   * `unread` is above 0. False while the channel is muted, as `unread` is 0 then.
   */
  softUnread?: boolean;
  /** See {@link ChannelListItemProps.previewedMessage}. */
  previewedMessage?: LocalMessage;
  /** Delivery status of the previewed message. Undefined when it is not an own message. */
  messageDeliveryStatus?: MessageDeliveryStatus;
  muted?: boolean;
  pinned?: boolean;
  /** Unread message count, 0 while the channel is muted. */
  unread?: number;
};

export type ChannelListItemProps = {
  /** Channel to preview: a `ChannelList` item, or any channel, e.g. in search results. */
  channel: Channel;
  /** Whether the channel is the active one. Defaults to whether it is shown in the workspace. */
  active?: boolean;
  /** Custom class for the row button. */
  className?: string;
  /**
   * Message previewed by the item. Defaults to the channel's latest message
   * (`channel.messagePaginator.aggregateState.latestMessage`); a search result passes the matched
   * message instead.
   */
  previewedMessage?: LocalMessage;
  /** Replaces the default click handler, which opens the channel in the workspace. */
  onSelect?: (event: React.MouseEvent) => void;
};

export const useChannelListItemContext = () =>
  requireContext(
    useContext(ChannelListItemContext),
    'useChannelListItemContext',
    'ChannelListItemUI',
  );

type OwnReadState = { softUnread: boolean; unreadCount: number };

const latestMessageSelector = ({ latestMessage }: MessagePaginatorAggregateState) => ({
  latestMessage: latestMessage ?? undefined,
});

export const ChannelListItem = (props: ChannelListItemProps) => {
  const { active, channel } = props;
  const { ChannelListItemUI = DefaultChannelListItemUI } = useComponentContext();
  const { client } = useChatContext();
  // Active means this channel is shown in the workspace. Keyed on its own `cid`, so every open
  // channel highlights independently.
  const channelOpenInSlot = useWorkspaceNavigation().isChannelActive(
    channel.cid ?? undefined,
  );
  const {
    avatarName,
    displayImage,
    displayTitle,
    groupChannelDisplayInfo,
    isGroupChannel,
  } = useChannelPreviewInfo({ channel });
  const membership = useChannelMembershipState(channel);

  const { latestMessage: trackedLatestMessage } = useStateStore(
    channel.messagePaginator.aggregateState,
    latestMessageSelector,
  );
  const previewedMessage = props.previewedMessage ?? trackedLatestMessage;

  const { messageDeliveryStatus } = useMessageDeliveryStatus({
    channel,
    lastMessage: previewedMessage,
  });

  const isActive = typeof active === 'undefined' ? !!channelOpenInSlot : active;
  const { muted } = useIsChannelMuted(channel);

  // The channel owns these values: `countUnread()` with no argument returns
  // `read[ownUserId].unread_messages`, and `state.softUnread` returns `read[ownUserId].soft_unread`,
  // which every event that moves them writes first. Reading the store means the guards on those
  // writes (a thread read is not a channel read, a read by somebody else is not ours) hold here too.
  // Both are held in one state, so an event that sets the flag and the count in one write gives one
  // render, never a frame with a dot next to a count.
  const [readState, setReadState] = useState<OwnReadState>(() => ({
    softUnread: channel.state.softUnread,
    unreadCount: channel.countUnread(),
  }));

  useEffect(() => {
    const ownUserId = client.user?.id;
    // Throttled because a backfill or a burst of traffic can move the count many times in a frame.
    // Leading edge, so the first change still lands at once.
    // Keeps the previous object when nothing changed, so the emission on subscribe does not
    // re-render.
    const apply = throttle(
      (next: OwnReadState) =>
        setReadState((previous) =>
          previous.softUnread === next.softUnread &&
          previous.unreadCount === next.unreadCount
            ? previous
            : next,
        ),
      400,
    );

    const unsubscribe = channel.state.subscribeWithSelector(({ read }): OwnReadState => {
      const ownRead = ownUserId ? read[ownUserId] : undefined;
      return {
        softUnread: ownRead?.soft_unread === true,
        unreadCount: ownRead?.unread_messages ?? 0,
      };
    }, apply);

    return () => {
      apply.cancel();
      unsubscribe();
    };
  }, [channel, client]);

  // A muted channel still counts unread but does not advertise it, by a count or a dot. Applied at
  // render, not in the subscription, so muting and unmuting show up without waiting on the throttle.
  const unread = muted ? 0 : readState.unreadCount;
  const softUnread = !muted && readState.softUnread;

  const channelPreviewContextValue = useMemo(() => ({ channel }), [channel]);

  if (!ChannelListItemUI) return null;

  return (
    <ChannelListItemContext.Provider value={channelPreviewContextValue}>
      <ChannelListItemUI
        {...props}
        active={isActive}
        avatarName={avatarName ?? null}
        displayImage={displayImage}
        displayTitle={displayTitle}
        groupChannelDisplayInfo={groupChannelDisplayInfo}
        isGroupChannel={isGroupChannel}
        messageDeliveryStatus={messageDeliveryStatus}
        muted={muted}
        pinned={membership.pinned_at != null}
        previewedMessage={previewedMessage}
        softUnread={softUnread}
        unread={unread}
      />
    </ChannelListItemContext.Provider>
  );
};
