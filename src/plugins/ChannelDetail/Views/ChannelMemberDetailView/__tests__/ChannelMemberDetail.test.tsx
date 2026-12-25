import { fireEvent, render, screen } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type React from 'react';
import type { Channel, ChannelMemberResponse } from 'stream-chat';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../../../../context';
// The real provider: the context barrel is auto-mocked in this file.
import { ModalContextProvider } from '../../../../../context/ModalContext';
import * as DEFAULT_ICONS from '../../../../../components/Icons/icons';
import { ChannelDetailProvider } from '../../../ChannelDetailContext';
import { ChannelMemberDetail } from '../ChannelMemberDetail';
import { mockT } from '../../../../../mock-builders/translator';
import {
  convertDateToTimestamp,
  generateChannelState,
} from '../../../../../mock-builders';

vi.mock('../../../../../context');

vi.mock('../../../../../components/Dialog', () => ({
  Prompt: {
    Body: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Header: ({ close, title }: { close?: () => void; title: string }) => (
      <>
        <h2>{title}</h2>
        {close && (
          <button onClick={close} type='button'>
            Close
          </button>
        )}
      </>
    ),
  },
}));

const createChannel = ({
  members,
  ownCapabilities = ['update-channel-members', 'ban-channel-members'],
  watchers = {},
}: {
  members?: Channel['state']['members'];
  ownCapabilities?: string[];
  watchers?: Channel['state']['watchers'];
} = {}) =>
  fromPartial<Channel>({
    data: {
      own_capabilities: ownCapabilities,
    },
    state: generateChannelState({
      members: members ?? {
        me: {
          user: { id: 'user-me', name: 'Me' },
          user_id: 'user-me',
        },
        'user-2': {
          user: {
            id: 'user-2',
            last_active: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
            name: 'Bob',
          },
          user_id: 'user-2',
        },
      },
      watchers,
    }),
  });

const renderWithChannel = (ui: React.ReactElement, channel: Channel = createChannel()) =>
  render(<ChannelDetailProvider channel={channel}>{ui}</ChannelDetailProvider>);

const createAction = (type: string, label: string) => ({
  Component: () => <span>{label}</span>,
  type,
});

const otherMember = fromPartial<ChannelMemberResponse>({
  user: {
    id: 'user-2',
    last_active: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
    name: 'Bob',
  },
  user_id: 'user-2',
});

describe('ChannelMemberDetail', () => {
  beforeEach(() => {
    // The context module is auto-mocked, so the icon hook would return undefined; hand back the
    // real icons so assertions still describe what users see.
    vi.mocked(useComponentContextIcons).mockReturnValue(DEFAULT_ICONS);
    vi.clearAllMocks();

    vi.mocked(useTranslationContext).mockReturnValue({
      t: mockT,
    } as ReturnType<typeof useTranslationContext>);

    vi.mocked(useChatContext).mockReturnValue({
      client: { user: { id: 'user-me' }, userId: 'user-me' },
      mutes: [],
    } as ReturnType<typeof useChatContext>);

    vi.mocked(useComponentContext).mockReturnValue(
      {} as ReturnType<typeof useComponentContext>,
    );
  });

  it("renders the provided member's details", () => {
    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={[]}
        layout='inline'
        member={otherMember}
      />,
    );

    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Member detail')).toBeInTheDocument();
  });

  it('shows a member who watches the channel as online, like the channel header', () => {
    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={[]}
        layout='inline'
        member={otherMember}
      />,
      createChannel({
        watchers: fromPartial<Channel['state']['watchers']>({
          'user-2': { id: 'user-2' },
        }),
      }),
    );

    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('filters actions by capabilities for another member', () => {
    const actionSet = [
      createAction('sendMessage', 'Send'),
      createAction('muteUser', 'Mute'),
      createAction('blockUser', 'Block'),
      createAction('removeUser', 'Remove'),
    ];

    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={actionSet}
        layout='inline'
        member={otherMember}
      />,
      createChannel({ ownCapabilities: ['ban-channel-members'] }),
    );

    expect(screen.getByText('Send')).toBeInTheDocument();
    expect(screen.getByText('Mute')).toBeInTheDocument();
    expect(screen.getByText('Block')).toBeInTheDocument();
    expect(screen.queryByText('Remove')).not.toBeInTheDocument();
  });

  it('shows personal actions (block, mute) without channel moderation capabilities', () => {
    const actionSet = [
      createAction('sendMessage', 'Send'),
      createAction('muteUser', 'Mute'),
      createAction('blockUser', 'Block'),
      createAction('removeUser', 'Remove'),
    ];

    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={actionSet}
        layout='inline'
        member={otherMember}
      />,
      createChannel({ ownCapabilities: [] }),
    );

    // Blocking and muting are per-user actions, not gated on channel capabilities.
    expect(screen.getByText('Block')).toBeInTheDocument();
    expect(screen.getByText('Mute')).toBeInTheDocument();
    expect(screen.getByText('Send')).toBeInTheDocument();
    // Removing a member still requires the update-channel-members capability.
    expect(screen.queryByText('Remove')).not.toBeInTheDocument();
  });

  it('renders no actions container when viewing current user details', () => {
    const ownMember = fromPartial<ChannelMemberResponse>({
      user: { id: 'user-me', name: 'Me' },
      user_id: 'user-me',
    });
    const actionSet = [
      createAction('sendMessage', 'Send'),
      createAction('muteUser', 'Mute'),
      createAction('blockUser', 'Block'),
      createAction('removeUser', 'Remove'),
    ];

    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={actionSet}
        layout='inline'
        member={ownMember}
      />,
    );

    expect(screen.queryByText('Send')).not.toBeInTheDocument();
    expect(screen.queryByText('Mute')).not.toBeInTheDocument();
    expect(screen.queryByText('Block')).not.toBeInTheDocument();
    expect(screen.queryByText('Remove')).not.toBeInTheDocument();
    expect(
      document.querySelector(
        '.str-chat__channel-detail__channel-member-detail-view__actions',
      ),
    ).not.toBeInTheDocument();
  });

  it('closes through a modal context provided inside ChannelDetailProvider', () => {
    const close = vi.fn();
    render(
      <ChannelDetailProvider channel={createChannel()}>
        <ModalContextProvider value={{ close }}>
          <ChannelMemberDetail
            channelMemberActionSet={[]}
            layout='inline'
            member={otherMember}
          />
        </ModalContextProvider>
      </ChannelDetailProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("closes through ChannelDetailProvider's onClose", () => {
    const onClose = vi.fn();
    render(
      <ChannelDetailProvider channel={createChannel()} onClose={onClose}>
        <ChannelMemberDetail
          channelMemberActionSet={[]}
          layout='inline'
          member={otherMember}
        />
      </ChannelDetailProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders no close button with neither onClose nor a modal', () => {
    renderWithChannel(
      <ChannelMemberDetail
        channelMemberActionSet={[]}
        layout='inline'
        member={otherMember}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });
});
