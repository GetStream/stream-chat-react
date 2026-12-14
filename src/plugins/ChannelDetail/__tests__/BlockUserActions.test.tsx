import type React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel, StreamChat } from 'stream-chat';

import { Chat } from '../../../components/Chat';
import { Streami18n } from '../../../i18n';
import { ChannelDetailProvider } from '../ChannelDetailContext';
import { DefaultChannelManagementActions } from '../Views/ChannelManagementView/ChannelManagementActions.defaults';
import {
  ChannelMemberActionProvider,
  DefaultChannelMemberActions,
  defaultChannelMemberActionSet,
  useBaseChannelMemberActionSetFilter,
} from '../Views/ChannelMemberDetailView/ChannelMemberActions.defaults';
import {
  generateMember,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';

const alice = generateUser({ id: 'alice-id', name: 'Alice' });
const bob = generateUser({ id: 'bob-id', name: 'Bob' });
const carol = generateUser({ id: 'carol-id', name: 'Carol' });

const i18nInstance = new Streami18n({
  translationsForLanguage: {
    'channelDetail.channelManagementActions.errorBlockingUser.text':
      'Translated block error',
    'channelDetail.channelManagementActions.errorUnblockingUser.text':
      'Translated unblock error',
  },
});

const setupChannel = async (users: Array<ReturnType<typeof generateUser>>) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: { id: `block-user-${users.length}`, member_count: users.length },
        members: users.map((user) => generateMember({ user })),
        messages: [],
      },
    ],
    customUser: alice,
  });

  return { channel, client };
};

const setupGroupChannel = () => setupChannel([alice, bob, carol]);

const setupDirectMessageChannel = () => setupChannel([alice, bob]);

const renderInChannelDetail = (
  client: StreamChat,
  channel: Channel,
  children: React.ReactNode,
) =>
  render(
    <Chat client={client} i18nInstance={i18nInstance}>
      <ChannelDetailProvider channel={channel}>{children}</ChannelDetailProvider>
    </Chat>,
  );

const renderWithMember = (
  client: StreamChat,
  channel: Channel,
  targetUserId: string,
  children: React.ReactNode,
) => {
  const member = channel.state.members[targetUserId];

  return renderInChannelDetail(
    client,
    channel,
    <ChannelMemberActionProvider
      value={{ member, memberDisplayName: member.user?.name ?? '', targetUserId }}
    >
      {children}
    </ChannelMemberActionProvider>,
  );
};

const confirmAlert = async (testId: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(`${testId}-confirm-button`));
    await Promise.resolve();
  });
};

const confirmBlockAlert = () => confirmAlert('channel-detail-block-member-alert');

const confirmChannelBlockAlert = () => confirmAlert('channel-detail-block-user-alert');

const ActionTypesProbe = () => {
  const actions = useBaseChannelMemberActionSetFilter(defaultChannelMemberActionSet);

  return (
    <>
      {actions.map(({ type }) => (
        <span data-testid='channel-member-action-type' key={type}>
          {type}
        </span>
      ))}
    </>
  );
};

const getRenderedActionTypes = () =>
  screen
    .queryAllByTestId('channel-member-action-type')
    .map((actionType) => actionType.textContent);

describe('DefaultChannelMemberActions.BlockUser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks the member from the confirm button, notifies and closes the alert', async () => {
    const { channel, client } = await setupGroupChannel();
    const blockUserSpy = vi.spyOn(client, 'blockUser').mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderWithMember(client, channel, bob.id, <DefaultChannelMemberActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Block user' }));

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(blockUserSpy).not.toHaveBeenCalled();

    await confirmBlockAlert();

    expect(blockUserSpy).toHaveBeenCalledTimes(1);
    expect(blockUserSpy).toHaveBeenCalledWith(bob.id);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User blocked',
        options: expect.objectContaining({
          severity: 'success',
          type: 'api:user:block:success',
        }),
        origin: expect.objectContaining({ emitter: 'ChannelMemberDetail' }),
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  it('unblocks a blocked member from the confirm button', async () => {
    const { channel, client } = await setupGroupChannel();
    client.blockedUsers.partialNext({ userIds: [bob.id] });
    const unblockUserSpy = vi
      .spyOn(client, 'unblockUser')
      .mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderWithMember(client, channel, bob.id, <DefaultChannelMemberActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Unblock user' }));
    await confirmBlockAlert();

    expect(unblockUserSpy).toHaveBeenCalledWith(bob.id);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User unblocked',
        options: expect.objectContaining({ type: 'api:user:unblock:success' }),
      }),
    );
  });

  it('reports a failed block with the channel detail error translation', async () => {
    const { channel, client } = await setupGroupChannel();
    const error = new Error('block failed');
    vi.spyOn(client, 'blockUser').mockRejectedValueOnce(error);
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderWithMember(client, channel, bob.id, <DefaultChannelMemberActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Block user' }));
    await confirmBlockAlert();

    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Translated block error',
        options: expect.objectContaining({
          originalError: error,
          severity: 'error',
          type: 'api:user:block:failed',
        }),
      }),
    );
  });

  it('offers Block for another member without the ban-channel-members capability', async () => {
    const { channel, client } = await setupGroupChannel();
    channel.data = { ...channel.data, own_capabilities: [] };

    renderWithMember(client, channel, bob.id, <ActionTypesProbe />);

    expect(getRenderedActionTypes()).toContain('blockUser');
  });

  it('does not offer Block on your own profile', async () => {
    const { channel, client } = await setupGroupChannel();

    renderWithMember(client, channel, alice.id, <ActionTypesProbe />);

    expect(getRenderedActionTypes()).not.toContain('blockUser');
  });
});

describe('DefaultChannelManagementActions.BlockUser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks the other DM member from the confirm button, notifies and closes the alert', async () => {
    const { channel, client } = await setupDirectMessageChannel();
    const blockUserSpy = vi.spyOn(client, 'blockUser').mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderInChannelDetail(client, channel, <DefaultChannelManagementActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Block user' }));

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(blockUserSpy).not.toHaveBeenCalled();

    await confirmChannelBlockAlert();

    expect(blockUserSpy).toHaveBeenCalledTimes(1);
    expect(blockUserSpy).toHaveBeenCalledWith(bob.id);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User blocked',
        options: expect.objectContaining({
          severity: 'success',
          type: 'api:user:block:success',
        }),
        origin: expect.objectContaining({ emitter: 'ChannelManagementView' }),
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  it('unblocks a blocked DM member from the confirm button', async () => {
    const { channel, client } = await setupDirectMessageChannel();
    client.blockedUsers.partialNext({ userIds: [bob.id] });
    const unblockUserSpy = vi
      .spyOn(client, 'unblockUser')
      .mockResolvedValue(fromPartial({}));
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderInChannelDetail(client, channel, <DefaultChannelManagementActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await confirmChannelBlockAlert();

    expect(unblockUserSpy).toHaveBeenCalledWith(bob.id);
    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'User unblocked',
        options: expect.objectContaining({ type: 'api:user:unblock:success' }),
      }),
    );
  });

  it('reports a failed unblock with the channel detail error translation', async () => {
    const { channel, client } = await setupDirectMessageChannel();
    client.blockedUsers.partialNext({ userIds: [bob.id] });
    vi.spyOn(client, 'unblockUser').mockRejectedValueOnce(new Error('unblock failed'));
    const addSpy = vi.spyOn(client.notifications, 'add');

    renderInChannelDetail(client, channel, <DefaultChannelManagementActions.BlockUser />);

    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await confirmChannelBlockAlert();

    expect(addSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Translated unblock error',
        options: expect.objectContaining({
          severity: 'error',
          type: 'api:user:unblock:failed',
        }),
      }),
    );
  });
});
