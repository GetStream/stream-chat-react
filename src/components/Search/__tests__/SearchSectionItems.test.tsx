import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { Channel, SearchController } from 'stream-chat';
import { StateStore } from '@stream-io/state-store';
import type {
  ChannelResponse,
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
  generateChannel,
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
  vi.spyOn(client, 'queryMembers').mockResolvedValue(fromPartial({}));
  const searchController = activeSearchController(client);
  return { channels, client, searchController };
};

/** A client whose store holds no channel: the rows draw from the result alone. */
const setupWithoutChannels = async () => {
  const { client } = await initClientWithChannels({ channelsData: [], customUser: me });
  return { client };
};

/** The search result for channel data built like `groupChannelData()`: its members included. */
const channelResultOf = ({
  members,
  ...data
}: Record<string, unknown> & { members?: unknown[] }) =>
  fromPartial<ChannelResponse>({
    ...generateChannel(data as never).channel,
    members: members as ChannelResponse['members'],
  });

/** The search result for a channel the client holds: its data and its loaded members. */
const resultOf = (channel: StreamChannel, overrides: Partial<ChannelResponse> = {}) =>
  fromPartial<ChannelResponse>({
    ...channel.data,
    members: Object.values(channel.state.getLatestValue().members),
    ...overrides,
  });

/** Whether the client stores any channel. */
const storedChannelCount = (client: StreamChat) => client.channelManager.values().length;

/**
 * Stubs `jumpToMessage` on each channel `client.channel()` returns. With `loads`, the jump loads
 * the channel's state, as its request does, and resolves `true`; without, it resolves `false`.
 */
const mockJumpOnResolvedChannels = (
  client: StreamChat,
  { loads }: { loads: boolean },
) => {
  const jumpToMessage = vi.fn();
  const resolveChannel = client.channel.bind(client);
  vi.spyOn(client, 'channel').mockImplementation(((...args: [string, string]) => {
    const channel = resolveChannel(...args);
    vi.spyOn(channel.messagePaginator, 'jumpToMessage').mockImplementation(
      (...jumpArgs) => {
        jumpToMessage(...jumpArgs);
        if (loads) channel.initialized = true;
        return Promise.resolve(loads);
      },
    );
    return channel;
  }) as StreamChat['channel']);
  return jumpToMessage;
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

  describe('with a person without a direct chat', () => {
    const setupNewDirectChat = async () => {
      const { client } = await setup();
      const lookUp = vi.spyOn(client, 'queryMembers').mockRejectedValue({ code: 16 });
      const create = vi
        .spyOn(client, 'getOrCreateDistinctChannel')
        .mockResolvedValue(
          fromPartial(
            generateChannel({ channel: { id: '!members-dm', type: 'messaging' } }),
          ),
        );
      const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
      renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

      const open = async () => {
        await act(async () => {
          fireEvent.click(screen.getByRole('option'));
          await Promise.resolve();
        });
        const [channel] = mockOpenChannel.mock.lastCall as [StreamChannel];
        return channel;
      };

      return { client, create, ingest, lookUp, open };
    };

    it('opens the chat empty without creating or listing it', async () => {
      const { client, create, ingest, open } = await setupNewDirectChat();

      const channel = await open();

      expect(channel.isProvisional).toBe(true);
      expect(channel.messagePaginator.items).toEqual([]);
      expect(create).not.toHaveBeenCalled();
      expect(ingest).not.toHaveBeenCalled();
      expect(client.notifications.notifications).toEqual([]);
    });

    it('keeps the text and the unsent message when opened again', async () => {
      const { create, open } = await setupNewDirectChat();
      create.mockRejectedValue(new Error('network down'));
      const channel = await open();
      channel.messageComposer.textComposer.setText('unsent');
      const composition = await channel.messageComposer.compose();
      await expect(
        channel.messageOperations.send(composition as NonNullable<typeof composition>),
      ).rejects.toThrow('network down');
      channel.messageComposer.textComposer.setText('draft');

      const reopenedChannel = await open();

      expect(reopenedChannel).toBe(channel);
      expect(channel.messagePaginator.items?.map(({ text }) => text)).toEqual(['unsent']);
      expect(channel.messageComposer.textComposer.text).toBe('draft');
    });

    it('does not open the chat once a newer open has started', async () => {
      const { lookUp, open } = await setupNewDirectChat();
      let rejectFirstLookUp: (error: unknown) => void = () => undefined;
      lookUp.mockReturnValueOnce(
        new Promise((_, reject) => {
          rejectFirstLookUp = reject;
        }),
      );

      fireEvent.click(screen.getByRole('option'));
      await open();
      await act(async () => {
        rejectFirstLookUp({ code: 16 });
        await Promise.resolve();
      });

      expect(mockOpenChannel).toHaveBeenCalledOnce();
    });
  });

  it('opens a channel with only the current user from their own row, and reuses it', async () => {
    const { client } = await setup();
    const getChannel = vi.spyOn(client, 'channel');
    vi.spyOn(Channel.prototype, 'watch').mockImplementation(function (
      this: StreamChannel,
    ) {
      return Promise.resolve(this);
    });
    renderRow({ client, row: <SearchSectionUserItem item={me} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });
    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    expect(getChannel).toHaveBeenCalledWith(directMessagingChannelType, {
      members: [{ user_id: me.id }],
    });
    expect(getChannel).toHaveBeenCalledTimes(2);
    const [[first], [second]] = mockOpenChannel.mock.calls;
    expect(second).toBe(first);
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
  it('shows a group with its name and member count, and stores no channel', async () => {
    const { client } = await setupWithoutChannels();
    renderRow({
      client,
      row: <SearchSectionChannelItem item={channelResultOf(groupChannelData())} />,
    });

    const row = screen.getByRole('option', { name: 'Team Mateo, 5 members' });
    expect(within(row).getByText('Team Mateo')).toBeInTheDocument();
    expect(within(row).getByText('5 members')).toBeInTheDocument();
    expect(storedChannelCount(client)).toBe(0);
  });

  it("counts the result's members when they outnumber its member count", async () => {
    const { client } = await setupWithoutChannels();
    const item = channelResultOf(
      groupChannelData({
        channel: { custom: { name: 'Team Mateo' }, member_count: 0 },
        members: [me, ann, bob, mateo].map((user) => generateMember({ user })),
      }),
    );
    renderRow({ client, row: <SearchSectionChannelItem item={item} /> });

    expect(screen.getByText('4 members')).toBeInTheDocument();
  });

  it('shows a named direct chat with its name, the other person\'s avatar and "Direct message"', async () => {
    const { client } = await setupWithoutChannels();
    renderRow({
      client,
      row: <SearchSectionChannelItem item={channelResultOf(directChannelData())} />,
    });

    // The channel's own name, as the channel list shows it: the search matched that name.
    const row = screen.getByRole('option', { name: 'mateo-and-me, Direct message' });
    expect(within(row).getByText('mateo-and-me')).toBeInTheDocument();
    expect(within(row).getByText('Direct message')).toBeInTheDocument();
    // The other person's avatar, not the channel's.
    expect(within(row).getByTitle('Mateo Alvarez')).toBeInTheDocument();
    expect(storedChannelCount(client)).toBe(0);
  });

  it("shows an unnamed direct chat with the other person's name", async () => {
    const { client } = await setupWithoutChannels();
    renderRow({
      client,
      row: (
        <SearchSectionChannelItem
          item={channelResultOf(directChannelData({ channel: { member_count: 2 } }))}
        />
      ),
    });

    const row = screen.getByRole('option', { name: 'Mateo Alvarez, Direct message' });
    expect(within(row).getByText('Mateo Alvarez')).toBeInTheDocument();
  });

  it('tells apart named direct chats with the same person', async () => {
    const { client } = await setupWithoutChannels();
    renderRow({
      client,
      row: (
        <>
          <SearchSectionChannelItem
            item={channelResultOf(
              directChannelData({
                channel: { custom: { name: 'Test1' }, id: 'test-1', member_count: 2 },
              }),
            )}
          />
          <SearchSectionChannelItem
            item={channelResultOf(
              directChannelData({
                channel: { custom: { name: 'Test2' }, id: 'test-2', member_count: 2 },
              }),
            )}
          />
        </>
      ),
    });

    expect(
      screen.getByRole('option', { name: 'Test1, Direct message' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Test2, Direct message' }),
    ).toBeInTheDocument();
  });

  it("falls back to the channel's title without the other member in the result", async () => {
    const { client } = await setupWithoutChannels();
    const item = channelResultOf(
      directChannelData({ members: [generateMember({ user: me })] }),
    );
    renderRow({ client, row: <SearchSectionChannelItem item={item} /> });

    expect(
      screen.getByRole('option', { name: 'mateo-and-me, Direct message' }),
    ).toBeInTheDocument();
  });

  it('opens and watches the channel the client holds, and lists it once watched', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    let resolveWatch!: (watched: StreamChannel) => void;
    const watch = vi.spyOn(channel, 'watch').mockReturnValue(
      new Promise((resolve) => {
        resolveWatch = resolve;
      }),
    );
    renderRow({ client, row: <SearchSectionChannelItem item={resultOf(channel)} /> });

    fireEvent.click(screen.getByRole('option'));

    expect(mockOpenChannel).toHaveBeenCalledWith(
      channel,
      expect.objectContaining({ event: expect.anything() }),
    );
    expect(watch).toHaveBeenCalledTimes(1);
    expect(ingest).not.toHaveBeenCalled();
    await act(async () => {
      resolveWatch(channel);
      await Promise.resolve();
    });
    expect(ingest).toHaveBeenCalledWith(channel);
  });

  it("gets a channel the client doesn't hold only when opened", async () => {
    const { client } = await setupWithoutChannels();
    const item = channelResultOf(groupChannelData());
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    const watch = vi.spyOn(Channel.prototype, 'watch').mockImplementation(function (
      this: StreamChannel,
    ) {
      return Promise.resolve(this);
    });
    renderRow({ client, row: <SearchSectionChannelItem item={item} /> });
    expect(storedChannelCount(client)).toBe(0);

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    const [opened] = mockOpenChannel.mock.calls[0];
    expect(opened.cid).toBe(item.cid);
    expect(client.channelManager.get(item.cid)).toBe(opened);
    expect(watch.mock.contexts[0]).toBe(opened);
    await vi.waitFor(() => expect(ingest).toHaveBeenCalledWith(opened));
  });

  it('shows "Couldn\'t open" when its watch fails', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    vi.spyOn(channel, 'watch').mockRejectedValue(new Error('watch failed'));
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionChannelItem item={resultOf(channel)} /> });

    fireEvent.click(screen.getByRole('option'));

    await expectCouldNotOpen(client, 'SearchSectionChannelItem');
  });

  it('is selected while its channel is open', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    mockIsChannelActive.mockImplementation((cid) => cid === channel.cid);
    renderRow({ client, row: <SearchSectionChannelItem item={resultOf(channel)} /> });

    expect(screen.getByRole('option')).toHaveAttribute('aria-selected', 'true');
  });

  it('has no accessibility violations', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const { container } = renderRow({
      client,
      row: <SearchSectionChannelItem item={resultOf(channel)} />,
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('SearchSectionMessageItem', () => {
  const createdAt = '2026-11-12T10:30:00.000Z';

  /** A message result in `channel`: a channel the client holds, or a channel result. */
  const messageIn = (
    channel: StreamChannel | ChannelResponse,
    overrides: Record<string, unknown> = {},
  ) =>
    generateMessage({
      channel: channel instanceof Channel ? resultOf(channel) : channel,
      cid: channel.cid,
      text: 'Can you ask Mateo about the launch date?',
      timestamp: createdAt,
      user: ann,
      ...overrides,
    }) as unknown as React.ComponentProps<typeof SearchSectionMessageItem>['item'];

  it('draws nothing for a result without its channel', async () => {
    const { client } = await setupWithoutChannels();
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

  it('shows the sender, the group channel, the time and the text, and stores no channel', async () => {
    const { client } = await setupWithoutChannels();
    renderRow({
      client,
      row: (
        <SearchSectionMessageItem item={messageIn(channelResultOf(groupChannelData()))} />
      ),
    });

    const row = screen.getByRole('option', {
      name: 'Ann Lee in Team Mateo: Can you ask Mateo about the launch date?, 12 Nov',
    });
    expect(within(row).getByText('Ann Lee')).toBeInTheDocument();
    expect(within(row).getByText(/Team Mateo/)).toBeInTheDocument();
    expect(within(row).getByText('12 Nov')).toHaveAttribute('dateTime', createdAt);
    expect(storedChannelCount(client)).toBe(0);
  });

  it('shows only the sender for a direct chat', async () => {
    const { client } = await setupWithoutChannels();
    const item = messageIn(channelResultOf(directChannelData()), { user: mateo });
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    const row = screen.getByRole('option', {
      name: 'Mateo Alvarez: Can you ask Mateo about the launch date?, 12 Nov',
    });
    expect(within(row).queryByText(/mateo-and-me/)).not.toBeInTheDocument();
  });

  it('shows a system message with the channel name on top and the system text below', async () => {
    const { client } = await setupWithoutChannels();
    const item = messageIn(channelResultOf(groupChannelData()), {
      text: 'Ann joined the channel',
      type: 'system',
    });
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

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

  it.each([
    ['plain letters', 'cafe zurich'],
    ['other accents', 'CAFÈ zürich'],
    // "é" written as "e" and a combining acute accent (NFD).
    ['decomposed accents', 'cafe\u0301 zu\u0308rich'],
  ])('marks words whose accents differ, given %s', async (_, query) => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: query });
    const { container } = renderRow({
      client,
      row: (
        <SearchSectionMessageItem
          item={messageIn(channel, { text: 'Café crème in Zürich, a cafeteria' })}
        />
      ),
      searchController,
    });

    const marked = [...container.querySelectorAll('mark')].map(
      (mark) => mark.textContent,
    );
    // The text's own spelling is kept; "cafeteria" isn't a whole-word match.
    expect(marked).toEqual(['Café', 'Zürich']);
  });

  it('starts a long text 2 words before the first match, so the match stays in view', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'launch' });
    const text = 'Quick reminder for everyone: the big launch moves to Friday';
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel, { text })} />,
      searchController,
    });

    const subtitle = container.querySelector('.str-chat__search-section-item__subtitle');
    expect(subtitle).toHaveTextContent('… the big launch moves to Friday');
    // The accessible name keeps the whole text.
    expect(screen.getByRole('option')).toHaveAccessibleName(
      expect.stringContaining(text),
    );
  });

  it('keeps fewer words before the match when they are long', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'test' });
    const text = 'Checking the sharpshooter persisted test results';
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel, { text })} />,
      searchController,
    });

    expect(
      container.querySelector('.str-chat__search-section-item__subtitle'),
    ).toHaveTextContent('… persisted test results');
  });

  it.each([
    ['a leading emoji', '🎉 great news match'],
    ['a leading quote', '"Hello there match"'],
  ])('does not count %s as a word before the match', async (_, text) => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'match' });
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel, { text })} />,
      searchController,
    });

    expect(
      container.querySelector('.str-chat__search-section-item__subtitle'),
    ).toHaveTextContent(text, { normalizeWhitespace: false });
  });

  it('keeps the whole text when the match is among its first words', async () => {
    const {
      channels: [channel],
      client,
      searchController,
    } = await setup();
    searchController.state.partialNext({ searchQuery: 'launch' });
    const text = 'The big launch moves to Friday';
    const { container } = renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channel, { text })} />,
      searchController,
    });

    expect(
      container.querySelector('.str-chat__search-section-item__subtitle'),
    ).toHaveTextContent(text, { normalizeWhitespace: false });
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

  it('opens the channel the client holds at the message, and lists it once the jump settles', async () => {
    const {
      channels: [channel],
      client,
    } = await setup();
    const item = messageIn(channel);
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    let resolveJump!: (jumped: boolean) => void;
    const jumpToMessage = vi
      .spyOn(channel.messagePaginator, 'jumpToMessage')
      .mockReturnValue(
        new Promise((resolve) => {
          resolveJump = resolve;
        }),
      );
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    expect(mockOpenChannel).toHaveBeenCalledWith(
      channel,
      expect.objectContaining({ event: expect.anything() }),
    );
    expect(jumpToMessage).toHaveBeenCalledWith(item.id, { watchChannel: true });
    expect(ingest).not.toHaveBeenCalled();
    await act(async () => {
      resolveJump(true);
      await Promise.resolve();
    });
    expect(ingest).toHaveBeenCalledWith(channel);
    expect(mockOpenThread).not.toHaveBeenCalled();
  });

  it("gets a channel the client doesn't hold only when opened", async () => {
    const { client } = await setupWithoutChannels();
    const channelResult = channelResultOf(groupChannelData());
    const item = messageIn(channelResult);
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });
    expect(storedChannelCount(client)).toBe(0);
    const jumpToMessage = mockJumpOnResolvedChannels(client, { loads: true });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    const [opened] = mockOpenChannel.mock.calls[0];
    expect(opened.cid).toBe(channelResult.cid);
    expect(client.channelManager.get(channelResult.cid)).toBe(opened);
    expect(jumpToMessage).toHaveBeenCalledWith(item.id, { watchChannel: true });
    await vi.waitFor(() => expect(ingest).toHaveBeenCalledWith(opened));
  });

  it("doesn't list a channel it got for the open when the jump fails to load it", async () => {
    const { client } = await setupWithoutChannels();
    const item = messageIn(channelResultOf(groupChannelData()));
    const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
    renderRow({ client, row: <SearchSectionMessageItem item={item} /> });
    const jumpToMessage = mockJumpOnResolvedChannels(client, { loads: false });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    await vi.waitFor(() => expect(jumpToMessage).toHaveBeenCalledTimes(1));
    await act(() => Promise.resolve());
    expect(ingest).not.toHaveBeenCalled();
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

  it("stores no channel to look up the selected state of a channel it doesn't hold", async () => {
    const { client } = await setupWithoutChannels();
    const channelResult = channelResultOf(groupChannelData());
    mockIsChannelActive.mockImplementation((cid) => cid === channelResult.cid);
    renderRow({
      client,
      row: <SearchSectionMessageItem item={messageIn(channelResult)} />,
    });

    expect(screen.getByRole('option')).not.toHaveAttribute('aria-selected');
    expect(storedChannelCount(client)).toBe(0);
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
      channel: resultOf(channel),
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
    renderRow({ client, row: <SearchSectionChannelItem item={resultOf(channel)} /> });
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

  it('shows "Couldn\'t open" on the current user\'s own row when the server refuses the channel', async () => {
    const { client } = await setup();
    const lookUp = vi.spyOn(client, 'queryMembers').mockRejectedValue({ code: 16 });
    vi.spyOn(client, 'getOrCreateDistinctChannel').mockRejectedValue(
      new Error('specify at least 2 members'),
    );
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionUserItem item={me} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });

    await expectCouldNotOpen(client, 'SearchSectionUserItem');
    expect(lookUp).not.toHaveBeenCalled();
  });

  it('looks the direct chat up again from "Try again" after a failed lookup, creating nothing', async () => {
    const { client } = await setup();
    const lookUp = vi
      .spyOn(client, 'queryMembers')
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValue({ code: 16 });
    const create = vi.spyOn(client, 'getOrCreateDistinctChannel');
    vi.spyOn(client.notifications, 'addError');
    renderRow({ client, row: <SearchSectionUserItem item={mateo} /> });

    await act(() => {
      fireEvent.click(screen.getByRole('option'));
    });
    await expectCouldNotOpen(client, 'SearchSectionUserItem');
    expect(mockOpenChannel).not.toHaveBeenCalled();
    await tryAgain(client);

    expect(lookUp).toHaveBeenCalledTimes(2);
    expect(mockOpenChannel).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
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
          <SearchSectionChannelItem item={resultOf(group)} />
          <SearchSectionChannelItem item={resultOf(direct)} />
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
    renderRow({ client, row: <SearchSectionChannelItem item={resultOf(channel)} /> });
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
      row: <SearchSectionChannelItem item={resultOf(channel)} />,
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
      row: <SearchSectionChannelItem item={resultOf(channel)} />,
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
      row: <SearchSectionChannelItem item={resultOf(channel)} />,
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
          <SearchSectionChannelItem item={resultOf(direct)} />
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
