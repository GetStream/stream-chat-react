import React, { useRef } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  BaseSearchSource,
  getSearchStatus,
  SearchController,
  UnifiedSearchError,
} from 'stream-chat';
import type { QueryReturnValue, SearchSourceOptions, StreamChat } from 'stream-chat';

import { Chat } from '../../Chat';
import { ChannelNavigation } from '../../ChannelList/ChannelNavigation';
import { Search } from '../Search';
import { SearchSections } from '../SearchSections';
import type { SearchSectionsProps } from '../SearchSections';
import { WithComponents } from '../../../context/WithComponents';
import {
  useActivePanelNavigationEntry,
  usePanelNavigationControl,
} from '../../../context/PanelNavigationContext';
import { getTestClientWithUser } from '../../../mock-builders';
import { axe } from '../../../../axe-helper';

type Item = { cid?: string; id: string; name: string };

/** A search source whose pages the test hands out, one `query` call at a time. */
class TestSource extends BaseSearchSource<Item> {
  readonly type: string;
  queryFn = vi.fn<(searchQuery: string) => Promise<QueryReturnValue<Item>>>();

  constructor(type: string, options: SearchSourceOptions = {}) {
    super({ debounceMs: 0, pageSize: 4, ...options });
    this.type = type;
  }

  protected query(searchQuery: string) {
    return this.queryFn(searchQuery);
  }

  protected filterQueryResults(items: Item[]) {
    return items;
  }

  // As UnifiedSearch's sections do: an `unsupported` section can't be searched, so it is hidden.
  isUnavailableError(error: Error) {
    return error instanceof UnifiedSearchError && error.code === 'unsupported';
  }
}

/**
 * Gives a test source UnifiedSearch's retry rule: a section code a new query can fix is retryable,
 * any other section code is final, and a whole-request failure is retryable.
 */
const RETRYABLE_SECTION_CODES = [
  'backend_timeout',
  'backend_unavailable',
  'not_returned',
];
const applyUnifiedSearchRetryRule = (source: TestSource) =>
  vi
    .spyOn(source, 'isRetryableError')
    .mockImplementation((error) =>
      error instanceof UnifiedSearchError
        ? RETRYABLE_SECTION_CODES.includes(error.code)
        : true,
    );

const itemsOf = (type: string, count: number, from = 0): Item[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${type}-${from + index}`,
    name: `${type} ${from + index}`,
  }));

const page = (items: Item[], next: string | null = null): QueryReturnValue<Item> => ({
  items,
  next,
});

const Row = ({ item }: { item: Item }) => (
  <button aria-selected={false} role='option' type='button'>
    {item.name}
  </button>
);

const rows = { channels: Row, messages: Row, users: Row };

const setup = async ({
  sources = [new TestSource('users'), new TestSource('channels')],
}: { sources?: TestSource[] } = {}) => {
  const client = await getTestClientWithUser({ id: 'me' });
  const searchController = new SearchController({
    client,
    config: { keepSingleActiveSource: false },
    sources,
  });
  return { client, searchController, sources };
};

const renderSearch = ({
  client,
  props = { sectionItemComponents: rows },
  searchController,
}: {
  client: StreamChat;
  props?: SearchSectionsProps;
  searchController: SearchController;
}) => {
  const Results = () => <SearchSections {...props} />;
  return render(
    <Chat client={client} searchController={searchController}>
      <WithComponents overrides={{ SearchResults: Results }}>
        <ChannelNavigation />
      </WithComponents>
    </Chat>,
  );
};

const getField = () => screen.getByRole('textbox', { name: 'Search' });

/** The title `ChannelNavigation`'s header shows. */
const getHeaderTitle = () =>
  document.querySelector('.str-chat__channel-list__header__title') as HTMLElement;

const type = async (text: string) => {
  await act(async () => {
    fireEvent.change(getField(), { target: { value: text } });
    await Promise.resolve();
  });
};

/** Waits until every source settled its query. */
const settle = async (sources: TestSource[]) => {
  await vi.waitFor(() => {
    sources.forEach((source) => {
      expect(source.isLoading).toBe(false);
      expect(source.state.getLatestValue().isQueryScheduled).toBeFalsy();
    });
  });
  await act(async () => {
    await Promise.resolve();
  });
};

const getSection = (title: string) =>
  screen.getByRole('heading', { name: title }).closest('section') as HTMLElement;

describe('SearchSections', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders no results area while search is closed, and keeps "Chats"', async () => {
    const { client, searchController } = await setup();

    renderSearch({ client, searchController });

    expect(
      screen.queryByRole('region', { name: 'Search results' }),
    ).not.toBeInTheDocument();
    expect(getHeaderTitle()).toHaveTextContent('Chats');
  });

  it('opens with the header in place of "Chats", the hint, and focus in the field', async () => {
    const { client, searchController } = await setup();
    renderSearch({ client, searchController });

    act(() => searchController.activate());

    expect(screen.queryByText('Chats')).not.toBeInTheDocument();
    expect(getHeaderTitle()).toHaveTextContent('Search');
    // "Search" has no back action.
    expect(screen.queryByRole('button', { name: /Back/ })).not.toBeInTheDocument();
    const hint = screen.getByText('Start typing to search');
    expect(getField()).toHaveFocus();
    expect(getField()).toHaveAttribute('aria-describedby', hint.id);
  });

  it('shows a section per source, in order, with its first 3 rows and "See all" when it has more', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
    channels.queryFn.mockResolvedValue(page(itemsOf('channels', 2)));
    const { container } = renderSearch({ client, searchController });
    act(() => searchController.activate());

    await type('te');
    await settle(sources);

    const headings = screen.getAllByRole('heading').map((heading) => heading.textContent);
    expect(headings).toEqual(['People', 'Channels']);
    const people = getSection('People');
    expect(within(people).getAllByRole('option')).toHaveLength(3);
    expect(within(people).getByRole('listbox')).toHaveAccessibleName('People');
    expect(within(people).getByRole('button', { name: 'See all people' })).toBeVisible();
    const channelSection = getSection('Channels');
    expect(within(channelSection).getAllByRole('option')).toHaveLength(2);
    expect(
      within(channelSection).queryByRole('button', { name: /See all/ }),
    ).not.toBeInTheDocument();
    expect(getField()).not.toHaveAttribute('aria-describedby');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('hides a section that found nothing, and says no results when none found any', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValue(page(itemsOf('users', 1)));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());

    await type('te');
    await settle(sources);
    expect(screen.getByRole('heading', { name: 'People' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Channels' })).not.toBeInTheDocument();

    users.queryFn.mockResolvedValue(page([]));
    await type('tex');
    await settle(sources);
    expect(screen.getByText('No results for "tex"')).toBeInTheDocument();
  });

  it("shows a failed section's notice beside the others, and its retry moves focus to its first row", async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValue(page(itemsOf('users', 2)));
    channels.queryFn.mockRejectedValueOnce(new Error('timeout'));
    renderSearch({ client, searchController });
    act(() => searchController.activate());

    await type('te');
    await settle(sources);

    const channelSection = getSection('Channels');
    expect(channelSection).toHaveTextContent("Couldn't load channels");
    expect(channelSection).toHaveTextContent('Your other results are still available.');
    expect(within(getSection('People')).getAllByRole('option')).toHaveLength(2);

    channels.queryFn.mockResolvedValue(page(itemsOf('channels', 2)));
    const retry = within(channelSection).getByRole('button', {
      name: 'Try again: channels',
    });
    retry.focus();
    await act(async () => {
      fireEvent.click(retry);
      await Promise.resolve();
    });
    await settle(sources);

    await vi.waitFor(() =>
      expect(within(getSection('Channels')).getAllByRole('option')[0]).toHaveFocus(),
    );
    expect(channels.queryFn).toHaveBeenCalledTimes(2);
  });

  it('shows a failed search once every section failed, and retries each failed source once', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockRejectedValueOnce(new Error('timeout'));
    channels.queryFn.mockRejectedValueOnce(new Error('timeout'));
    renderSearch({ client, searchController });
    act(() => searchController.activate());

    await type('te');
    await settle(sources);

    const statusTitle = { selector: '.str-chat__search-status-message__title' };
    expect(screen.getByText("Couldn't load results", statusTitle)).toBeInTheDocument();
    users.queryFn.mockResolvedValue(page(itemsOf('users', 1)));
    channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });
    await settle(sources);

    expect(
      screen.queryByText("Couldn't load results", statusTitle),
    ).not.toBeInTheDocument();
    expect(users.queryFn).toHaveBeenCalledTimes(2);
    expect(channels.queryFn).toHaveBeenCalledTimes(2);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('opens "See all" with every row and the back button, and back returns focus to "See all"', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
    channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);

    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    const back = await screen.findByRole('button', { name: 'Back to all results' });
    await vi.waitFor(() => expect(back).toHaveFocus());
    expect(getHeaderTitle()).toHaveTextContent('People');
    expect(
      document.querySelector('.str-chat__search-section__back-row'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Channels' })).not.toBeInTheDocument();
    const listbox = screen.getByRole('listbox', { name: 'People' });
    expect(within(listbox).getAllByRole('option')).toHaveLength(4);
    expect(screen.getByText('All results loaded')).toBeInTheDocument();

    fireEvent.click(back);

    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'See all people' })).toHaveFocus(),
    );
    expect(getHeaderTitle()).toHaveTextContent('Search');
    expect(
      screen.queryByRole('button', { name: 'Back to all results' }),
    ).not.toBeInTheDocument();
  });

  it('reports a failed next page in "See all" as a search snackbar, removed when the section closes', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);
    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    users.queryFn.mockRejectedValueOnce(new Error('timeout'));
    await act(async () => {
      await users.search();
    });

    await vi.waitFor(() =>
      expect(client.notifications.notifications).toEqual([
        expect.objectContaining({
          message: 'Error loading more',
          severity: 'error',
          tags: expect.arrayContaining(['target:search']),
        }),
      ]),
    );
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(4);

    fireEvent.click(await screen.findByRole('button', { name: 'Back to all results' }));

    await vi.waitFor(() => expect(client.notifications.notifications).toEqual([]));
  });

  it("doesn't send a load-more asked for before a failed next page was reported", async () => {
    const users = new TestSource('users', { debounceMs: 50 });
    const { client, searchController, sources } = await setup({
      sources: [users, new TestSource('channels')],
    });
    const [, channels] = sources;
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);
    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    let failPage: (error: Error) => void = () => undefined;
    users.queryFn.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          failPage = reject;
        }),
    );
    users.queryFn.mockResolvedValue(page(itemsOf('users', 4, 4)));
    let pageLoad: Promise<void> | undefined;
    act(() => {
      pageLoad = users.executeQuery();
    });
    // The end of the list asks for the next page while one loads: it waits out the debounce.
    act(() => {
      void users.search();
    });
    await act(async () => {
      failPage(new Error('offline'));
      await pageLoad;
    });
    await vi.waitFor(() =>
      expect(client.notifications.notifications).toEqual([
        expect.objectContaining({ message: 'Error loading more' }),
      ]),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));

    // The first page and the failed one; the waiting load-more didn't go out.
    expect(users.queryFn).toHaveBeenCalledTimes(2);
  });

  it('loads the next page when the user closes the snackbar at the end of the list', async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);
    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    users.queryFn.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await users.search();
    });
    await vi.waitFor(() =>
      expect(client.notifications.notifications).toEqual([
        expect.objectContaining({ message: 'Error loading more' }),
      ]),
    );

    // jsdom lays nothing out: the list has no height, so its end is in view, as in a list too
    // short to scroll.
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4, 4)));
    act(() => client.notifications.remove(client.notifications.notifications[0].id));

    await vi.waitFor(() =>
      expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(8),
    );
    expect(users.queryFn).toHaveBeenCalledTimes(3);
  });

  it("doesn't load again when a newer search snackbar replaces its own", async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);
    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    users.queryFn.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await users.search();
    });
    await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));
    const [loadMoreFailed] = client.notifications.notifications;

    // A row's "Couldn't open" arrives, and the search panel's list swaps it in: it removes the
    // older snackbar. That is no close by the user.
    act(() => {
      client.notifications.add({
        message: "Couldn't open",
        options: { duration: 0, severity: 'error', tags: ['target:search'] },
        origin: { emitter: 'SearchSectionChannelItem' },
      });
    });
    act(() => client.notifications.remove(loadMoreFailed.id));
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));

    expect(users.queryFn).toHaveBeenCalledTimes(2);
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({ message: "Couldn't open" }),
    ]);

    // Closing "Couldn't open", or its "Try again", doesn't load the failed page either.
    act(() => client.notifications.remove(client.notifications.notifications[0].id));
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(users.queryFn).toHaveBeenCalledTimes(2);
  });

  it("doesn't load again when the section removes its own snackbar", async () => {
    const { client, searchController, sources } = await setup();
    const [users, channels] = sources;
    users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
    channels.queryFn.mockResolvedValue(page([]));
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);
    fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

    users.queryFn.mockRejectedValueOnce(new Error('offline'));
    await act(async () => {
      await users.search();
    });
    await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));

    // Closing "See all" removes the snackbar: that is no request for the next page.
    fireEvent.click(await screen.findByRole('button', { name: 'Back to all results' }));
    await vi.waitFor(() => expect(client.notifications.notifications).toEqual([]));
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));

    expect(users.queryFn).toHaveBeenCalledTimes(2);
  });

  it('keys rows by their cid and id, so messages of one channel stay distinct', async () => {
    const { client, searchController, sources } = await setup({
      sources: [new TestSource('messages')],
    });
    const [messages] = sources;
    messages.queryFn.mockResolvedValue(
      page([
        { cid: 'messaging:test3', id: 'message-1', name: 'first' },
        { cid: 'messaging:test3', id: 'message-2', name: 'second' },
      ]),
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderSearch({ client, searchController });
    act(() => searchController.activate());
    await type('te');
    await settle(sources);

    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(
      consoleError.mock.calls.some((args) =>
        args.some((arg) => String(arg).includes('same key')),
      ),
    ).toBe(false);
  });

  it('stops the text at the smallest limit of the sources and says so', async () => {
    const sources = [
      new TestSource('users', { maxQueryLength: 5 }),
      new TestSource('channels', { maxQueryLength: 8 }),
    ];
    const { client, searchController } = await setup({ sources });
    sources.forEach((source) => source.queryFn.mockResolvedValue(page([])));
    renderSearch({ client, searchController });
    act(() => searchController.activate());

    await type('abcdefgh');
    await settle(sources);

    expect(sources[0].queryFn).toHaveBeenLastCalledWith('abcde');
    expect(
      screen.getByText('Searches can be up to 5 characters').closest('[role]'),
    ).toHaveAttribute('role', 'status');
  });

  it('warns when the controller keeps one source active, or a source has no row', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const sources = [new TestSource('users'), new TestSource('places')];
    const client = await getTestClientWithUser({ id: 'me' });
    const searchController = new SearchController({ client, sources });

    renderSearch({ client, searchController });

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('keepSingleActiveSource: false'),
    );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"places"'));
  });

  describe('edge cases', () => {
    it("doesn't move focus after a section retry that failed again", async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 1)));
      channels.queryFn.mockRejectedValue(new Error('timeout'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      const retry = within(getSection('Channels')).getByRole('button', {
        name: 'Try again: channels',
      });
      retry.focus();
      await act(async () => {
        fireEvent.click(retry);
        await Promise.resolve();
      });
      await settle(sources);
      getField().focus();

      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 2)));
      await type('tex');
      await settle(sources);

      expect(within(getSection('Channels')).getAllByRole('option')).toHaveLength(2);
      expect(getField()).toHaveFocus();
    });

    it("doesn't move focus after a whole-search retry that failed again", async () => {
      const { client, searchController, sources } = await setup();
      sources.forEach((source) => source.queryFn.mockRejectedValue(new Error('timeout')));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      const retry = screen.getByRole('button', { name: 'Try again' });
      retry.focus();
      await act(async () => {
        fireEvent.click(retry);
        await Promise.resolve();
      });
      await settle(sources);
      getField().focus();

      sources.forEach((source) =>
        source.queryFn.mockResolvedValue(page(itemsOf(source.type, 1))),
      );
      await type('tex');
      await settle(sources);

      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(getField()).toHaveFocus();
    });

    it('does not report an old next-page failure again while a new text waits for its query', async () => {
      const sources = [new TestSource('users', { debounceMs: 50 })];
      const { client, searchController } = await setup({ sources });
      const [users] = sources;
      users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      users.queryFn.mockRejectedValueOnce(new Error('timeout'));
      await act(async () => {
        await users.executeQuery();
      });
      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));
      const add = vi.spyOn(client.notifications, 'add');

      users.queryFn.mockResolvedValue(page(itemsOf('users', 2)));
      await type('tex');
      await type('texy');

      expect(add).not.toHaveBeenCalled();
      await settle(sources);
      expect(client.notifications.notifications).toEqual([]);
    });

    it("doesn't search again when a key at the limit cuts back to the same text", async () => {
      const sources = [new TestSource('users', { maxQueryLength: 5 })];
      const { client, searchController } = await setup({ sources });
      sources[0].queryFn.mockResolvedValue(page(itemsOf('users', 1)));
      renderSearch({ client, searchController });
      act(() => searchController.activate());

      await type('abcde');
      await settle(sources);
      await type('abcdef');
      await settle(sources);

      expect(sources[0].queryFn).toHaveBeenCalledTimes(1);
    });

    it('retries only failed sources, not unavailable ones, in a whole-search retry', async () => {
      const sources = [new TestSource('users'), new TestSource('channels')];
      // A 200 whose section says `unsupported`: final, as UnifiedSearch's sections rule it, so the
      // section is unavailable, not failed.
      vi.spyOn(sources[1], 'isRetryableError').mockReturnValue(false);
      const { client, searchController } = await setup({ sources });
      sources[0].queryFn.mockRejectedValueOnce(new Error('timeout'));
      sources[1].queryFn.mockRejectedValueOnce(new UnifiedSearchError('unsupported'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      sources[0].queryFn.mockResolvedValue(page(itemsOf('users', 1)));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        await Promise.resolve();
      });
      await settle(sources);

      expect(sources[0].queryFn).toHaveBeenCalledTimes(2);
      expect(sources[1].queryFn).toHaveBeenCalledTimes(1);
    });

    it('says and announces no results, not a failed search, when every section is unsupported', async () => {
      const sources = [new TestSource('users'), new TestSource('channels')];
      // A 200 whose every section says `unsupported`: final, so each section is unavailable.
      sources.forEach((source) => {
        vi.spyOn(source, 'isRetryableError').mockReturnValue(false);
        source.queryFn.mockRejectedValue(new UnifiedSearchError('unsupported'));
      });
      const { client, searchController } = await setup({ sources });
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      expect(screen.getByText('No results for "te"')).toBeInTheDocument();
      expect(screen.queryByText("Couldn't load results")).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      await vi.waitFor(
        () =>
          expect(
            screen.getByTestId('str-chat__aria-live-region--polite'),
          ).toHaveTextContent('No search results found'),
        { timeout: 3000 },
      );
    });
    it('shows "Try again" on a failed search even when its failure is final, and retries it', async () => {
      const sources = [new TestSource('users'), new TestSource('channels')];
      // A whole-request 403 from a source that calls it final: the text asks to try again, so the
      // button is there whatever `retryable` says.
      sources.forEach((source) => {
        vi.spyOn(source, 'isRetryableError').mockReturnValue(false);
        source.queryFn.mockRejectedValueOnce(
          Object.assign(new Error('forbidden'), { status: 403 }),
        );
      });
      const { client, searchController } = await setup({ sources });
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      expect(getSearchStatus(searchController)).toMatchObject({
        retryable: false,
        status: 'failed',
      });

      expect(
        screen.getByText("Couldn't load results", {
          selector: '.str-chat__search-status-message__title',
        }),
      ).toBeInTheDocument();
      expect(screen.queryByText('No results for "te"')).not.toBeInTheDocument();

      sources.forEach((source) =>
        source.queryFn.mockResolvedValue(page(itemsOf(source.type, 1))),
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        await Promise.resolve();
      });
      await settle(sources);

      expect(sources[0].queryFn).toHaveBeenCalledTimes(2);
      expect(sources[1].queryFn).toHaveBeenCalledTimes(2);
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('shows a section\'s internal_error notice without "Try again", beside the other sections', async () => {
      const sources = [new TestSource('users'), new TestSource('channels')];
      sources.forEach(applyUnifiedSearchRetryRule);
      const { client, searchController } = await setup({ sources });
      sources[0].queryFn.mockResolvedValue(page(itemsOf('users', 2)));
      sources[1].queryFn.mockRejectedValue(new UnifiedSearchError('internal_error'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      const channelSection = getSection('Channels');
      expect(channelSection).toHaveTextContent("Couldn't load channels");
      expect(within(channelSection).queryByRole('button')).not.toBeInTheDocument();
      expect(within(getSection('People')).getAllByRole('option')).toHaveLength(2);
    });

    it('shows a failed search with "Try again", not no results, when every section has an internal_error', async () => {
      const sources = [new TestSource('users'), new TestSource('channels')];
      sources.forEach((source) => {
        applyUnifiedSearchRetryRule(source);
        source.queryFn.mockRejectedValue(new UnifiedSearchError('internal_error'));
      });
      const { client, searchController } = await setup({ sources });
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      expect(
        screen.getByText("Couldn't load results", {
          selector: '.str-chat__search-status-message__title',
        }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      expect(screen.queryByText('No results for "te"')).not.toBeInTheDocument();
    });
  });

  describe('more edge cases', () => {
    const deferred = <T,>() => {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, reject, resolve };
    };

    it('leaves focus in the field when a section retry settles after a new text', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 1)));
      channels.queryFn.mockRejectedValueOnce(new Error('timeout'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      const pendingRetry = deferred<QueryReturnValue<Item>>();
      channels.queryFn.mockReturnValueOnce(pendingRetry.promise);
      const retry = within(getSection('Channels')).getByRole('button', {
        name: 'Try again: channels',
      });
      retry.focus();
      await act(async () => {
        fireEvent.click(retry);
        await Promise.resolve();
      });

      getField().focus();
      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 2)));
      await type('tex');
      await settle(sources);
      await act(async () => {
        pendingRetry.reject(new Error('aborted'));
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(within(getSection('Channels')).getAllByRole('option')).toHaveLength(2);
      expect(getField()).toHaveFocus();
    });

    it('leaves focus in the field when a whole-search retry settles after a new text', async () => {
      const { client, searchController, sources } = await setup();
      sources.forEach((source) =>
        source.queryFn.mockRejectedValueOnce(new Error('timeout')),
      );
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      const pending = sources.map(() => deferred<QueryReturnValue<Item>>());
      sources.forEach((source, index) =>
        source.queryFn.mockReturnValueOnce(pending[index].promise),
      );
      const retry = screen.getByRole('button', { name: 'Try again' });
      retry.focus();
      await act(async () => {
        fireEvent.click(retry);
        await Promise.resolve();
      });
      getField().focus();
      sources.forEach((source) =>
        source.queryFn.mockResolvedValue(page(itemsOf(source.type, 1))),
      );
      await type('tex');
      await settle(sources);
      await act(async () => {
        pending.forEach((request) => request.reject(new Error('aborted')));
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(getField()).toHaveFocus();
    });

    it('renders the query-limit status region, empty, while search is closed', async () => {
      const { client, searchController } = await setup();
      const { container } = renderSearch({ client, searchController });

      const region = container.querySelector('.str-chat__search-sections__query-limit');
      expect(region).toHaveAttribute('role', 'status');
      expect(region).toBeEmptyDOMElement();
    });

    it('does not report the same next-page failure again when "See all" reopens', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
      channels.queryFn.mockResolvedValue(page([]));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      users.queryFn.mockRejectedValueOnce(new Error('timeout'));
      await act(async () => {
        await users.search();
      });
      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));
      fireEvent.click(await screen.findByRole('button', { name: 'Back to all results' }));
      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(0));
      const add = vi.spyOn(client.notifications, 'add');

      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });

      expect(add).not.toHaveBeenCalled();
    });

    it('offers no "Try again" in the snackbar when no next page is left', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValueOnce(page(itemsOf('users', 4), 'next'));
      channels.queryFn.mockResolvedValue(page([]));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      users.queryFn.mockRejectedValueOnce(new Error('timeout'));
      await act(async () => {
        await users.search();
      });
      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));
      const [reported] = client.notifications.notifications;
      expect(reported.actions).toHaveLength(1);
      fireEvent.click(await screen.findByRole('button', { name: 'Back to all results' }));
      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(0));

      // A later failure with nothing left to load is final.
      act(() => {
        users.state.partialNext({ hasNext: false, lastQueryError: new Error('timeout') });
      });
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));

      await vi.waitFor(() => expect(client.notifications.notifications).toHaveLength(1));
      expect(client.notifications.notifications[0].actions ?? []).toHaveLength(0);
    });

    it('shows its own back row in "See all" outside a panel, and the arrow keys leave it alone', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
      const Results = () => <SearchSections sectionItemComponents={rows} />;
      render(
        <Chat client={client} searchController={searchController}>
          <WithComponents overrides={{ SearchResults: Results }}>
            <Search />
          </WithComponents>
        </Chat>,
      );
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      const back = screen.getByRole('button', { name: 'Back to all results' });
      await vi.waitFor(() => expect(back).toHaveFocus());
      expect(back.closest('.str-chat__search-section__back-row')).toHaveTextContent(
        'People',
      );

      fireEvent.keyDown(back, { key: 'ArrowDown' });
      expect(back).toHaveFocus();

      fireEvent.click(back);
      await vi.waitFor(() =>
        expect(screen.getByRole('button', { name: 'See all people' })).toHaveFocus(),
      );
      expect(
        document.querySelector('.str-chat__search-section__back-row'),
      ).not.toBeInTheDocument();
    });

    it("keeps search open when focus leaves the field for the header's back button", async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
      const Results = () => <SearchSections sectionItemComponents={rows} />;
      const SearchExitingOnBlur = () => <Search exitSearchOnInputBlur />;
      render(
        <Chat client={client} searchController={searchController}>
          <WithComponents
            overrides={{ Search: SearchExitingOnBlur, SearchResults: Results }}
          >
            <ChannelNavigation />
          </WithComponents>
        </Chat>,
      );
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      const back = await screen.findByRole('button', { name: 'Back to all results' });

      // Focus moves to the button (Tab, or a click that focuses it).
      fireEvent.blur(getField(), { relatedTarget: back });
      expect(searchController.state.getLatestValue().isActive).toBe(true);
      // A click that doesn't focus the button (Safari).
      fireEvent.pointerDown(back);
      fireEvent.blur(getField(), { relatedTarget: null });
      expect(searchController.state.getLatestValue().isActive).toBe(true);

      fireEvent.click(back);
      await vi.waitFor(() =>
        expect(screen.getByRole('button', { name: 'See all people' })).toHaveFocus(),
      );
    });

    it("keeps search open for an app's own registered back button, and closes it for an unregistered control", async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
      const Results = () => <SearchSections sectionItemComponents={rows} />;
      const SearchExitingOnBlur = () => <Search exitSearchOnInputBlur />;
      // An app's header with its own back button, registered, and a sidebar toggle, not registered.
      const AppBackButton = () => {
        const ref = useRef<HTMLButtonElement | null>(null);
        usePanelNavigationControl(ref);
        const entry = useActivePanelNavigationEntry();
        return (
          <button onClick={() => entry?.onBack?.()} ref={ref} type='button'>
            App back
          </button>
        );
      };
      const AppHeader = () => (
        <div>
          <AppBackButton />
          <button type='button'>Toggle sidebar</button>
        </div>
      );
      render(
        <Chat client={client} searchController={searchController}>
          <WithComponents
            overrides={{
              ChannelListHeader: AppHeader,
              Search: SearchExitingOnBlur,
              SearchResults: Results,
            }}
          >
            <ChannelNavigation />
          </WithComponents>
        </Chat>,
      );
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      fireEvent.click(screen.getByRole('button', { name: 'See all people' }));
      const back = screen.getByRole('button', { name: 'App back' });

      fireEvent.blur(getField(), { relatedTarget: back });
      expect(searchController.state.getLatestValue().isActive).toBe(true);
      fireEvent.pointerDown(back);
      fireEvent.blur(getField(), { relatedTarget: null });
      expect(searchController.state.getLatestValue().isActive).toBe(true);

      act(() => {
        fireEvent.blur(getField(), {
          relatedTarget: screen.getByRole('button', { name: 'Toggle sidebar' }),
        });
      });
      expect(searchController.state.getLatestValue().isActive).toBe(false);
    });

    it('moves focus into the section when the header shows no back button', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 4)));
      channels.queryFn.mockResolvedValue(page(itemsOf('channels', 1)));
      const Results = () => <SearchSections sectionItemComponents={rows} />;
      // An app's header that ignores the props `ChannelNavigation` passes.
      const AppHeader = () => <div className='app-header'>App</div>;
      render(
        <Chat client={client} searchController={searchController}>
          <WithComponents
            overrides={{ ChannelListHeader: AppHeader, SearchResults: Results }}
          >
            <ChannelNavigation />
          </WithComponents>
        </Chat>,
      );
      act(() => searchController.activate());
      await type('te');
      await settle(sources);
      const seeAll = screen.getByRole('button', { name: 'See all people' });
      seeAll.focus();

      fireEvent.click(seeAll);

      const listbox = screen.getByRole('listbox', { name: 'People' });
      await vi.waitFor(() =>
        expect(within(listbox).getAllByRole('option')[0]).toHaveFocus(),
      );
      expect(screen.queryByRole('button', { name: /Back/ })).not.toBeInTheDocument();
    });

    it('moves focus to the field when a section retry ends the search with no results', async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page([]));
      channels.queryFn.mockRejectedValueOnce(new Error('timeout'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      channels.queryFn.mockResolvedValueOnce(page([]));
      const retry = within(getSection('Channels')).getByRole('button', {
        name: 'Try again: channels',
      });
      retry.focus();
      await act(async () => {
        fireEvent.click(retry);
        await Promise.resolve();
      });
      await settle(sources);

      await vi.waitFor(() => expect(getField()).toHaveFocus());
    });

    it("moves focus after a retry clicked where the click doesn't focus the button", async () => {
      const { client, searchController, sources } = await setup();
      const [users, channels] = sources;
      users.queryFn.mockResolvedValue(page(itemsOf('users', 1)));
      channels.queryFn.mockRejectedValueOnce(new Error('timeout'));
      renderSearch({ client, searchController });
      act(() => searchController.activate());
      await type('te');
      await settle(sources);

      channels.queryFn.mockResolvedValueOnce(page(itemsOf('channels', 2)));
      // Safari leaves focus on the page body when a button is clicked.
      (document.activeElement as HTMLElement | null)?.blur();
      await act(async () => {
        fireEvent.click(
          within(getSection('Channels')).getByRole('button', {
            name: 'Try again: channels',
          }),
        );
        await Promise.resolve();
      });
      await settle(sources);

      await vi.waitFor(() =>
        expect(within(getSection('Channels')).getAllByRole('option')[0]).toHaveFocus(),
      );
    });
  });
});
