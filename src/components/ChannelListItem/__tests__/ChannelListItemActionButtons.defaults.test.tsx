import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type {
  Channel,
  ChannelStateData,
  MuteChannelResponse,
  StreamResponse,
} from 'stream-chat';
import { asTimestampNS } from 'stream-chat';
import { fromPartial } from '@total-typescript/shoehorn';

import { ChannelSearchSource, SearchController } from 'stream-chat';

import { Chat } from '../../Chat';
import { ChannelNavigation } from '../../ChannelList/ChannelNavigation';
import { ChannelListItem } from '../ChannelListItem';
import {
  type ChannelActionSetItem,
  ChannelListItemActionButtons,
  defaultChannelActionSet,
  markUnreadChannelAction,
} from '../index';
import { ContextMenuButton, useContextMenuContext } from '../../Dialog';
import { NotificationList, useNotificationApi } from '../../Notifications';
import { WithComponents } from '../../../context';
import { axe } from '../../../../axe-helper';
import * as packageRoot from '../../../index';
import {
  generateMember,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';
import { ResizeObserverMock } from '../../../mock-builders/browser';
import { convertDateToTimestamp } from '../../../mock-builders';

const ResizeObserverConstructor =
  ResizeObserverMock as unknown as typeof window.ResizeObserver;

describe('ChannelListItemActionButtons defaults', () => {
  const alice = generateUser({ id: 'alice-id' });
  const bob = generateUser({ id: 'bob-id' });

  const ownCapabilities = [
    'ban-channel-members',
    'leave-channel',
    'mark-read',
    'mute-channel',
    'read-events',
    'send-message',
  ];

  const setMuted = (channel: Channel) =>
    channel.state.partialNext({
      muteStatus: {
        createdAt: convertDateToTimestamp(new Date()),
        expiresAt: null,
        muted: true,
      },
    });

  beforeEach(() => {
    window.ResizeObserver = ResizeObserverConstructor;
  });

  afterEach(() => {
    vi.clearAllMocks();
    // @ts-expect-error - restore original ResizeObserver after test
    delete window.ResizeObserver;
  });

  const setupTwoMemberGroupChannel = async (overrides?: {
    channelOverrides?: Record<string, unknown>;
    memberOverrides?: Array<Record<string, unknown>>;
  }) => {
    const { channels, client } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            id: 'two-member-group',
            member_count: 2,
            own_capabilities: ownCapabilities,
            ...overrides?.channelOverrides,
          },
          members: [
            generateMember({ user: alice, ...overrides?.memberOverrides?.[0] }),
            generateMember({ user: bob, ...overrides?.memberOverrides?.[1] }),
          ],
          messages: [],
        },
      ],
      customUser: alice,
    });
    const channel = channels[0];
    // Set membership so the filter recognizes the connected user as a member
    channel.state.membership = fromPartial({
      user: alice,
      user_id: alice.id,
    });
    return { channel, client };
  };

  const openDropdownMenu = () => {
    const toggle = screen.getByTestId('channel-list-item-dropdown-toggle');
    act(() => {
      fireEvent.click(toggle);
    });
  };

  describe('mute action', () => {
    it('mutes channel from quick action with success notification', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'mute').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      act(() => {
        fireEvent.click(muteButton);
      });

      await waitFor(() => {
        expect(channel.mute).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel muted',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('shows error notification when mute fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'mute').mockRejectedValueOnce(new Error('mute failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      act(() => {
        fireEvent.click(muteButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel mute status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:mute:failed',
            }),
          }),
        );
      });
    });

    it('unmutes a muted channel from quick action with success notification', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      // Mute state lives in the reactive `muteStatus` slice, which the client keeps in sync with
      // its own `mutedChannels`.
      act(() => setMuted(channel));
      vi.spyOn(channel, 'unmute').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const unmuteButton = screen.getByTestId('quick-action-mute');
      expect(unmuteButton).toHaveAttribute('aria-pressed', 'true');

      act(() => {
        fireEvent.click(unmuteButton);
      });

      await waitFor(() => {
        expect(channel.unmute).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel unmuted',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('shows error notification when unmute fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      act(() => setMuted(channel));
      vi.spyOn(channel, 'unmute').mockRejectedValueOnce(new Error('unmute failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const unmuteButton = screen.getByTestId('quick-action-mute');
      act(() => {
        fireEvent.click(unmuteButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel mute status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:unmute:failed',
            }),
          }),
        );
      });
    });

    it('marks the mute button busy via aria-disabled/aria-busy (not native disabled) while in flight', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const p = Promise.withResolvers<StreamResponse<MuteChannelResponse>>();
      vi.spyOn(channel, 'mute').mockReturnValue(p.promise);

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      act(() => {
        fireEvent.click(muteButton);
      });

      await waitFor(() => {
        expect(muteButton).toHaveAttribute('aria-disabled', 'true');
        expect(muteButton).toHaveAttribute('aria-busy', 'true');
      });
      // Not the native `disabled` attribute, which would blur the button.
      expect(muteButton).not.toBeDisabled();

      act(() => {
        p.resolve(fromPartial({}));
      });

      await waitFor(() => {
        expect(muteButton).not.toHaveAttribute('aria-disabled');
        expect(muteButton).not.toHaveAttribute('aria-busy');
      });
    });

    it('keeps focus on the quick mute button throughout the request (never blurs)', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const p = Promise.withResolvers<StreamResponse<MuteChannelResponse>>();
      vi.spyOn(channel, 'mute').mockReturnValue(p.promise);

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      muteButton.focus();
      act(() => {
        fireEvent.click(muteButton);
      });

      // aria-disabled keeps the button in the focus order, so it never loses focus mid-request.
      await waitFor(() => expect(muteButton).toHaveAttribute('aria-busy', 'true'));
      expect(muteButton).toHaveFocus();

      act(() => {
        p.resolve(fromPartial({}));
      });

      await waitFor(() => expect(muteButton).not.toHaveAttribute('aria-busy'));
      expect(muteButton).toHaveFocus();
    });

    it('ignores re-activation while a request is in flight', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const p = Promise.withResolvers<StreamResponse<MuteChannelResponse>>();
      const muteSpy = vi.spyOn(channel, 'mute').mockReturnValue(p.promise);

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      act(() => {
        fireEvent.click(muteButton);
      });
      await waitFor(() => expect(muteButton).toHaveAttribute('aria-busy', 'true'));

      // A second activation while busy must be ignored (guarded in onClick).
      act(() => {
        fireEvent.click(muteButton);
      });
      expect(muteSpy).toHaveBeenCalledTimes(1);

      act(() => {
        p.resolve(fromPartial({}));
      });
      await waitFor(() => expect(muteButton).not.toHaveAttribute('aria-busy'));
    });

    it('collapses two same-tick activations into a single request', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const p = Promise.withResolvers<StreamResponse<MuteChannelResponse>>();
      const muteSpy = vi.spyOn(channel, 'mute').mockReturnValue(p.promise);

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const muteButton = screen.getByTestId('quick-action-mute');
      // Two clicks in the same tick, before the busy state commits: the ref latch must still
      // collapse them into one toggle.
      act(() => {
        fireEvent.click(muteButton);
        fireEvent.click(muteButton);
      });
      expect(muteSpy).toHaveBeenCalledTimes(1);

      act(() => {
        p.resolve(fromPartial({}));
      });
      await waitFor(() => expect(muteButton).not.toHaveAttribute('aria-busy'));
    });
  });

  describe('block user action', () => {
    it('blocks the other member with client.blockUser from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(client, 'blockUser').mockResolvedValue(fromPartial({}));
      const banUserSpy = vi.spyOn(channel, 'banUser');
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const menu = document.querySelector('.str-chat__context-menu') as HTMLElement;
      expect(menu).toHaveAttribute('aria-label');
      expect(menu.getAttribute('aria-label')).toBeTruthy();
      act(() => {
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Block User' }));
      });

      await waitFor(() => {
        expect(client.blockUser).toHaveBeenCalledWith(bob.id);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'User blocked',
            options: expect.objectContaining({
              severity: 'success',
              type: 'api:user:block:success',
            }),
          }),
        );
      });
      expect(banUserSpy).not.toHaveBeenCalled();
    });

    it('unblocks a blocked user with client.unblockUser from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      client.blockedUsers.partialNext({ userIds: [bob.id] });
      vi.spyOn(client, 'unblockUser').mockResolvedValue(fromPartial({}));
      const unbanUserSpy = vi.spyOn(channel, 'unbanUser');
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const unblockButton = screen.getByTestId('dropdown-action-ban');
      expect(unblockButton).toHaveTextContent('Unblock');
      expect(unblockButton).toHaveAttribute('aria-pressed', 'true');

      act(() => {
        fireEvent.click(unblockButton);
      });

      await waitFor(() => {
        expect(client.unblockUser).toHaveBeenCalledWith(bob.id);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'User unblocked',
            options: expect.objectContaining({
              severity: 'success',
              type: 'api:user:unblock:success',
            }),
          }),
        );
      });
      expect(unbanUserSpy).not.toHaveBeenCalled();
    });

    it('shows Block User for a member banned from the channel but not blocked', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel({
        memberOverrides: [undefined as never, { banned: true }],
      });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const blockButton = screen.getByTestId('dropdown-action-ban');
      expect(blockButton).toHaveTextContent('Block User');
      expect(blockButton).toHaveAttribute('aria-pressed', 'false');
    });

    it('shows error notification when block fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(client, 'blockUser').mockRejectedValueOnce(new Error('block failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const blockButton = screen.getByTestId('dropdown-action-ban');
      act(() => {
        fireEvent.click(blockButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to block user',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:user:block:failed',
            }),
          }),
        );
      });
    });

    it('shows error notification when unblock fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      client.blockedUsers.partialNext({ userIds: [bob.id] });
      vi.spyOn(client, 'unblockUser').mockRejectedValueOnce(new Error('unblock failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-ban'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to block user',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:user:unblock:failed',
            }),
          }),
        );
      });
    });
  });

  describe('leave channel action', () => {
    it('leaves channel from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'removeMembers').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const menu = document.querySelector('.str-chat__context-menu') as HTMLElement;
      act(() => {
        fireEvent.click(within(menu).getByRole('menuitem', { name: 'Leave Channel' }));
      });

      await waitFor(() => {
        expect(channel.removeMembers).toHaveBeenCalledWith({ members: [alice.id] });
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Left channel',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('shows error notification when leave fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'removeMembers').mockRejectedValueOnce(new Error('leave failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const leaveButton = screen.getByTestId('dropdown-action-leave');
      act(() => {
        fireEvent.click(leaveButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to leave channel',
            options: expect.objectContaining({ severity: 'error' }),
          }),
        );
      });
    });
  });

  describe('archive action', () => {
    it('archives channel from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'archive').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const archiveButton = screen.getByTestId('dropdown-action-archive');
      expect(archiveButton).toHaveTextContent('Archive');

      act(() => {
        fireEvent.click(archiveButton);
      });

      await waitFor(() => {
        expect(channel.archive).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel archived',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('closes the dropdown menu when an action item is activated', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'archive').mockResolvedValue(fromPartial({}));

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();
      expect(document.querySelector('.str-chat__context-menu')).toBeInTheDocument();

      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-archive'));
      });

      // A dropdown item closes the menu on activation while the action runs in the background,
      // deferred a frame, so wait for both the menu to close and the action to fire.
      await waitFor(() => {
        expect(document.querySelector('.str-chat__context-menu')).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(channel.archive).toHaveBeenCalledTimes(1);
      });
    });

    it('unarchives an archived channel from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      channel.state.membership = fromPartial({
        ...channel.state.membership,
        archived_at: convertDateToTimestamp('2024-01-01T00:00:00Z'),
      });
      vi.spyOn(channel, 'unarchive').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const unarchiveButton = screen.getByTestId('dropdown-action-archive');
      expect(unarchiveButton).toHaveTextContent('Unarchive');

      act(() => {
        fireEvent.click(unarchiveButton);
      });

      await waitFor(() => {
        expect(channel.unarchive).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel unarchived',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('shows error notification when archive fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'archive').mockRejectedValueOnce(new Error('archive failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const archiveButton = screen.getByTestId('dropdown-action-archive');
      act(() => {
        fireEvent.click(archiveButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel archive status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:archive:failed',
            }),
          }),
        );
      });
    });

    it('shows an unarchive error notification when unarchive fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      channel.state.membership = fromPartial({
        ...channel.state.membership,
        archived_at: convertDateToTimestamp('2024-01-01T00:00:00Z'),
      });
      vi.spyOn(channel, 'unarchive').mockRejectedValueOnce(new Error('unarchive failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-archive'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel archive status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:unarchive:failed',
            }),
          }),
        );
      });
    });
  });

  describe('pin action', () => {
    it('pins channel from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'pin').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const pinButton = screen.getByTestId('dropdown-action-pin');
      expect(pinButton).toHaveTextContent('Pin');

      act(() => {
        fireEvent.click(pinButton);
      });

      await waitFor(() => {
        expect(channel.pin).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel pinned',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('unpins a pinned channel from dropdown', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      channel.state.membership = fromPartial({
        ...channel.state.membership,
        pinned_at: convertDateToTimestamp('2024-01-01T00:00:00Z'),
      });
      vi.spyOn(channel, 'unpin').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const unpinButton = screen.getByTestId('dropdown-action-pin');
      expect(unpinButton).toHaveTextContent('Unpin');

      act(() => {
        fireEvent.click(unpinButton);
      });

      await waitFor(() => {
        expect(channel.unpin).toHaveBeenCalledTimes(1);
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Channel unpinned',
            options: expect.objectContaining({ severity: 'success' }),
          }),
        );
      });
    });

    it('shows error notification when pin fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'pin').mockRejectedValueOnce(new Error('pin failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      const pinButton = screen.getByTestId('dropdown-action-pin');
      act(() => {
        fireEvent.click(pinButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel pinned status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:pin:failed',
            }),
          }),
        );
      });
    });

    it('shows an unpin error notification when unpin fails', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      channel.state.membership = fromPartial({
        ...channel.state.membership,
        pinned_at: convertDateToTimestamp('2024-01-01T00:00:00Z'),
      });
      vi.spyOn(channel, 'unpin').mockRejectedValueOnce(new Error('unpin failed'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      openDropdownMenu();

      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-pin'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to update channel pinned status',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:unpin:failed',
            }),
          }),
        );
      });
    });
  });

  describe('mark unread action', () => {
    // As the docs show it: before "Leave", the destructive action.
    const channelActionSet: ChannelActionSetItem[] = defaultChannelActionSet.flatMap(
      (item) =>
        'type' in item && item.type === 'leave'
          ? [markUnreadChannelAction, item]
          : [item],
    );
    const ChannelActions = () => (
      <ChannelListItemActionButtons channelActionSet={channelActionSet} />
    );

    const seedOwnRead = (
      channel: Channel,
      {
        soft_unread,
        unread_messages,
      }: { soft_unread?: boolean; unread_messages: number },
    ) => {
      const { read } = channel.state.getLatestValue();
      channel.state.partialNext({
        read: {
          ...read,
          [alice.id]: fromPartial<ChannelStateData['read'][string]>({
            ...read[alice.id],
            soft_unread,
            unread_messages,
            user: alice,
          }),
        },
      });
    };

    const renderWithAction = (
      channel: Channel,
      client: Parameters<typeof Chat>[0]['client'],
    ) =>
      render(
        <Chat client={client}>
          <WithComponents overrides={{ ChannelListItemActionButtons: ChannelActions }}>
            <ChannelListItem channel={channel} />
          </WithComponents>
        </Chat>,
      );

    it('is exported from the package root', () => {
      expect(packageRoot.markUnreadChannelAction).toBe(markUnreadChannelAction);
      expect(markUnreadChannelAction).toMatchObject({
        placement: 'dropdown',
        type: 'markUnread',
      });
    });

    it('is not in the default action set', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      expect(defaultChannelActionSet).not.toContain(markUnreadChannelAction);

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });
      openDropdownMenu();

      expect(screen.queryByTestId('dropdown-action-mark-unread')).not.toBeInTheDocument();
    });

    it('offers "Mark as Unread" on a read channel, between Pin and Leave', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { unread_messages: 0 });

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();

      const item = screen.getByTestId('dropdown-action-mark-unread');
      expect(item).toHaveTextContent('Mark as Unread');
      expect(item).toHaveAttribute('aria-label', 'Mark as Unread');
      expect(item).not.toHaveAttribute('aria-pressed');
      expect(item.querySelector('.str-chat__icon--notification')).toBeInTheDocument();

      // Scoped to the new item: the existing toggles carry `aria-pressed` on `role="menuitem"`.
      expect(await axe(item)).toHaveNoViolations();

      const menu = screen.getByTestId('channel-list-item-context-menu');
      const order = Array.from(
        menu.querySelectorAll('[data-testid^="dropdown-action-"]'),
      ).map((element) => element.getAttribute('data-testid'));
      expect(order.indexOf('dropdown-action-mark-unread')).toBe(
        order.indexOf('dropdown-action-pin') + 1,
      );
      expect(order.indexOf('dropdown-action-leave')).toBe(
        order.indexOf('dropdown-action-mark-unread') + 1,
      );
    });

    it('marks the whole channel unread, with no message and no success notification', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { unread_messages: 0 });
      vi.spyOn(channel, 'markUnread').mockResolvedValue(fromPartial({}));
      const markReadSpy = vi.spyOn(channel, 'markReadViaReporter');
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-mark-unread'));
      });

      await waitFor(() => {
        expect(channel.markUnread).toHaveBeenCalledTimes(1);
      });
      expect(channel.markUnread).toHaveBeenCalledWith();
      expect(markReadSpy).not.toHaveBeenCalled();
      expect(addSpy).not.toHaveBeenCalled();
      // Activating the item closes the menu.
      expect(
        screen.queryByTestId('channel-list-item-context-menu'),
      ).not.toBeInTheDocument();
    });

    it.each([
      ['a dot', { soft_unread: true, unread_messages: 0 }],
      ['a count', { unread_messages: 3 }],
    ])(
      'offers "Mark as Read" on a channel with %s and marks it read',
      async (_, read) => {
        const { channel, client } = await setupTwoMemberGroupChannel();
        seedOwnRead(channel, read);
        vi.spyOn(channel, 'markReadViaReporter').mockResolvedValue(fromPartial({}));
        const markUnreadSpy = vi.spyOn(channel, 'markUnread');
        const addSpy = vi.spyOn(client.notifications, 'add');

        act(() => {
          renderWithAction(channel, client);
        });
        openDropdownMenu();

        const item = screen.getByTestId('dropdown-action-mark-unread');
        expect(item).toHaveTextContent('Mark as Read');
        expect(item).toHaveAttribute('aria-label', 'Mark as Read');
        expect(item.querySelector('.str-chat__icon--square-check')).toBeInTheDocument();

        act(() => {
          fireEvent.click(item);
        });

        await waitFor(() => {
          expect(channel.markReadViaReporter).toHaveBeenCalledTimes(1);
        });
        expect(markUnreadSpy).not.toHaveBeenCalled();
        expect(addSpy).not.toHaveBeenCalled();
      },
    );

    it('offers "Mark as Read" on a muted channel whose dot is hidden', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { soft_unread: true, unread_messages: 0 });
      setMuted(channel);

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();

      expect(
        document.querySelector('.str-chat__channel-list-item__soft-unread-dot'),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('dropdown-action-mark-unread')).toHaveTextContent(
        'Mark as Read',
      );
    });

    it('follows the read state while the menu is open', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { unread_messages: 0 });

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      expect(screen.getByTestId('dropdown-action-mark-unread')).toHaveTextContent(
        'Mark as Unread',
      );

      act(() => {
        seedOwnRead(channel, { soft_unread: true, unread_messages: 0 });
      });
      expect(screen.getByTestId('dropdown-action-mark-unread')).toHaveTextContent(
        'Mark as Read',
      );

      act(() => {
        seedOwnRead(channel, { soft_unread: false, unread_messages: 0 });
      });
      expect(screen.getByTestId('dropdown-action-mark-unread')).toHaveTextContent(
        'Mark as Unread',
      );
    });

    it('reports a failed mark unread', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { unread_messages: 0 });
      vi.spyOn(channel, 'markUnread').mockRejectedValueOnce(new Error('limit reached'));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-mark-unread'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to mark channel as unread',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:markUnread:failed',
            }),
          }),
        );
      });
    });

    // A message marked unread leaves its id in the snapshot, which draws the separator. `Channel`
    // doesn't re-seed it on reopen and `useMarkRead` holds off while it's set, so only this action
    // can clear it.
    const seedMessageMarkedUnread = (channel: Channel) =>
      channel.messagePaginator.setUnreadSnapshot({
        firstUnreadMessageId: 'first-unread',
        lastReadAt: asTimestampNS(1),
        lastReadMessageId: 'last-read',
        unreadCount: 3,
      });

    it('clears the unread separator once the channel is marked read', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { unread_messages: 3 });
      seedMessageMarkedUnread(channel);
      vi.spyOn(channel, 'markReadViaReporter').mockResolvedValue(fromPartial({}));

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-mark-unread'));
      });

      await waitFor(() => {
        expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual(
          expect.objectContaining({ firstUnreadMessageId: null, unreadCount: 0 }),
        );
      });
      expect(
        channel.messagePaginator.unreadStateSnapshot.getLatestValue().lastReadAt,
      ).toBeGreaterThan(1);
    });

    it('reports a failed mark read and keeps the unread separator', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      seedOwnRead(channel, { soft_unread: true, unread_messages: 0 });
      const snapshot = seedMessageMarkedUnread(channel);
      vi.spyOn(channel, 'markReadViaReporter').mockRejectedValueOnce(
        new Error('network'),
      );
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByTestId('dropdown-action-mark-unread'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to mark channel as read',
            options: expect.objectContaining({
              severity: 'error',
              type: 'api:channel:markRead:failed',
            }),
          }),
        );
      });
      expect(channel.messagePaginator.unreadStateSnapshot.getLatestValue()).toEqual(
        snapshot,
      );
    });

    it('is not offered to a user who is not a member', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      channel.state.membership = fromPartial({});

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();

      expect(screen.queryByTestId('dropdown-action-mark-unread')).not.toBeInTheDocument();
    });

    it.each(['mark-read', 'read-events'])(
      'is not offered without the %s capability',
      async (capability) => {
        const { channel, client } = await setupTwoMemberGroupChannel({
          channelOverrides: {
            own_capabilities: ownCapabilities.filter((c) => c !== capability),
          },
        });

        act(() => {
          renderWithAction(channel, client);
        });
        openDropdownMenu();

        expect(channel.markReadEnabled).toBe(false);
        expect(
          screen.queryByTestId('dropdown-action-mark-unread'),
        ).not.toBeInTheDocument();
      },
    );

    it('follows read events being turned off and on in the client configuration', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const setReadEventsEnabled = (enabled: boolean) =>
        channel.configState.partialNext({
          readEvents: { ...channel.configState.getLatestValue().readEvents, enabled },
        });

      act(() => {
        renderWithAction(channel, client);
      });
      openDropdownMenu();
      expect(screen.getByTestId('dropdown-action-mark-unread')).toBeInTheDocument();

      act(() => {
        setReadEventsEnabled(false);
      });
      expect(screen.queryByTestId('dropdown-action-mark-unread')).not.toBeInTheDocument();

      act(() => {
        setReadEventsEnabled(true);
      });
      expect(screen.getByTestId('dropdown-action-mark-unread')).toBeInTheDocument();
    });
  });

  describe('action set filtering', () => {
    it('hides block user action when channel has more than 2 members', async () => {
      const charlie = generateUser({ id: 'charlie-id' });
      const { channels, client } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'three-member-group',
              member_count: 3,
              own_capabilities: ownCapabilities,
            },
            members: [
              generateMember({ user: alice }),
              generateMember({ user: bob }),
              generateMember({ user: charlie }),
            ],
            messages: [],
          },
        ],
        customUser: alice,
      });
      channels[0].state.membership = fromPartial({ user: alice, user_id: alice.id });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channels[0]} />
          </Chat>,
        );
      });

      openDropdownMenu();

      expect(screen.queryByTestId('dropdown-action-ban')).not.toBeInTheDocument();
    });

    it('hides mute action when mute-channel capability is absent', async () => {
      const { channels, client } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'no-mute',
              member_count: 2,
              own_capabilities: ['leave-channel', 'ban-channel-members', 'send-message'],
            },
            members: [generateMember({ user: alice }), generateMember({ user: bob })],
            messages: [],
          },
        ],
        customUser: alice,
      });
      channels[0].state.membership = fromPartial({ user: alice, user_id: alice.id });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channels[0]} />
          </Chat>,
        );
      });

      expect(screen.queryByTestId('quick-action-mute')).not.toBeInTheDocument();
    });

    it('hides leave action when leave-channel capability is absent', async () => {
      const { channels, client } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'no-leave',
              member_count: 2,
              own_capabilities: ['mute-channel', 'ban-channel-members', 'send-message'],
            },
            members: [generateMember({ user: alice }), generateMember({ user: bob })],
            messages: [],
          },
        ],
        customUser: alice,
      });
      channels[0].state.membership = fromPartial({ user: alice, user_id: alice.id });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channels[0]} />
          </Chat>,
        );
      });

      openDropdownMenu();

      expect(screen.queryByTestId('dropdown-action-leave')).not.toBeInTheDocument();
    });

    it('hides block user action when user is not a channel member', async () => {
      const { channels, client } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'non-member',
              member_count: 2,
              own_capabilities: ownCapabilities,
            },
            members: [generateMember({ user: alice }), generateMember({ user: bob })],
            messages: [],
          },
        ],
        customUser: alice,
      });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channels[0]} />
          </Chat>,
        );
      });

      openDropdownMenu();

      expect(screen.queryByTestId('dropdown-action-ban')).not.toBeInTheDocument();
    });

    it('shows block user action without the ban-channel-members capability', async () => {
      const { channels, client } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'no-ban',
              member_count: 2,
              own_capabilities: ['mute-channel', 'leave-channel', 'send-message'],
            },
            members: [generateMember({ user: alice }), generateMember({ user: bob })],
            messages: [],
          },
        ],
        customUser: alice,
      });
      channels[0].state.membership = fromPartial({ user: alice, user_id: alice.id });

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channels[0]} />
          </Chat>,
        );
      });

      openDropdownMenu();

      expect(screen.getByTestId('dropdown-action-ban')).toBeInTheDocument();
    });
  });

  describe('dropdown toggle', () => {
    it('renders action buttons wrapper', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      expect(screen.getByTestId('channel-list-item-action-buttons')).toBeInTheDocument();
    });

    it('keeps the action buttons in the Tab order (also reachable via Arrow keys)', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      expect(screen.getByTestId('channel-list-item-dropdown-toggle')).not.toHaveAttribute(
        'tabindex',
        '-1',
      );
      expect(screen.getByTestId('quick-action-mute')).not.toHaveAttribute(
        'tabindex',
        '-1',
      );
    });

    it('toggles dropdown menu open and closed', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const toggle = screen.getByTestId('channel-list-item-dropdown-toggle');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');

      act(() => {
        fireEvent.click(toggle);
      });

      await waitFor(() => {
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
      });

      act(() => {
        fireEvent.click(toggle);
      });

      await waitFor(() => {
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
      });
    });

    it('restores focus to the dropdown toggle on Escape', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      const toggle = screen.getByTestId('channel-list-item-dropdown-toggle');

      act(() => {
        fireEvent.click(toggle);
      });

      const firstItem = await screen.findByRole('menuitem', { name: 'Archive' });
      firstItem.focus();

      act(() => {
        fireEvent.keyDown(firstItem, { key: 'Escape' });
      });

      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });

      await waitFor(() => {
        expect(toggle).toHaveFocus();
      });
    });
  });

  describe('custom action set', () => {
    const CustomQuickAction = () => <button type='button'>Custom quick</button>;
    const CustomDropdownAction = () => (
      <ContextMenuButton>Custom dropdown</ContextMenuButton>
    );
    const toggleItem = defaultChannelActionSet.find(
      ({ placement }) => placement === 'quick-dropdown-toggle',
    ) as ChannelActionSetItem;

    const renderWithActionSet = (
      channel: Channel,
      client: Parameters<typeof Chat>[0]['client'],
      channelActionSet: ChannelActionSetItem[],
      children?: React.ReactNode,
    ) => {
      const ActionButtonsWithCustomSet = () => (
        <ChannelListItemActionButtons channelActionSet={channelActionSet} />
      );

      act(() => {
        render(
          <Chat client={client}>
            <WithComponents
              overrides={{ ChannelListItemActionButtons: ActionButtonsWithCustomSet }}
            >
              <ChannelListItem channel={channel} />
              {children}
            </WithComponents>
          </Chat>,
        );
      });
    };

    it('exports the default set and its filter from the package root', () => {
      expect(packageRoot.defaultChannelActionSet).toBe(defaultChannelActionSet);
      expect(packageRoot.useBaseChannelActionSetFilter).toEqual(expect.any(Function));
    });

    it('renders the actions of the channelActionSet it is given', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      renderWithActionSet(channel, client, [
        toggleItem,
        { Component: CustomQuickAction, placement: 'quick', type: 'customQuick' },
        {
          Component: CustomDropdownAction,
          placement: 'dropdown',
          type: 'customDropdown',
        },
      ]);

      expect(screen.getByRole('button', { name: 'Custom quick' })).toBeInTheDocument();
      expect(screen.queryByTestId('quick-action-mute')).not.toBeInTheDocument();

      openDropdownMenu();

      const menu = await screen.findByRole('menu');
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => item.textContent),
      ).toEqual(['Custom dropdown']);
      expect(await axe(menu)).toHaveNoViolations();
    });

    it('extends the default set with actions of new types', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      renderWithActionSet(channel, client, [
        ...defaultChannelActionSet,
        {
          Component: CustomDropdownAction,
          placement: 'dropdown',
          type: 'customDropdown',
        },
      ]);

      expect(screen.getByTestId('quick-action-mute')).toBeInTheDocument();

      openDropdownMenu();

      const menu = await screen.findByRole('menu');
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((item) => item.textContent),
      ).toEqual(['Archive', 'Block User', 'Pin', 'Leave Channel', 'Custom dropdown']);
    });

    it('still drops default actions the user cannot perform from a custom set', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel({
        channelOverrides: { own_capabilities: ['send-message'] },
      });

      renderWithActionSet(channel, client, [
        ...defaultChannelActionSet,
        { Component: CustomQuickAction, placement: 'quick', type: 'customQuick' },
      ]);

      expect(screen.queryByTestId('quick-action-mute')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Custom quick' })).toBeInTheDocument();
    });

    it('renders nothing for an empty action set', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      renderWithActionSet(channel, client, []);

      expect(
        screen.queryByTestId('channel-list-item-action-buttons'),
      ).not.toBeInTheDocument();
    });

    it('renders nothing for dropdown actions without a menu toggle to reach them', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();

      renderWithActionSet(channel, client, [
        {
          Component: CustomDropdownAction,
          placement: 'dropdown',
          type: 'customDropdown',
        },
      ]);

      expect(
        screen.queryByTestId('channel-list-item-action-buttons'),
      ).not.toBeInTheDocument();
    });

    it('shows the notifications of a custom action in the channel-list panel', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      const NotifyingDropdownAction = () => {
        const { addNotification } = useNotificationApi();
        const { closeMenu } = useContextMenuContext();

        return (
          <ContextMenuButton
            onClick={() => {
              closeMenu();
              addNotification({
                emitter: 'CustomRowAction',
                message: 'Custom action done',
                severity: 'success',
              });
            }}
          >
            Notify
          </ContextMenuButton>
        );
      };

      renderWithActionSet(
        channel,
        client,
        [
          toggleItem,
          { Component: NotifyingDropdownAction, placement: 'dropdown', type: 'notify' },
        ],
        <>
          <div data-testid='channel-panel'>
            <NotificationList panel='channel' />
          </div>
          <div data-testid='channel-list-panel'>
            <NotificationList panel='channel-list' />
          </div>
        </>,
      );

      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByRole('menuitem', { name: 'Notify' }));
      });

      expect(
        await within(screen.getByTestId('channel-list-panel')).findByText(
          'Custom action done',
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByTestId('channel-panel')).queryByText('Custom action done'),
      ).not.toBeInTheDocument();
    });
  });

  describe('notification routing', () => {
    let originalNameDescriptor: PropertyDescriptor;

    beforeEach(() => {
      originalNameDescriptor = Object.getOwnPropertyDescriptor(
        ChannelListItemActionButtons,
        'name',
      ) as PropertyDescriptor;
      Object.defineProperty(ChannelListItemActionButtons, 'name', { value: 'a' });
    });

    afterEach(() => {
      Object.defineProperty(ChannelListItemActionButtons, 'name', originalNameDescriptor);
    });

    it('tags quick-action notifications for the channel-list panel with an emitter that survives minification', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'mute').mockResolvedValue(fromPartial({}));
      const addSpy = vi.spyOn(client.notifications, 'add');

      act(() => {
        render(
          <Chat client={client}>
            <ChannelListItem channel={channel} />
          </Chat>,
        );
      });

      act(() => {
        fireEvent.click(screen.getByTestId('quick-action-mute'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            options: expect.objectContaining({ tags: ['target:channel-list'] }),
            origin: expect.objectContaining({ emitter: 'ChannelListItemActionButtons' }),
          }),
        );
      });
    });

    it.each([
      ['Archive', (channel: Channel) => vi.spyOn(channel, 'archive')],
      [
        'Block User',
        (_: Channel, client: Channel['_client']) => vi.spyOn(client, 'blockUser'),
      ],
      ['Pin', (channel: Channel) => vi.spyOn(channel, 'pin')],
      ['Leave Channel', (channel: Channel) => vi.spyOn(channel, 'removeMembers')],
    ])(
      'tags the %s notification for the channel-list panel with an emitter that survives minification',
      async (actionName, spyOnRequest) => {
        const { channel, client } = await setupTwoMemberGroupChannel();
        spyOnRequest(channel, client).mockResolvedValue(fromPartial({}));
        const addSpy = vi.spyOn(client.notifications, 'add');

        act(() => {
          render(
            <Chat client={client}>
              <ChannelListItem channel={channel} />
            </Chat>,
          );
        });

        openDropdownMenu();
        act(() => {
          fireEvent.click(screen.getByRole('menuitem', { name: actionName }));
        });

        await waitFor(() => {
          expect(addSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              options: expect.objectContaining({
                severity: 'success',
                tags: expect.arrayContaining(['target:channel-list']),
              }),
              origin: expect.objectContaining({
                emitter: 'ChannelListItemActionButtons',
              }),
            }),
          );
        });
      },
    );

    it('shows the notification in the channel-list panel, not the channel panel', async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'pin').mockResolvedValue(fromPartial({}));

      act(() => {
        render(
          <Chat client={client}>
            <div data-testid='channel-panel'>
              <NotificationList panel='channel' />
            </div>
            <div data-testid='channel-list-panel'>
              <ChannelListItem channel={channel} />
              <NotificationList panel='channel-list' />
            </div>
          </Chat>,
        );
      });

      openDropdownMenu();
      act(() => {
        fireEvent.click(screen.getByRole('menuitem', { name: 'Pin' }));
      });

      expect(
        await within(screen.getByTestId('channel-list-panel')).findByText(
          'Channel pinned',
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByTestId('channel-panel')).queryByText('Channel pinned'),
      ).not.toBeInTheDocument();
    });

    it("shows a search result row's notification in ChannelNavigation's channel-list panel", async () => {
      const { channel, client } = await setupTwoMemberGroupChannel();
      vi.spyOn(channel, 'mute').mockResolvedValue(fromPartial({}));
      const searchSource = new ChannelSearchSource(client);
      vi.spyOn(searchSource, 'search').mockResolvedValue(undefined);
      const searchController = new SearchController({ client, sources: [searchSource] });

      act(() => {
        render(
          <Chat client={client} searchController={searchController}>
            <div data-testid='channel-navigation'>
              <ChannelNavigation />
            </div>
            <div data-testid='channel-panel'>
              <NotificationList panel='channel' />
            </div>
          </Chat>,
        );
      });

      act(() => {
        searchSource.state.partialNext({
          isActive: true,
          isLoading: false,
          items: [channel],
        });
        searchController.state.partialNext({ isActive: true, searchQuery: 'repro' });
      });

      act(() => {
        fireEvent.click(screen.getByTestId('quick-action-mute'));
      });

      expect(
        await within(screen.getByTestId('channel-navigation')).findByText(
          'Channel muted',
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByTestId('channel-panel')).queryByText('Channel muted'),
      ).not.toBeInTheDocument();
    });
  });
});
