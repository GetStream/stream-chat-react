import { fireEvent, screen, waitFor } from '@testing-library/react';
import React from 'react';
import type { UserResponse } from 'stream-chat';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../../../../context';
import * as DEFAULT_ICONS from '../../../../../components/Icons/icons';
import { ChannelMembersAddView } from '../ChannelMembersAddView';
import {
  createChannel,
  createUserSearchSource,
  getSelectableMemberButton,
  mockUseStateStoreForChannel,
  querySelectableMemberButton,
  renderWithChannel,
  updateChannelMembersState,
} from './testUtils';
import { mockT } from '../../../../../mock-builders/translator';

const mocks = vi.hoisted(() => ({
  virtuosoRenderCount: 0,
}));

vi.mock('../../../../../context');
vi.mock('../../../../../store');

vi.mock('../../../../../components/Notifications', () => ({
  useNotificationApi: () => ({
    addNotification: vi.fn(),
  }),
}));

// Renders react-virtuoso synchronously: jsdom has no layout, so the real component would window
// down to zero items. The stub renders every item plus the empty/footer slots.
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    components = {},
    data = [],
    itemContent,
  }: {
    components?: {
      EmptyPlaceholder?: React.ComponentType;
      Footer?: React.ComponentType;
    };
    data?: unknown[];
    itemContent: (index: number, item: unknown) => React.ReactNode;
  }) => {
    mocks.virtuosoRenderCount += 1;
    const { EmptyPlaceholder, Footer } = components;
    return (
      <div data-testid='virtuoso'>
        {data.length === 0
          ? EmptyPlaceholder && <EmptyPlaceholder />
          : data.map((item, index) => (
              <React.Fragment key={index}>{itemContent(index, item)}</React.Fragment>
            ))}
        {Footer && <Footer />}
      </div>
    );
  },
}));

vi.mock('../../../../../components/Dialog', () => ({
  Prompt: {
    Body: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Footer: ({ children }: { children: React.ReactNode }) => <footer>{children}</footer>,
    FooterControls: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    FooterControlsButtonPrimary: (
      props: React.ButtonHTMLAttributes<HTMLButtonElement>,
    ) => <button {...props} />,
  },
}));

const searchUsers: UserResponse[] = [
  { id: 'user-2', name: 'Bob' },
  { id: 'user-3', name: 'Carol' },
];

describe('ChannelMembersAddView', () => {
  const setMode = vi.fn();

  beforeEach(async () => {
    // The context module is auto-mocked, so the icon hook would return undefined; hand back the
    // real icons so assertions still describe what users see.
    vi.mocked(useComponentContextIcons).mockReturnValue(DEFAULT_ICONS);
    vi.clearAllMocks();
    mocks.virtuosoRenderCount = 0;

    vi.mocked(useTranslationContext).mockReturnValue({
      t: mockT,
    } as ReturnType<typeof useTranslationContext>);

    vi.mocked(useChatContext).mockReturnValue({
      client: { user: { id: 'user-1' } },
      mutes: [],
    } as ReturnType<typeof useChatContext>);

    vi.mocked(useComponentContext).mockReturnValue(
      {} as ReturnType<typeof useComponentContext>,
    );

    await mockUseStateStoreForChannel({
      isLoading: false,
      users: searchUsers,
    });
  });

  it('lists existing channel members as non-selectable and flags them', () => {
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
      createChannel({
        members: {
          'user-2': { user: { id: 'user-2', name: 'Bob' }, user_id: 'user-2' },
        },
      }),
    );

    expect(getSelectableMemberButton('Carol')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Already a member')).toBeInTheDocument();
    expect(querySelectableMemberButton('Bob')).toBeNull();
  });

  it("does not use the user's id as the avatar's DOM id", () => {
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
    );

    expect(screen.getAllByTestId('avatar')).toHaveLength(2);
    expect(document.querySelector('[id="user-2"]')).toBeNull();
    screen.getAllByTestId('avatar').forEach((avatar) => {
      expect(avatar).not.toHaveAttribute('id');
    });
  });

  it('passes the extra fields of a custom extractDisplayInfo to the avatar', () => {
    vi.mocked(useComponentContext).mockReturnValue({
      extractDisplayInfo: ({ user }) => ({
        id: user?.id,
        initials: 'QZ',
        userName: user?.name,
      }),
    } as ReturnType<typeof useComponentContext>);
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
    );

    expect(screen.getAllByTestId('avatar-fallback')).toHaveLength(2);
    screen.getAllByTestId('avatar-fallback').forEach((fallback) => {
      expect(fallback).toHaveTextContent('QZ');
    });
  });

  it('shows selectable rows and add footer when update-channel-members is granted', async () => {
    const channel = createChannel({ ownCapabilities: ['update-channel-members'] });
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
      channel,
    );

    expect(screen.queryByText('Already a member')).not.toBeInTheDocument();

    fireEvent.click(getSelectableMemberButton('Bob'));
    fireEvent.click(getSelectableMemberButton('Carol'));

    expect(screen.getByRole('button', { name: 'Add 2 members' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add 2 members' }));

    await waitFor(() => {
      expect(channel.addMembers).toHaveBeenCalledWith({ members: ['user-2', 'user-3'] });
      expect(setMode).toHaveBeenCalledWith('browse');
    });
  });

  it('reactively flags a user as a member after a member.added event', () => {
    const { searchSource } = createUserSearchSource();
    const channel = createChannel({
      members: {
        'user-1': { user: { id: 'user-1', name: 'Alice' }, user_id: 'user-1' },
      },
    });

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
      channel,
    );

    expect(getSelectableMemberButton('Bob')).toBeInTheDocument();
    expect(screen.queryByText('Already a member')).not.toBeInTheDocument();

    // Bob joins the channel; the view updates without a remount.
    updateChannelMembersState(channel, {
      members: {
        ...channel.state.members,
        'user-2': { user: { id: 'user-2', name: 'Bob' }, user_id: 'user-2' },
      },
    });

    expect(screen.getByText('Already a member')).toBeInTheDocument();
    expect(querySelectableMemberButton('Bob')).toBeNull();
  });

  it('clears the selection (and add footer) after a successful add', async () => {
    const channel = createChannel({ ownCapabilities: ['update-channel-members'] });
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
      channel,
    );

    fireEvent.click(getSelectableMemberButton('Bob'));
    expect(screen.getByRole('button', { name: /Add \d+ members?/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add \d+ members?/ }));

    await waitFor(() =>
      expect(channel.addMembers).toHaveBeenCalledWith({ members: ['user-2'] }),
    );

    expect(
      screen.queryByRole('button', { name: /Add \d+ members?/ }),
    ).not.toBeInTheDocument();
  });

  it('does not show selection UI or add footer without update-channel-members', () => {
    const channel = createChannel({ ownCapabilities: [] });
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
      channel,
    );

    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bob' })).not.toBeInTheDocument();
    expect(
      document.querySelector('.str-chat__channel-detail__channel-members-view__checkbox'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Add \d+ members?/ }),
    ).not.toBeInTheDocument();
  });

  it('triggers search on input change', () => {
    const { search, searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
    );

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'car' } });

    expect(search).toHaveBeenCalledWith('car');
  });

  it('does not re-render user results while typing before source state changes', () => {
    const { searchSource } = createUserSearchSource();

    renderWithChannel(
      <ChannelMembersAddView
        modeController={{ mode: 'add', setMode }}
        searchSource={searchSource}
      />,
    );

    const renderCount = mocks.virtuosoRenderCount;
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'car' } });

    expect(mocks.virtuosoRenderCount).toBe(renderCount);
  });
});
