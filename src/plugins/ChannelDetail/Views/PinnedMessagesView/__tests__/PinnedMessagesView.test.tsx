import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { StateStore } from '@stream-io/state-store';
import { msToNs } from 'stream-chat';
import type {
  Channel,
  LocalMessage,
  MessageSearchSource,
  PaginatorState,
} from 'stream-chat';
import { fromPartial } from '@total-typescript/shoehorn';

import {
  useChatContext,
  useComponentContext,
  useComponentContextIcons,
  useTranslationContext,
  useWorkspaceNavigation,
} from '../../../../../context';
import * as DEFAULT_ICONS from '../../../../../components/Icons/icons';
import { mockT } from '../../../../../mock-builders/translator';
import { useStateStore } from '../../../../../store';
import { ChannelDetailProvider } from '../../../ChannelDetailContext';
// The real provider: the context barrel is auto-mocked in this file.
import { ModalContextProvider } from '../../../../../context/ModalContext';
import { PinnedMessagesView } from '../PinnedMessagesView';

const mocks = vi.hoisted(() => ({
  searchSourceActivate: vi.fn(),
  searchSourceCancelScheduledQuery: vi.fn(),
  searchSourceFilterBuilderOptions: [] as Array<{
    messageSearch?: {
      initialFilterConfig?: {
        text?: {
          generate: (context: { searchQuery?: string }) => unknown;
        };
      };
    };
  }>,
  searchSourceInstances: [] as Array<{
    messageSearchChannelFilters?: unknown;
    messageSearchFilters?: unknown;
  }>,
  searchSourceOptions: [] as unknown[],
  searchSourceResetState: vi.fn(),
  searchSourceSearch: vi.fn(),
  virtuosoRenderCount: 0,
}));

vi.mock('stream-chat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('stream-chat')>();

  class MessageSearchSource {
    messageSearchChannelFilters?: unknown;
    messageSearchFilters?: unknown;
    state = {};

    constructor(_client: unknown, options: unknown, filterBuilderOptions: unknown) {
      mocks.searchSourceOptions.push(options);
      mocks.searchSourceFilterBuilderOptions.push(
        filterBuilderOptions as (typeof mocks.searchSourceFilterBuilderOptions)[number],
      );
      mocks.searchSourceInstances.push(this);
    }

    activate = mocks.searchSourceActivate;

    search = mocks.searchSourceSearch;

    resetState = mocks.searchSourceResetState;

    cancelScheduledQuery = mocks.searchSourceCancelScheduledQuery;
  }

  return {
    ...actual,
    MessageSearchSource,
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
    Header: ({
      description,
      title,
    }: {
      description?: React.ReactNode;
      title?: React.ReactNode;
    }) => (
      <header>
        <h2>{title}</h2>
        {description}
      </header>
    ),
  },
}));

const pinnedMessages: LocalMessage[] = [
  fromPartial<LocalMessage>({
    cid: 'messaging:test-channel',
    created_at: msToNs(Date.parse('2026-01-01T15:53:00.000Z')),
    id: 'message-1',
    pinned: true,
    text: 'Release timeline: Code freeze March 18',
    type: 'regular',
    updated_at: msToNs(Date.parse('2026-01-01T15:53:00.000Z')),
    user: { id: 'user-1', name: 'Alice' },
  }),
  fromPartial<LocalMessage>({
    attachments: [{ title: 'Roadmap.pdf', type: 'file' }],
    cid: 'messaging:test-channel',
    created_at: msToNs(Date.parse('2026-01-02T15:53:00.000Z')),
    id: 'message-2',
    pinned: true,
    type: 'regular',
    updated_at: msToNs(Date.parse('2026-01-02T15:53:00.000Z')),
    user: { id: 'user-2', name: 'Bob' },
  }),
];

type ChannelEventHandler = (event?: unknown) => void;

const channelEventHandlers = new WeakMap<
  Channel,
  Record<string, ChannelEventHandler[]>
>();

const createChannel = (
  overrides: {
    pinnedMessages?: LocalMessage[];
  } = {},
) => {
  const handlers: Record<string, ChannelEventHandler[]> = {};

  const pinnedMessagesPaginatorState = new StateStore<PaginatorState<LocalMessage>>({
    hasMoreHead: true,
    hasMoreTail: true,
    isLoading: false,
    items: overrides.pinnedMessages ?? pinnedMessages,
  });

  const channel = fromPartial<Channel>({
    cid: 'messaging:test-channel',
    messagePaginator: {
      jumpToMessage: vi.fn(),
    },
    on: vi.fn((event: string, handler: ChannelEventHandler) => {
      (handlers[event] = handlers[event] ?? []).push(handler);
      return { unsubscribe: vi.fn() };
    }),
    pinnedMessagesPaginator: {
      state: pinnedMessagesPaginatorState,
    },
  });

  channelEventHandlers.set(channel, handlers);

  return channel;
};

const renderWithChannel = (ui: React.ReactElement, channel: Channel = createChannel()) =>
  render(<ChannelDetailProvider channel={channel}>{ui}</ChannelDetailProvider>);

// Sets the search source's reactive state, consumed by the hook (messages) and
// the loading indicator (hasNextPage/isLoading). `messages: undefined` models
// "first page not loaded yet".
const mockSearchSourceState = (
  state: { hasNextPage?: boolean; isLoading?: boolean; messages?: unknown } = {},
) =>
  // Two consumers call useStateStore in this tree: usePinnedMessagesSearch (search source state)
  // and usePinnedMessagesCount (channel.pinnedMessagesPaginator.state, which exposes `items`). Run
  // the real selector against the paginator store; return the mocked search-source state otherwise.
  vi.mocked(useStateStore).mockImplementation((store, selector) => {
    const latest = store?.getLatestValue?.();
    if (latest && 'items' in latest) return selector(latest);
    return {
      hasNextPage: false,
      isLoading: false,
      messages: undefined,
      ...state,
    };
  });

describe('PinnedMessagesView', () => {
  beforeEach(() => {
    // The context module is auto-mocked, so the icon hook would return undefined; hand back the
    // real icons so assertions still describe what users see.
    vi.mocked(useComponentContextIcons).mockReturnValue(DEFAULT_ICONS);
    vi.clearAllMocks();
    mocks.virtuosoRenderCount = 0;
    mocks.searchSourceFilterBuilderOptions.length = 0;
    mocks.searchSourceInstances.length = 0;
    mocks.searchSourceOptions.length = 0;

    vi.mocked(useTranslationContext).mockReturnValue({
      t: (key: string, second?: unknown, third?: unknown) => {
        const options = (typeof second === 'object' ? second : third) as
          | { timestamp?: Date }
          | undefined;
        if (key === 'timestamp.ChannelDetailPinnedMessageTimestamp') {
          return options?.timestamp?.toISOString() ?? key;
        }
        return mockT(key, second as never, third as never);
      },
      tDateTimeParser: (input?: string | Date) => new Date(input ?? Date.now()),
    } as ReturnType<typeof useTranslationContext>);

    vi.mocked(useChatContext).mockReturnValue({
      client: { userID: 'user-1' },
    } as ReturnType<typeof useChatContext>);

    vi.mocked(useComponentContext).mockReturnValue(
      {} as ReturnType<typeof useComponentContext>,
    );

    vi.mocked(useWorkspaceNavigation).mockReturnValue(
      fromPartial({ openChannel: vi.fn() }),
    );

    mockSearchSourceState();
  });

  it('opens the channel through workspace navigation and jumps to the selected message', () => {
    // Workspace navigation, not ChatView's slot API, so a custom WorkspaceNavigationProvider
    // outside ChatView receives the selection too.
    const openChannel = vi.fn();
    const close = vi.fn();
    vi.mocked(useWorkspaceNavigation).mockReturnValue(fromPartial({ openChannel }));
    mockSearchSourceState({ messages: pinnedMessages });
    const channel = createChannel();

    render(
      <ModalContextProvider value={{ close }}>
        <ChannelDetailProvider channel={channel}>
          <PinnedMessagesView layout='tabs' />
        </ChannelDetailProvider>
      </ModalContextProvider>,
    );
    fireEvent.click(screen.getByText('Release timeline: Code freeze March 18'));

    expect(openChannel).toHaveBeenCalledWith(channel);
    expect(channel.messagePaginator.jumpToMessage).toHaveBeenCalledWith('message-1');
    expect(close).toHaveBeenCalled();
  });

  it('configures MessageSearchSource for pinned messages in the current channel', () => {
    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getByRole('heading', { name: 'Pinned messages' })).toBeInTheDocument();
    expect(mocks.searchSourceOptions[0]).toMatchObject({
      debounceMs: 300,
      pageSize: 30,
      resetOnNewSearchQuery: false,
    });
    expect(mocks.searchSourceInstances[0]).toMatchObject({
      messageSearchChannelFilters: { cid: 'messaging:test-channel' },
      messageSearchFilters: { pinned: true },
    });
    expect(
      mocks.searchSourceFilterBuilderOptions[0].messageSearch?.initialFilterConfig?.text?.generate(
        { searchQuery: 'alice' },
      ),
    ).toEqual({
      text: { $autocomplete: 'alice' },
    });
  });

  it('loads the first page on mount when the channel has pinned messages', () => {
    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('');
  });

  it('renders the messages provided by the search source', () => {
    mockSearchSourceState({ messages: pinnedMessages });

    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(
      screen.getByText('Release timeline: Code freeze March 18'),
    ).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText('Roadmap.pdf')).toBeInTheDocument();
  });

  it("does not use the author's id as the avatar's DOM id", () => {
    mockSearchSourceState({ messages: pinnedMessages });

    const { container } = renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getAllByTestId('avatar')).toHaveLength(2);
    expect(container.querySelector('[id="user-1"]')).toBeNull();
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
    mockSearchSourceState({ messages: pinnedMessages });

    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getAllByTestId('avatar-fallback')).toHaveLength(2);
    screen.getAllByTestId('avatar-fallback').forEach((fallback) => {
      expect(fallback).toHaveTextContent('QZ');
    });
  });

  it('renders each message at its real instant, not the epoch', () => {
    // Fixtures must model the wire: a `Date` through `fromPartial` type-checks but renders as 1970.
    mockSearchSourceState({ messages: pinnedMessages });

    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    const stamps = screen
      .getAllByRole('time')
      .map((el) => el.getAttribute('dateTime') ?? el.getAttribute('datetime'));

    expect(stamps).toContain('2026-01-01T15:53:00.000Z');
    expect(stamps).toContain('2026-01-02T15:53:00.000Z');
    expect(stamps.some((s) => s?.startsWith('1970'))).toBe(false);
  });

  it('searches pinned messages with the trimmed query', () => {
    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: '  release  ' },
    });

    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('release');
  });

  it('reloads the full pinned list when the query is cleared', () => {
    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: 'release' },
    });
    mocks.searchSourceSearch.mockClear();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: '   ' },
    });

    expect(mocks.searchSourceCancelScheduledQuery).toHaveBeenCalled();
    expect(mocks.searchSourceResetState).toHaveBeenCalled();
    expect(mocks.searchSourceActivate).toHaveBeenCalled();
    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('');
  });

  it('does not re-render results while typing before source state changes', () => {
    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    const renderCount = mocks.virtuosoRenderCount;
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), {
      target: { value: 'release' },
    });

    expect(mocks.virtuosoRenderCount).toBe(renderCount);
  });

  it('renders the empty state when there are no pinned messages', () => {
    renderWithChannel(
      <PinnedMessagesView layout='tabs' />,
      createChannel({ pinnedMessages: [] }),
    );

    expect(screen.getByText('No pinned messages')).toBeInTheDocument();
    expect(screen.getByText('Pin a message to see it here')).toBeInTheDocument();
  });

  it('does not render the search input or issue a query when there are no pinned messages', () => {
    renderWithChannel(
      <PinnedMessagesView layout='tabs' />,
      createChannel({ pinnedMessages: [] }),
    );

    expect(screen.queryByRole('searchbox', { name: 'Search' })).not.toBeInTheDocument();
    expect(mocks.searchSourceSearch).not.toHaveBeenCalled();
  });

  it('shows "No messages found" when a search returns no results', () => {
    mockSearchSourceState({ messages: [] });

    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getByText('No messages found')).toBeInTheDocument();
    expect(screen.queryByText('No pinned messages')).not.toBeInTheDocument();
  });

  it('does not show the no-pins empty state while the first page is loading', () => {
    // Channel has pins, but the search source has not resolved a page yet.
    mockSearchSourceState({ messages: undefined });

    renderWithChannel(<PinnedMessagesView layout='tabs' />);

    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    expect(screen.queryByText('No pinned messages')).not.toBeInTheDocument();
    expect(screen.queryByText('No messages found')).not.toBeInTheDocument();
  });

  it('shows the search input and loads once a message is pinned during the session', () => {
    const channel = createChannel({ pinnedMessages: [] });

    const { rerender } = render(
      <ChannelDetailProvider channel={channel}>
        <PinnedMessagesView layout='tabs' />
      </ChannelDetailProvider>,
    );

    expect(screen.queryByRole('searchbox', { name: 'Search' })).not.toBeInTheDocument();
    expect(mocks.searchSourceSearch).not.toHaveBeenCalled();

    // useStateStore is mocked non-reactively here, so re-render by hand after pinning; the reactive
    // update is covered by usePinnedMessagesCount's own test.
    act(() => {
      channel.pinnedMessagesPaginator.state.partialNext({ items: pinnedMessages });
    });
    rerender(
      <ChannelDetailProvider channel={channel}>
        <PinnedMessagesView layout='tabs' />
      </ChannelDetailProvider>,
    );

    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    expect(mocks.searchSourceSearch).toHaveBeenCalledWith('');
  });

  it('uses a provided custom search source instead of creating one', () => {
    const customSearchSource = fromPartial<MessageSearchSource>({
      activate: vi.fn(),
      cancelScheduledQuery: vi.fn(),
      search: vi.fn(),
      state: {},
    });

    renderWithChannel(
      <PinnedMessagesView layout='tabs' searchSource={customSearchSource} />,
    );

    expect(mocks.searchSourceInstances).toHaveLength(0);
    expect(customSearchSource.search).toHaveBeenCalledWith('');
  });
});
