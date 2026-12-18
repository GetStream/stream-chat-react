import { fireEvent, screen } from '@testing-library/react';
import React from 'react';
import type { ChannelMemberResponse } from 'stream-chat';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
} from '../../../../../context';
import * as DEFAULT_ICONS from '../../../../../components/Icons/icons';
import { ChannelMembersBrowseView } from '../ChannelMembersBrowseView';
import {
  createChannel,
  mockUseStateStoreForChannel,
  renderWithChannel,
  updateChannelMembersState,
} from './testUtils';
import { mockT } from '../../../../../mock-builders/translator';
import { convertDateToTimestamp } from '../../../../../mock-builders';

const mocks = vi.hoisted(() => ({
  searchSourceActivate: vi.fn(),
  searchSourceCancelScheduledQuery: vi.fn(),
  searchSourceOptions: [] as unknown[],
  searchSourceResetState: vi.fn(),
  searchSourceSearch: vi.fn(),
  virtuosoRenderCount: 0,
}));

vi.mock('stream-chat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('stream-chat')>();

  class ChannelMemberSearchSource {
    state = {};

    constructor(_channel: unknown, options: unknown) {
      mocks.searchSourceOptions.push(options);
    }

    activate = mocks.searchSourceActivate;

    search = mocks.searchSourceSearch;

    resetState = mocks.searchSourceResetState;

    cancelScheduledQuery = mocks.searchSourceCancelScheduledQuery;
  }

  return {
    ...actual,
    ChannelMemberSearchSource,
  };
});

vi.mock('../../../../../context');
vi.mock('../../../../../store');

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

const members: ChannelMemberResponse[] = [
  {
    created_at: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
    updated_at: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
    user: { id: 'user-1', name: 'Alice' },
    user_id: 'user-1',
  },
  {
    channel_role: 'admin',
    created_at: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
    updated_at: convertDateToTimestamp('2026-01-01T00:00:00.000000000Z'),
    user: { id: 'user-2', name: 'Bob' },
    user_id: 'user-2',
  },
];

describe('ChannelMembersBrowseView', () => {
  beforeEach(async () => {
    // The context module is auto-mocked, so the icon hook would return undefined; hand back the
    // real icons so assertions still describe what users see.
    vi.mocked(useComponentContextIcons).mockReturnValue(DEFAULT_ICONS);
    vi.clearAllMocks();
    mocks.virtuosoRenderCount = 0;
    mocks.searchSourceOptions.length = 0;

    vi.mocked(useTranslationContext).mockReturnValue({
      t: mockT,
    } as ReturnType<typeof useTranslationContext>);
    vi.mocked(useChatContext).mockReturnValue({
      mutes: [],
    } as ReturnType<typeof useChatContext>);

    vi.mocked(useComponentContext).mockReturnValue(
      {} as ReturnType<typeof useComponentContext>,
    );

    await mockUseStateStoreForChannel({
      isLoading: false,
      members,
    });
  });

  it('renders browse-only rows', () => {
    renderWithChannel(<ChannelMembersBrowseView />);

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Admin')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Alice' })).not.toBeInTheDocument();
    expect(
      document.querySelector('.str-chat__channel-detail__channel-members-view__checkbox'),
    ).not.toBeInTheDocument();
  });

  it("does not use the member's id as the avatar's DOM id", () => {
    renderWithChannel(<ChannelMembersBrowseView />);

    expect(screen.getAllByTestId('avatar')).toHaveLength(2);
    expect(document.querySelector('[id="user-1"]')).toBeNull();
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

    renderWithChannel(<ChannelMembersBrowseView />);

    expect(screen.getAllByTestId('avatar-fallback')).toHaveLength(2);
    screen.getAllByTestId('avatar-fallback').forEach((fallback) => {
      expect(fallback).toHaveTextContent('QZ');
    });
  });

  it('keeps current results while a new member search query is loading', () => {
    renderWithChannel(<ChannelMembersBrowseView />);

    expect(mocks.searchSourceOptions[0]).toMatchObject({
      allowEmptySearchString: true,
      pageSize: 100,
      resetOnNewSearchQuery: false,
    });
  });

  it('searches members with the trimmed query', () => {
    renderWithChannel(<ChannelMembersBrowseView />);

    const searchInput = screen.getByRole('searchbox', { name: 'Search' });
    fireEvent.change(searchInput, { target: { value: '  ali  ' } });

    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('ali');
  });

  it('does not re-render member results while typing before source state changes', () => {
    renderWithChannel(<ChannelMembersBrowseView />);

    const renderCount = mocks.virtuosoRenderCount;
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: 'ali' },
    });

    expect(mocks.virtuosoRenderCount).toBe(renderCount);
  });

  it('activates the members list once the channel gains its first member', () => {
    const channel = createChannel({ memberCount: 0, members: {} });

    renderWithChannel(<ChannelMembersBrowseView />, channel);

    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(mocks.searchSourceSearch).not.toHaveBeenCalled();

    // A member joins; the count is reactive, so the list activates without a remount.
    updateChannelMembersState(channel, {
      memberCount: 1,
      members: { 'user-1': { user: { id: 'user-1', name: 'Alice' }, user_id: 'user-1' } },
    });

    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    expect(mocks.searchSourceActivate).toHaveBeenCalled();
    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('');
  });

  it('falls back to channel state members when the search source has no items', async () => {
    await mockUseStateStoreForChannel({
      isLoading: false,
      members: null,
    });

    renderWithChannel(<ChannelMembersBrowseView />);

    expect(screen.getByText('Alice')).toBeInTheDocument();
  });
});
