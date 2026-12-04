import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Channel, MuteChannelResponse, StreamResponse } from 'stream-chat';
import { fromPartial } from '@total-typescript/shoehorn';

import { Chat } from '../../Chat';
import { ChannelListItem } from '../ChannelListItem';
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
            options: expect.objectContaining({ severity: 'error' }),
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
            options: expect.objectContaining({ severity: 'error' }),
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

      const unblockButton = screen.getByTestId('dropdown-action-block-user');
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

      const blockButton = screen.getByTestId('dropdown-action-block-user');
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

      const blockButton = screen.getByTestId('dropdown-action-block-user');
      act(() => {
        fireEvent.click(blockButton);
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Error blocking user',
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
        fireEvent.click(screen.getByTestId('dropdown-action-block-user'));
      });

      await waitFor(() => {
        expect(addSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Error unblocking user',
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
            options: expect.objectContaining({ severity: 'error' }),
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
            options: expect.objectContaining({ severity: 'error' }),
          }),
        );
      });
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

      expect(screen.queryByTestId('dropdown-action-block-user')).not.toBeInTheDocument();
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

      expect(screen.queryByTestId('dropdown-action-block-user')).not.toBeInTheDocument();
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

      expect(screen.getByTestId('dropdown-action-block-user')).toBeInTheDocument();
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
});
