import { act, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { Channel, SearchController } from 'stream-chat';
import { StateStore } from '@stream-io/state-store';
import type {
  MessageFocusSignalState,
  Channel as StreamChannel,
  StreamChat,
  Thread,
  UserResponse,
} from 'stream-chat';

import {
  SearchSectionChannelItem,
  SearchSectionMessageItem,
  SearchSectionUserItem,
} from '../SearchSections/items';
import { SEARCH_RESULT_OPEN_NOTIFICATION_TAG } from '../hooks/useSearchResultOpenFeedback';
import { SearchContextProvider } from '../SearchContext';
import type { SearchContextValue } from '../SearchContext';
import { ChatProvider, TranslationProvider } from '../../../context';
import type { TranslationContextValue } from '../../../context';
import { Streami18n } from '../../../i18n';
import {
  generateMember,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';
import { axe } from '../../../../axe-helper';

const mockOpenChannel = vi.fn();
const mockOpenThread = vi.fn();
const mockIsChannelActive = vi.fn<(cid?: string) => boolean>(() => false);
const mockIsThreadActive = vi.fn<(threadId?: string) => boolean>(() => false);

// The leaf module, not the `context` barrel: the barrel is in an import cycle with the components
// barrel, so a module first loaded inside that cycle would keep the unmocked hook.
vi.mock('../../../context/WorkspaceNavigationContext', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  useWorkspaceNavigation: () => ({
    isChannelActive: mockIsChannelActive,
    isThreadActive: mockIsThreadActive,
    openChannel: mockOpenChannel,
    openThread: mockOpenThread,
  }),
}));

const directMessagingChannelType = 'messaging';
const me = generateUser({ id: 'me', name: 'Me Myself' });
const ann = generateUser({ id: 'ann', image: undefined, name: 'Ann Lee' });
const mateo = generateUser({ id: 'mateo', image: undefined, name: 'Mateo Alvarez' });
const bob = generateUser({ id: 'bob', image: undefined, name: 'Bob Stone' });

let translation: TranslationContextValue;

beforeAll(async () => {
  const i18n = new Streami18n({ language: 'en', logger: () => null });
  const { t, tDateTimeParser } = await i18n.init();
  translation = fromPartial<TranslationContextValue>({
    t,
    tDateTimeParser,
    userLanguage: 'en',
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  mockIsChannelActive.mockImplementation(() => false);
  mockIsThreadActive.mockImplementation(() => false);
});

/** A group channel with Ann, Bob and the current user. */
const groupChannelData = (overrides: Record<string, unknown> = {}) => ({
  channel: { custom: { name: 'Team Mateo' }, member_count: 5 },
  members: [me, ann, bob].map((user) => generateMember({ user })),
  ...overrides,
});

/** A direct chat between the current user and Mateo. */
const directChannelData = (overrides: Record<string, unknown> = {}) => ({
  channel: { custom: { name: 'mateo-and-me' }, member_count: 2 },
  members: [me, mateo].map((user) => generateMember({ user })),
  ...overrides,
});

/** The rows show while search is active. */
const activeSearchController = (client: StreamChat) => {
  const searchController = new SearchController({ client });
  searchController.activate();
  return searchController;
};

const setup = async (channelsData: Record<string, unknown>[] = [groupChannelData()]) => {
  const { channels, client } = await initClientWithChannels({
    channelsData,
    customUser: me,
  });
  const searchController = activeSearchController(client);
  return { channels, client, searchController };
};

const renderRow = ({
  client,
  row,
  searchController = activeSearchController(client),
}: {
  client: StreamChat;
  row: React.ReactNode;
  searchController?: SearchController;
}) =>
  render(
    <TranslationProvider value={translation}>
      <ChatProvider
        value={fromPartial({
          channelManager: client.channelManager,
          client,
          searchController,
        })}
      >
        <SearchContextProvider
          value={fromPartial<SearchContextValue>({ directMessagingChannelType })}
        >
          <div aria-label='Search results' role='listbox'>
            {row}
          </div>
        </SearchContextProvider>
      </ChatProvider>
    </TranslationProvider>,
  );

/** Waits for the "Couldn't open" snackbar, and checks that today's failure texts aren't shown. */
const expectCouldNotOpen = async (client: StreamChat, emitter: string) => {
  await vi.waitFor(() =>
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: "Couldn't open",
        origin: expect.objectContaining({ emitter }),
        severity: 'error',
        tags: ['target:search', SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
      }),
    ]),
  );
  expect(client.notifications.addError).not.toHaveBeenCalled();
};

describe('SearchSectionUserItem', () => {
  it('shows the name with "@" and the name under it', async () => {
    const { client } = await setup();
    renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

    const row = screen.getByRole('option', { name: 'Mateo Alvarez' });
    expect(row).toHaveAccessibleDescription('@Mateo Alvarez');
    expect(within(row).getByText('@Mateo Alvarez')).toBeInTheDocument();
  });

  it('shows what getSubtitle returns as the second line', async () => {
    const { client } = await setup();
    renderRow({
      client,
      row: <SearchSectionUserItem getSubtitle={(user) => `#${user.id}`} item={mateo} />,
    });

    expect(
      screen.getByRole('option', { name: 'Mateo Alvarez' }),
    ).toHaveAccessibleDescription('#mateo');
  });

  it('shows no second line when getSubtitle returns nothing', async () => {
    const { client } = await setup();
    renderRow({
      client,
      row: <SearchSectionUserItem getSubtitle={() => undefined} item={mateo} />,
    });

    const row = screen.getByRole('option', { name: 'Mateo Alvarez' });
    expect(row).not.toHaveAttribute('aria-describedby');
    expect(
      row.querySelector('.str-chat__list-item-layout__subtitle'),
    ).not.toBeInTheDocument();
  });

  it('shows the id and no second line for a user without a name', async () => {
    const { client } = await setup();
    renderRow({
      client,
      row: <SearchSectionUserItem item={{ id: 'nameless' } as UserResponse} />,
    });

    const row = screen.getByRole('option', { name: 'nameless' });
    expect(row).not.toHaveAttribute('aria-describedby');
  });

  it('opens the direct chat and lists it once its watch resolves', async () => {
    const { client } = await setup();
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    const watch = vi.spyOn(Channel.prototype, 'watch').mockImplementation(function (
      this: StreamChannel,
    ) {
      return Promise.resolve(this);
    });
    renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    expect(mockOpenChannel).toHaveBeenCalledTimes(1);
    const [opened, options] = mockOpenChannel.mock.calls[0];
    expect(opened.type).toBe(directMessagingChannelType);
    expect(options).toEqual(expect.objectContaining({ event: expect.anything() }));
    await vi.waitFor(() => expect(ingest).toHaveBeenCalledWith(watch.mock.contexts[0]));
  });

  it('shows "Couldn\'t open" when the direct chat fails to load', async () => {
    const { client } = await setup();
    vi.spyOn(Channel.prototype, 'watch').mockRejectedValue(new Error('watch failed'));
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    await expectCouldNotOpen(client, 'SearchSectionUserItem');
  });

  it('has no accessibility violations', async () => {
    const { client } = await setup();
    const { container } = renderRow({
      client,
      row: <SearchSectionUserItem item={mateo} />,
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('SearchSectionChannelItem', () => {
  it('shows a group with its name and member count', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    const row = screen.getByRole('option', { name: 'Team Mateo, 5 members' });
    expect(within(row).getByText('Team Mateo')).toBeInTheDocument();
    expect(within(row).getByText('5 members')).toBeInTheDocument();
  });

  it('counts the loaded members while the server reported no member count', async () => {
    const {
      channels: [channel],
      client,
    } = await setup([
      groupChannelData({
        channel: { custom: { name: 'Team Mateo' } },
        members: [me, ann, bob, mateo].map((user) => generateMember({ user })),
      }),
    ]);
    channel.state.partialNext({ memberCount: 0 });
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    expect(screen.getByText('4 members')).toBeInTheDocument();
  });

  it('shows a direct chat with the other person and "Direct message"', async () => {
    const {
      channels: [channel],
      client,
    } = await setup([directChannelData()]);
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    // The other person's name, not the channel's own name.
    const row = screen.getByRole('option', { name: 'Mateo Alvarez, Direct message' });
    expect(within(row).getByText('Mateo Alvarez')).toBeInTheDocument();
    expect(within(row).getByText('Direct message')).toBeInTheDocument();
    expect(within(row).queryByText('mateo-and-me')).not.toBeInTheDocument();
  });

  it("falls back to the channel's title without the other member loaded", async () => {
    const {
      channels: [channel],
      client,
    } = await setup([directChannelData({ members: [generateMember({ user: me })] })]);
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    expect(
      screen.getByRole('option', { name: 'mateo-and-me, Direct message' }),
    ).toBeInTheDocument();
  });

  it('opens, watches and lists the channel', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    const watch = vi.spyOn(channel, 'watch').mockResolvedValue(channel);
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    fireEvent.click(screen.getByRole('option'));

    expect(mockOpenChannel).toHaveBeenCalledWith(
      channel,
      expect.objectContaining({ event: expect.anything() }),
    );
    expect(watch).toHaveBeenCalledTimes(1);
    expect(ingest).toHaveBeenCalledWith(channel);
  });

  it('shows "Couldn\'t open" when its watch fails', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    vi.spyOn(channel, 'watch').mockRejectedValue(new Error('watch failed'));
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    fireEvent.click(screen.getByRole('option'));

    await expectCouldNotOpen(client, 'SearchSectionChannelItem');
  });

  it('is selected while its channel is open', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    mockIsChannelActive.mockImplementation((cid) => cid === channel.cid);
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });

    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');
  });

  it('has no accessibility violations', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const { container } = renderRow({
      client,
      row: <SearchSectionChannelItem item={channel} />,
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('SearchSectionMessageItem', () => {
  const createdAt = '2026-11-12T10:30:00.000Z';

  const messageIn = (channel: StreamChannel, overrides: Record<string, unknown> = {}) =>
    generateMessage({
      cid: channel.cid,
      text: 'Can you ask Mateo about the launch date?',
      timestamp: createdAt,
      user: ann,
      ...overrides,
    }) as unknown as React.ComponentProps<typeof SearchSectionMessageItem>['item'];

  it('draws nothing for a message whose channel is not stored', async () => {
    const { client } = await setup();
    const { container } = renderRow({
      client,
      row: (
        <SearchSectionMessageItem
          item={
            generateMessage({
              cid: 'messaging:unknown',
            }) as unknown as React.ComponentProps<typeof SearchSectionMessageItem>['item']
          }
        />
      ),
    });

    expect(container.querySelector('[role="option"]')).not.toBeInTheDocument();
  });

  it('shows the sender, the group channel, the time and the text', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    renderRow({ client, row: <SearchSectionMessageItem item={messageIn(channel)} /> });

    const row = screen.getByRole('option', {
      name: 'Ann Lee in Team Mateo: Can you ask Mateo about the launch date?, 12 Nov',
    });
    expect(within(row).getByText('Ann Lee')).toBeInTheDocument();
    expect(within(row).getByText(/Team Mateo/)).toBeInTheDocument();
    expect(within(row).getByText('12 Nov')).toHaveAttribute('dateTime', createdAt);
  });

  it('shows only the sender for a direct chat', async () => {
    const {
      channels: [channel],
      client,
    } = await setup([directChannelData()]);
    renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel, { user: mateo })} />,
    });

    const row = screen.getByRole('option', {
      name: 'Mateo Alvarez: Can you ask Mateo about the launch date?, 12 Nov',
    });
    expect(within(row).queryByText(/mateo-and-me/)).not.toBeInTheDocument();
  });

  it('shows a system message with the channel name on top and the system text below', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    renderRow({
      client,
      row: (
        <SearchSectionMessageItem
          item={messageIn(channel, { text: 'Ann joined the channel', type: 'system' })}
        />
      ),
    });

    const row = screen.getByRole('option', {
      name: 'Team Mateo: Ann joined the channel, 12 Nov',
    });
    expect(row.querySelector('.str-chat__list-item-layout__title')?.textContent).toBe(
      'Team Mateo',
    );
    expect(row.querySelector('.str-chat__list-item-layout__subtitle')?.textContent).toBe(
      'Ann joined the channel',
    );
    // The channel's avatar (a tile per member), not the sender's alone.
    expect(row.querySelector('.str-chat__avatar-group')).toBeInTheDocument();
    expect(within(row).getByTitle('Bob Stone')).toBeInTheDocument();
  });

  it('marks each searched word that matches a whole word, case ignored', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'mateo LAUNCH dat' });
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel)} />,
      searchController,
    });

    const marked = [...container.querySelectorAll('mark')].map(
      (mark) => mark.textContent,
    );
    // "dat" is not a whole word of the text, so "date" stays unmarked.
    expect(marked).toEqual(['Mateo', 'launch']);
  });

  it('keeps vowel signs and diacritics inside the words it marks', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'किताब' });
    const { container } = renderRow({
      client,
      row: (
        <SearchSectionMessageItem item={messageIn(channel, { text: 'किस किताब से' })} />
      ),
      searchController,
    });

    const marked = [...container.querySelectorAll('mark')].map(
      (mark) => mark.textContent,
    );
    expect(marked).toEqual(['किताब']);
  });

  it('leaves an emoji whole and marks the words next to it', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: '❤️ you' });
    const { container } = renderRow({
      client,
      row: (
        <SearchSectionMessageItem
          item={messageIn(channel, { text: 'I ❤️ you, hi❤️you' })}
        />
      ),
      searchController,
    });

    const marked = [...container.querySelectorAll('mark')].map(
      (mark) => mark.textContent,
    );
    expect(marked).toEqual(['you', 'you']);
  });

  it('shows the plain text while the controller holds no query', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: undefined as unknown as string });
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel)} />,
      searchController,
    });

    expect(
      screen.getByText('Can you ask Mateo about the launch date?'),
    ).toBeInTheDocument();
    expect(container.querySelector('mark')).not.toBeInTheDocument();
  });

  it('opens the channel at the message', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel);
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    const jumpToMessage = vi
      .spyOn(channel.messagePaginator, 'jumpToMessage')
      .mockResolvedValue(true);
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    expect(mockOpenChannel).toHaveBeenCalledWith(
      channel,
      expect.objectContaining({ event: expect.anything() }),
    );
    expect(ingest).toHaveBeenCalledWith(channel);
    expect(jumpToMessage).toHaveBeenCalledWith(item.id, { watchChannel: true });
    expect(mockOpenThread).not.toHaveBeenCalled();
  });

  it('keeps the jump\'s own notice, and only removes "Opening…", when the jump fails', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    // The real jump: its request fails after the 500 ms, and it resolves `false` with its notice.
    vi.useFakeTimers();
    vi.spyOn(channel, 'requestChannelState').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          setTimeout(() => reject(new Error('jump failed')), 800);
        }),
    );
    const jumpToMessage = vi.spyOn(channel.messagePaginator, 'jumpToMessage');
    renderRow({ client, row: <SearchSectionMessageItem item={messageIn(channel)} /> });

    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(client.notifications.notifications.map(({ message }) => message)).toEqual([
      'Opening…',
    ]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    await expect(jumpToMessage.mock.results[0].value).resolves.toBe(false);
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: 'Jump to message unsuccessful',
        type: 'api:message:jump:failed',
      }),
    ]);
    vi.useRealTimers();
  });

  it('opens a held thread at the reply', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel, { parent_id: 'parent-1' });
    const jumpToMessage = vi.fn().mockResolvedValue(true);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    vi.spyOn(client.threads, 'get').mockImplementation((id) =>
      id === 'parent-1' ? thread : undefined,
    );
    const getThread = vi.spyOn(client, 'getThreadAndHydrate');
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    await act(async () => {
      fireEvent.click(screen.getByRole('option'));
      await Promise.resolve();
    });

    expect(mockOpenThread).toHaveBeenCalledWith(
      thread,
      expect.objectContaining({ event: expect.anything() }),
    );
    expect(jumpToMessage).toHaveBeenCalledWith(item.id);
    expect(getThread).not.toHaveBeenCalled();
    expect(mockOpenChannel).not.toHaveBeenCalled();
  });

  it('loads and opens a thread it does not hold, at the reply', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel, { parent_id: 'parent-1' });
    const jumpToMessage = vi.fn().mockResolvedValue(true);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    const getThread = vi.spyOn(client, 'getThreadAndHydrate').mockResolvedValue(thread);
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    await vi.waitFor(() => expect(jumpToMessage).toHaveBeenCalledWith(item.id));
    expect(getThread).toHaveBeenCalledWith({ message_id: 'parent-1' }, { watch: true });
    expect(mockOpenThread).toHaveBeenCalledWith(thread, expect.anything());
  });

  it('shows "Couldn\'t open" when the thread fails to load', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    vi.spyOn(client, 'getThreadAndHydrate').mockRejectedValue(new Error('not found'));
    vi.spyOn(client.notifications, 'addError');
    renderRow({
      client,
      row: (
        <SearchSectionMessageItem item={messageIn(channel, { parent_id: 'parent-1' })} />
      ),
    });

    fireEvent.click(screen.getByRole('option'));

    await expectCouldNotOpen(client, 'SearchSectionMessageItem');
    expect(mockOpenThread).not.toHaveBeenCalled();
  });

  it('adds no "Couldn\'t open" when the jump in a held thread resolves `false`', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    // A failed jump resolves `false` and adds the LLC's own notice (not mocked here).
    const jumpToMessage = vi.fn().mockResolvedValue(false);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    vi.spyOn(client.threads, 'get').mockReturnValue(thread);
    renderRow({
      client,
      row: (
        <SearchSectionMessageItem item={messageIn(channel, { parent_id: 'parent-1' })} />
      ),
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('option'));
      await Promise.resolve();
    });

    expect(mockOpenThread).toHaveBeenCalledWith(thread, expect.anything());
    expect(jumpToMessage).toHaveBeenCalledTimes(1);
    expect(client.notifications.notifications).toEqual([]);
  });

  it('is selected while its thread is open at the reply', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel, { parent_id: 'parent-1' });
    const messageFocusSignal = new StateStore<MessageFocusSignalState>({
      signal: fromPartial({ messageId: item.id }),
    });
    vi.spyOn(client.threads, 'get').mockImplementation((id) =>
      id === 'parent-1'
        ? fromPartial<Thread>({ messagePaginator: { messageFocusSignal } })
        : undefined,
    );
    mockIsThreadActive.mockImplementation((threadId) => threadId === 'parent-1');
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');
  });

  it('is not selected while its thread is held but not open', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel, { parent_id: 'parent-1' });
    const messageFocusSignal = new StateStore<MessageFocusSignalState>({
      signal: fromPartial({ messageId: item.id }),
    });
    vi.spyOn(client.threads, 'get').mockReturnValue(
      fromPartial<Thread>({ messagePaginator: { messageFocusSignal } }),
    );
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    expect(screen.getByRole('option')).not.toHaveAttribute('aria-selected');
  });

  it('is not selected while only the channel of a reply is open', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel, { parent_id: 'parent-1' });
    mockIsChannelActive.mockImplementation(() => true);
    vi.spyOn(
      channel.messagePaginator.messageFocusSignal,
      'getLatestValue',
    ).mockReturnValue(fromPartial({ signal: { messageId: item.id } }));
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    expect(screen.getByRole('option')).not.toHaveAttribute('aria-selected');
  });

  it('is selected while its channel is open at the message', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel);
    mockIsChannelActive.mockImplementation((cid) => cid === channel.cid);
    vi.spyOn(
      channel.messagePaginator.messageFocusSignal,
      'getLatestValue',
    ).mockReturnValue(fromPartial({ signal: { messageId: item.id } }));
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');
  });

  it('is not selected while its channel is open at another message', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    mockIsChannelActive.mockImplementation((cid) => cid === channel.cid);
    renderRow({ client, row: <SearchSectionMessageItem item={messageIn(channel)} /> });

    expect(screen.getByRole('option')).not.toHaveAttribute('aria-selected');
  });

  it('stops showing once its channel ends', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    renderRow({ client, row: <SearchSectionMessageItem item={messageIn(channel)} /> });
    expect(screen.getByRole('option')).toBeInTheDocument();

    act(() => {
      client.dispatchEvent({ cid: channel.cid, type: 'channel.deleted' } as never);
    });

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel)} />,
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('opening feedback of the rows', () => {
  const replyIn = (channel: StreamChannel, overrides: Record<string, unknown> = {}) =>
    generateMessage({
      cid: channel.cid,
      text: 'Can you ask Mateo about the launch date?',
      user: ann,
      ...overrides,
    }) as unknown as React.ComponentProps<typeof SearchSectionMessageItem>['item'];

  const searchMessages = (client: StreamChat) =>
    client.notifications.notifications.map(({ message, tags }) => ({ message, tags }));

  /** Runs the "Try again" action of the displayed "Couldn't open". */
  const tryAgain = async (client: StreamChat) => {
    const [couldNotOpen] = client.notifications.notifications;
    expect(couldNotOpen.message).toBe("Couldn't open");
    await act(async () => {
      couldNotOpen.actions?.[0].handler();
      await Promise.resolve();
    });
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows "Opening…" in the search panel while a channel row waits on a slow watch', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    let rejectWatch!: (error: Error) => void;
    const watch = vi
      .spyOn(channel, 'watch')
      .mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectWatch = reject;
        }),
      )
      .mockResolvedValueOnce(channel);
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('option'));
    // The channel opens at once; "Opening…" covers its loading.
    expect(mockOpenChannel).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(499);
    });
    expect(searchMessages(client)).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(searchMessages(client)).toEqual([
      {
        message: 'Opening…',
        tags: ['target:search', SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
      },
    ]);

    await act(async () => {
      rejectWatch(new Error('watch failed'));
      await Promise.resolve();
    });
    expect(searchMessages(client)).toEqual([
      {
        message: "Couldn't open",
        tags: ['target:search', SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
      },
    ]);

    await tryAgain(client);

    expect(screen.getByRole('option')).toHaveFocus();
    // The whole open again: the user may have opened another chat since.
    expect(mockOpenChannel).toHaveBeenCalledTimes(2);
    expect(watch).toHaveBeenCalledTimes(2);
    expect(searchMessages(client)).toEqual([]);
  });

  it('runs the direct chat watch again from "Try again" on a person row', async () => {
    const { client } = await setup();
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    const watch = vi
      .spyOn(Channel.prototype, 'watch')
      .mockRejectedValueOnce(new Error('watch failed'))
      .mockImplementationOnce(function (this: StreamChannel) {
        return Promise.resolve(this);
      });
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });
    await expectCouldNotOpen(client, 'SearchSectionUserItem');
    expect(ingest).not.toHaveBeenCalled();

    await tryAgain(client);

    expect(screen.getByRole('option')).toHaveFocus();
    expect(watch).toHaveBeenCalledTimes(2);
    // The whole open again: it opens the direct chat again, and watches what it opened.
    expect(mockOpenChannel).toHaveBeenCalledTimes(2);
    expect(watch.mock.contexts[1]).toBe(mockOpenChannel.mock.calls[1][0]);
    await vi.waitFor(() => expect(ingest).toHaveBeenCalledTimes(1));
    expect(searchMessages(client)).toEqual([]);
  });

  it('loads the thread again from "Try again" on a reply row, and opens it at the reply', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = replyIn(channel, { parent_id: 'parent-1' });
    const jumpToMessage = vi.fn().mockResolvedValue(true);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    const getThread = vi
      .spyOn(client, 'getThreadAndHydrate')
      .mockRejectedValueOnce(new Error('not found'))
      .mockResolvedValueOnce(thread);
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    fireEvent.click(screen.getByRole('option'));
    await expectCouldNotOpen(client, 'SearchSectionMessageItem');
    expect(mockOpenThread).not.toHaveBeenCalled();

    await tryAgain(client);

    expect(screen.getByRole('option')).toHaveFocus();
    await vi.waitFor(() => expect(jumpToMessage).toHaveBeenCalledWith(item.id));
    expect(getThread).toHaveBeenCalledTimes(2);
    expect(mockOpenThread).toHaveBeenCalledWith(thread, expect.anything());
    expect(searchMessages(client)).toEqual([]);
  });

  it('removes an earlier row\'s "Couldn\'t open" when another row opens', async () => {
    const {
      channels: [group, direct],
      client,
    } = await setup([groupChannelData(), directChannelData()]);
    vi.spyOn(group, 'watch').mockRejectedValue(new Error('watch failed'));
    let rejectDirect!: (error: Error) => void;
    vi.spyOn(direct, 'watch').mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectDirect = reject;
      }),
    );
    renderRow({
      client,
      row: (
        <>
          <SearchSectionChannelItem item={group} />
          <SearchSectionChannelItem item={direct} />
        </>
      ),
    });
    const [groupRow, directRow] = screen.getAllByRole('option');

    await act(async () => {
      fireEvent.click(groupRow);
      await Promise.resolve();
    });
    expect(searchMessages(client).map(({ message }) => message)).toEqual([
      "Couldn't open",
    ]);

    fireEvent.click(directRow);
    expect(searchMessages(client)).toEqual([]);

    await act(async () => {
      rejectDirect(new Error('watch failed'));
      await Promise.resolve();
    });
    // One snackbar, about the latest open.
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: "Couldn't open",
        origin: expect.objectContaining({ emitter: 'SearchSectionChannelItem' }),
      }),
    ]);
    await tryAgain(client);
    expect(directRow).toHaveFocus();
  });

  it('shows one "Opening…" for two quick clicks, and nothing from the earlier one', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const rejects: ((error: Error) => void)[] = [];
    vi.spyOn(channel, 'watch').mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejects.push(reject);
        }),
    );
    renderRow({ client, row: <SearchSectionChannelItem item={channel} /> });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(searchMessages(client).map(({ message }) => message)).toEqual(['Opening…']);

    await act(async () => {
      rejects.forEach((reject) => reject(new Error('watch failed')));
      await Promise.resolve();
    });
    expect(searchMessages(client).map(({ message }) => message)).toEqual([
      "Couldn't open",
    ]);
  });

  it('removes "Opening…" and adds nothing once search exits', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    let rejectWatch!: (error: Error) => void;
    vi.spyOn(channel, 'watch').mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectWatch = reject;
      }),
    );
    renderRow({
      client,
      row: <SearchSectionChannelItem item={channel} />,
      searchController,
    });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(searchMessages(client).map(({ message }) => message)).toEqual(['Opening…']);

    act(() => searchController.exit());
    expect(searchMessages(client)).toEqual([]);

    await act(async () => {
      rejectWatch(new Error('watch failed'));
      await Promise.resolve();
    });
    expect(client.notifications.notifications).toEqual([]);
  });

  it('adds no "Opening…" when search exits within the 500 ms', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    vi.spyOn(channel, 'watch').mockReturnValue(new Promise(() => null));
    renderRow({
      client,
      row: <SearchSectionChannelItem item={channel} />,
      searchController,
    });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    act(() => searchController.exit());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(client.notifications.notifications).toEqual([]);
  });

  it('adds no "Couldn\'t open" in a later search when the open fails after search exits', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    let rejectWatch!: (error: Error) => void;
    vi.spyOn(channel, 'watch').mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectWatch = reject;
      }),
    );
    renderRow({
      client,
      row: <SearchSectionChannelItem item={channel} />,
      searchController,
    });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('option'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    act(() => {
      searchController.exit();
      searchController.activate();
    });
    await act(async () => {
      rejectWatch(new Error('watch failed'));
      await Promise.resolve();
    });

    expect(client.notifications.notifications).toEqual([]);
  });

  it("doesn't open a reply's thread once another row was opened while it loaded", async () => {
    const {
      channels: [group, direct],
      client,
    } = await setup([groupChannelData(), directChannelData()]);
    const jumpToMessage = vi.fn().mockResolvedValue(true);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    let resolveThread!: (value: Thread) => void;
    vi.spyOn(client, 'getThreadAndHydrate').mockReturnValue(
      new Promise((resolve) => {
        resolveThread = resolve;
      }),
    );
    vi.spyOn(direct, 'watch').mockResolvedValue(direct);
    renderRow({
      client,
      row: (
        <>
          <SearchSectionMessageItem item={replyIn(group, { parent_id: 'parent-1' })} />
          <SearchSectionChannelItem item={direct} />
        </>
      ),
    });
    const [replyRow, directRow] = screen.getAllByRole('option');

    fireEvent.click(replyRow);
    fireEvent.click(directRow);
    await act(async () => {
      resolveThread(thread);
      await Promise.resolve();
    });

    expect(mockOpenChannel).toHaveBeenCalledWith(direct, expect.anything());
    expect(mockOpenThread).not.toHaveBeenCalled();
    expect(jumpToMessage).not.toHaveBeenCalled();
  });

  it("doesn't open a reply's thread once search exited while it loaded", async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    const jumpToMessage = vi.fn().mockResolvedValue(true);
    const thread = fromPartial<Thread>({ messagePaginator: { jumpToMessage } });
    let resolveThread!: (value: Thread) => void;
    vi.spyOn(client, 'getThreadAndHydrate').mockReturnValue(
      new Promise((resolve) => {
        resolveThread = resolve;
      }),
    );
    renderRow({
      client,
      row: (
        <SearchSectionMessageItem item={replyIn(channel, { parent_id: 'parent-1' })} />
      ),
      searchController,
    });

    fireEvent.click(screen.getByRole('option'));
    act(() => searchController.exit());
    await act(async () => {
      resolveThread(thread);
      await Promise.resolve();
    });

    expect(mockOpenThread).not.toHaveBeenCalled();
    expect(jumpToMessage).not.toHaveBeenCalled();
    expect(client.notifications.notifications).toEqual([]);
  });
});
