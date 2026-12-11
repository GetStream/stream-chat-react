import React, { useEffect } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  SCHEDULED_MESSAGE_FAILURE_REASON,
  SCHEDULED_MESSAGE_STATUS,
  ScheduledMessagePaginator,
  ScheduledMessagesView,
} from 'stream-chat';
import type { PaginatorState, ScheduledMessageResponse, StreamChat } from 'stream-chat';

import { axe } from '../../../../axe-helper';
import {
  ChatProvider,
  DialogManagerProvider,
  TranslationProvider,
  useChatContext,
} from '../../../context';
import { WithComponents } from '../../../context/WithComponents';
import { Streami18n } from '../../../i18n';
import {
  convertDateToTimestamp,
  generateChannel,
  generateMember,
  generatePoll,
  generateScheduledMessage,
  generateScheduledMessageChannel,
  generateUser,
  getScheduledMessagesPaginator,
  getTestClientWithUser,
  hydrateScheduledMessages,
  initClientWithChannels,
  mockChatContext,
} from '../../../mock-builders';
import type { ScheduledMessageSearchFilter } from '../hooks';
import { useScheduledMessagesSearch } from '../hooks';
import { getChannelByCid } from '../utils';
import type { ScheduledMessageListProps } from '../ScheduledMessageList';
import { ScheduledMessageList } from '../ScheduledMessageList';
import type { ScheduledMessageItemProps } from '../ScheduledMessageItem';

type OpenInComposer = NonNullable<ScheduledMessageItemProps['openInComposer']>;

const cid = 'messaging:general';

const WEDNESDAY_MORNING = new Date(2026, 9, 28, 10, 30);

const atLocalTime = (day: number, hour: number) =>
  convertDateToTimestamp(new Date(2026, 9, day, hour, 0));

type RenderListOptions = {
  client?: StreamChat;
  components?: Parameters<typeof WithComponents>[0]['overrides'];
  openInComposer?: OpenInComposer;
  filter?: ScheduledMessageSearchFilter;
  listProps?: Partial<ScheduledMessageListProps>;
  scheduledMessages?: ScheduledMessageResponse[];
  searchQuery?: string;
  hasChannelQueryList?: boolean;
};

/** The list as the dialog renders it: searched with `useScheduledMessagesSearch`. */
const SearchedList = ({
  filter,
  listProps,
  openInComposer,
  searchQuery = '',
}: Pick<
  RenderListOptions,
  'filter' | 'listProps' | 'openInComposer' | 'searchQuery'
>) => {
  const { client } = useChatContext();
  const { filter: searchFilter, setSearchQuery } = useScheduledMessagesSearch({ filter });
  useEffect(() => setSearchQuery(searchQuery), [searchQuery, setSearchQuery]);
  return (
    <ScheduledMessageList
      filter={searchFilter}
      openInComposer={openInComposer}
      scheduledMessages={getChannelByCid(client, cid).scheduledMessages}
      {...listProps}
    />
  );
};

const renderList = async ({
  client: clientArg,
  components = {},
  filter,
  hasChannelQueryList = true,
  listProps,
  openInComposer,
  scheduledMessages = [],
  searchQuery,
}: RenderListOptions = {}) => {
  const client = clientArg ?? (await getTestClientWithUser({ id: 'user-id' }));
  if (hasChannelQueryList) hydrateScheduledMessages(client, cid, scheduledMessages);

  const { t, tDateTimeParser } = await new Streami18n({ language: 'en' }).init();

  const view = render(
    <WithComponents overrides={components}>
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={{ t, tDateTimeParser, userLanguage: 'en' }}>
          <DialogManagerProvider id='scheduled-message-list-test-dialog-manager'>
            <SearchedList
              filter={filter}
              listProps={listProps}
              openInComposer={openInComposer}
              searchQuery={searchQuery}
            />
          </DialogManagerProvider>
        </TranslationProvider>
      </ChatProvider>
    </WithComponents>,
  );

  return { ...view, client };
};

const getListedTexts = () =>
  screen
    .getAllByTestId('scheduled-message-item')
    .map(
      (item) => item.querySelector('.str-chat__summarized-message-preview')?.textContent,
    );

const getRowChannelName = () =>
  screen
    .getByTestId('scheduled-message-item')
    .querySelector('.str-chat__scheduled-message-item__channel-name')?.textContent;

const getRowAvatar = () => {
  const avatar = screen
    .getByTestId('scheduled-message-item')
    .querySelector('.str-chat__avatar, .str-chat__avatar-group');
  return {
    icon: avatar?.querySelector('.str-chat__icon--users')
      ? 'users'
      : avatar?.querySelector('.str-chat__icon--user')
        ? 'user'
        : undefined,
    initials:
      avatar?.querySelector('.str-chat__avatar-initials')?.textContent ?? undefined,
  };
};

const getRowImageSources = () =>
  Array.from(
    screen.getByTestId('scheduled-message-item').querySelectorAll('img'),
    (image) => image.getAttribute('src'),
  );

const currentUser = generateUser({ id: 'user-id', name: 'Me' });
const sara = generateUser({ id: 'sara', image: 'sara.png', name: 'Sara Lee' });
const ana = generateUser({ id: 'ana', image: 'ana.png', name: 'Ana Kovač' });
const marko = generateUser({ id: 'marko', image: 'marko.png', name: 'Marko Petrov' });

const inChannel = (channel: ScheduledMessageResponse['channel']) =>
  generateScheduledMessage({ channel, cid });

const getPaginator = (client: StreamChat) => getScheduledMessagesPaginator(client, cid);

const setPaginatorState = (
  client: StreamChat,
  state: Partial<PaginatorState<ScheduledMessageResponse>>,
) => act(() => getPaginator(client).state.partialNext(state));

const setNextCursor = (client: StreamChat) =>
  setPaginatorState(client, { hasMoreTail: true });

describe('ScheduledMessageList', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(WEDNESDAY_MORNING);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('in a channel that takes no scheduled messages', () => {
    const setCapabilities = (
      client: StreamChat,
      ownCapabilities: string[],
      frozen = false,
    ) =>
      act(() => {
        const channel = client.channel('messaging', 'general');
        channel.data = { ...channel.data, frozen, own_capabilities: ownCapabilities };
      });

    it('says a frozen channel will not send them', async () => {
      const { client } = await renderList({
        scheduledMessages: [generateScheduledMessage({ cid })],
      });

      setCapabilities(client, [], true);

      expect(screen.getByRole('alert')).toHaveTextContent(
        "This channel is frozen. Scheduled messages won't be sent",
      );
    });

    it('says the user cannot schedule here, even with nothing scheduled', async () => {
      const { client } = await renderList();

      setCapabilities(client, ['send-message']);

      expect(screen.getByRole('alert')).toHaveTextContent(
        "You can't schedule messages in this channel",
      );
      expect(screen.getByText('No scheduled messages')).toBeInTheDocument();
    });

    it('shows nothing before the channel capabilities load', async () => {
      await renderList();

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('creates no channel for a list of a channel the client has not loaded', async () => {
      const client = await getTestClientWithUser({ id: 'user-id' });
      const unloadedCid = 'messaging:unloaded';
      const paginator = new ScheduledMessagePaginator({
        client,
        filter: { cid: unloadedCid },
      });
      paginator.hydrate([]);

      await renderList({
        client,
        listProps: { scheduledMessages: new ScheduledMessagesView({ paginator }) },
      });

      expect(client.channelManager.get(unloadedCid)).toBeUndefined();
    });

    it('shows nothing while the channel can schedule', async () => {
      const { client } = await renderList();

      setCapabilities(client, ['send-message', 'schedule-message']);

      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('in a channel that cannot fill its list', () => {
    it('shows the empty state while scheduling is off in the client config, before the channel is queried', async () => {
      const client = await getTestClientWithUser({ id: 'user-id' });
      client.config.set({ channel: { scheduledMessages: { enabled: false } } });

      await renderList({ client, hasChannelQueryList: false });

      expect(screen.getByText('No scheduled messages')).toBeInTheDocument();
    });

    it('keeps the loading state of a list of its own that loads the channel', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [
          generateChannel({
            channel: {
              id: 'general',
              own_capabilities: ['send-message'],
              type: 'messaging',
            },
          }),
        ],
        customUser: generateUser({ id: 'user-id' }),
      });
      const paginator = new ScheduledMessagePaginator({
        client,
        filter: { cid: channel.cid },
      });

      const { container } = await renderList({
        client,
        listProps: { scheduledMessages: new ScheduledMessagesView({ paginator }) },
      });

      expect(
        container.querySelector('.str-chat__scheduled-message-list-loading__row'),
      ).toBeInTheDocument();
      expect(screen.queryByText('No scheduled messages')).not.toBeInTheDocument();
    });
  });

  it('shows the empty state without scheduled messages', async () => {
    await renderList();

    expect(screen.getByText('No scheduled messages')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Click the arrow next to the send button in a channel to schedule a message.',
      ),
    ).toBeInTheDocument();
  });

  it('shows skeleton rows while the first page loads', async () => {
    const { client } = await renderList();

    setPaginatorState(client, { isLoading: true, items: undefined });

    expect(screen.queryByText('No scheduled messages')).not.toBeInTheDocument();
    const loadingState = screen.getByRole('status', {
      name: 'Loading scheduled messages',
    });
    expect(
      loadingState.querySelectorAll('.str-chat__scheduled-message-list-loading__row'),
    ).toHaveLength(6);
  });

  it('shows the empty state while a later reload runs', async () => {
    const { client } = await renderList();

    setPaginatorState(client, { isLoading: true });

    expect(screen.getByText('No scheduled messages')).toBeInTheDocument();
    expect(
      screen.queryByTestId('scheduled-message-list-loading'),
    ).not.toBeInTheDocument();
  });

  it('shows the load error and reloads on retry', async () => {
    const { client } = await renderList();
    const reload = vi.spyOn(getPaginator(client), 'reload').mockResolvedValue(undefined);

    setPaginatorState(client, {
      isLoading: false,
      items: undefined,
      lastQueryError: new Error('offline'),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText("Couldn't load scheduled messages")).toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps showing stored messages when a reload fails', async () => {
    const { client } = await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Launch moved to Monday' },
        }),
      ],
    });

    setPaginatorState(client, { lastQueryError: new Error('offline') });

    expect(screen.getByText('Launch moved to Monday')).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load scheduled messages"),
    ).not.toBeInTheDocument();
  });

  it('shows only the messages matching the search query', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Launch moved to Monday' },
        }),
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Lunch at noon' } }),
      ],
      searchQuery: 'launch',
    });

    expect(screen.getByText('Launch moved to Monday')).toBeInTheDocument();
    expect(screen.queryByText('Lunch at noon')).not.toBeInTheDocument();
  });

  it('shows no results when the search matches nothing', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Launch moved to Monday' },
        }),
      ],
      searchQuery: 'friday',
    });

    expect(screen.getByText('No messages found')).toBeInTheDocument();
    expect(screen.queryByText('No scheduled messages')).not.toBeInTheDocument();
  });

  it('loads further pages while the search matches nothing loaded', async () => {
    const { client } = await renderList({
      scheduledMessages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Lunch at noon' } }),
      ],
      searchQuery: 'friday',
    });
    const query = vi.spyOn(client, 'queryScheduledMessages').mockResolvedValue({
      duration: '',
      scheduled_messages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Friday demo' } }),
      ],
    } as never);

    setNextCursor(client);

    expect(await screen.findByText('Friday demo')).toBeInTheDocument();
    expect(query).toHaveBeenCalledTimes(1);
  });

  // a page with no matches changes nothing on screen, so no scroll or resize asks for the next one
  it('loads on past a page that adds no match while some are shown', async () => {
    const { client } = await renderList({
      scheduledMessages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Friday plan' } }),
      ],
      searchQuery: 'friday',
    });
    const query = vi
      .spyOn(client, 'queryScheduledMessages')
      .mockResolvedValueOnce({
        duration: '',
        next: 'page-3',
        scheduled_messages: [
          generateScheduledMessage({
            cid,
            message: { custom: {}, text: 'Lunch at noon' },
          }),
        ],
      } as never)
      .mockResolvedValueOnce({
        duration: '',
        scheduled_messages: [
          generateScheduledMessage({ cid, message: { custom: {}, text: 'Friday demo' } }),
        ],
      } as never);
    setNextCursor(client);

    // as a scroll to the bottom would
    await act(() => getChannelByCid(client, cid).scheduledMessages.toTail());

    expect(await screen.findByText('Friday demo')).toBeInTheDocument();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('stops at a further page that fails, and offers to load it again', async () => {
    const { client } = await renderList({
      scheduledMessages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Lunch at noon' } }),
      ],
      searchQuery: 'friday',
    });
    const query = vi
      .spyOn(client, 'queryScheduledMessages')
      .mockRejectedValue(new Error('offline'));

    setNextCursor(client);

    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText('No messages found')).not.toBeInTheDocument();
    expect(query).toHaveBeenCalledTimes(1);

    query.mockResolvedValue({
      duration: '',
      scheduled_messages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Friday demo' } }),
      ],
    } as never);
    await act(() => fireEvent.click(retry));

    expect(await screen.findByText('Friday demo')).toBeInTheDocument();
  });

  it('renders the shared list-state slots, not the deprecated channel list keys', async () => {
    const { client } = await renderList({
      components: {
        EmptyListIndicator: () => <div>No channels</div>,
        FirstPageLoadingIndicator: () => <div>Loading channels</div>,
        ListEmptyUI: () => <div>Nothing scheduled</div>,
        ListFirstPageLoadingUI: () => <div>Loading scheduled</div>,
      },
    });

    expect(screen.getByText('Nothing scheduled')).toBeInTheDocument();
    expect(screen.queryByText('No channels')).not.toBeInTheDocument();

    setPaginatorState(client, { isLoading: true, items: undefined });

    expect(screen.getByText('Loading scheduled')).toBeInTheDocument();
    expect(screen.queryByText('Loading channels')).not.toBeInTheDocument();
  });

  it('renders the shared load error and next-page slots', async () => {
    const { client } = await renderList({
      components: {
        ListLoadErrorUI: ({ error }) => <div>Failed: {error.message}</div>,
        ListLoadingNextPageUI: ({ isLoading }) =>
          isLoading ? <div>Loading more</div> : null,
      },
      scheduledMessages: [generateScheduledMessage({ cid })],
    });

    setPaginatorState(client, { hasMoreTail: true, isLoading: true });

    expect(screen.getByText('Loading more')).toBeInTheDocument();

    setPaginatorState(client, {
      isLoading: false,
      items: undefined,
      lastQueryError: new Error('offline'),
    });

    expect(screen.getByText('Failed: offline')).toBeInTheDocument();
  });

  it('renders a custom empty search results indicator', async () => {
    await renderList({
      listProps: { EmptySearchResultsIndicator: () => <div>No match</div> },
      scheduledMessages: [
        generateScheduledMessage({ cid, message: { custom: {}, text: 'Lunch at noon' } }),
      ],
      searchQuery: 'friday',
    });

    expect(screen.getByText('No match')).toBeInTheDocument();
  });

  it('searches with a custom filter, such as by date', async () => {
    const onFriday: ScheduledMessageSearchFilter = ({ scheduled_at }) =>
      scheduled_at >= atLocalTime(30, 0) && scheduled_at < atLocalTime(31, 0);
    await renderList({
      filter: onFriday,
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Thursday standup' },
          scheduled_at: atLocalTime(29, 9),
        }),
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Friday demo' },
          scheduled_at: atLocalTime(30, 9),
        }),
      ],
    });

    expect(screen.getByText('Friday demo')).toBeInTheDocument();
    expect(screen.queryByText('Thursday standup')).not.toBeInTheDocument();
  });

  // a failed message failed at its send time, so ordering by time alone lists it first
  it('lists the messages earliest first, failed ones included, without grouping', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Friday plans' },
          scheduled_at: atLocalTime(30, 13),
        }),
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Tomorrow plans' },
          scheduled_at: atLocalTime(29, 9),
        }),
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Failed earlier' },
          scheduled_at: atLocalTime(28, 9),
          status: SCHEDULED_MESSAGE_STATUS.Failed,
        }),
      ],
    });

    expect(getListedTexts()).toEqual([
      expect.stringContaining('Failed earlier'),
      expect.stringContaining('Tomorrow plans'),
      expect.stringContaining('Friday plans'),
    ]);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });

  it('shows the send time and preview of each message', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: { custom: {}, text: 'Launch moved to Monday' },
          scheduled_at: atLocalTime(29, 9),
        }),
      ],
    });

    const item = screen.getByTestId('scheduled-message-item');

    expect(within(item).getByText('Launch moved to Monday')).toBeInTheDocument();
    expect(within(item).getByText('Send Thu, Oct 29 at 09:00')).toBeInTheDocument();
    expect(within(item).queryByText('Scheduled')).not.toBeInTheDocument();
  });

  describe('a scheduled poll', () => {
    const scheduledPoll = () =>
      generateScheduledMessage({
        cid,
        message: { custom: {}, poll_id: 'poll-1', text: '' },
      });

    // the row reads "Poll", as a channel preview does; the composer preview shows the question
    it('loads the poll it carries only the ID of, and shows it as a poll', async () => {
      const client = await getTestClientWithUser({ id: 'user-id' });
      const getPoll = vi.spyOn(client, 'getPoll').mockResolvedValue({
        duration: '',
        poll: generatePoll({
          created_by: { id: 'user-id' },
          id: 'poll-1',
          name: 'Where do we eat?',
          vote_count: 0,
        }),
      } as never);

      await renderList({ client, scheduledMessages: [scheduledPoll()] });

      expect(await screen.findByText('Poll')).toBeInTheDocument();
      expect(getPoll).toHaveBeenCalledWith({ poll_id: 'poll-1' });
    });

    it('takes a poll the client already holds without loading it', async () => {
      const client = await getTestClientWithUser({ id: 'user-id' });
      const getPoll = vi.spyOn(client, 'getPoll').mockResolvedValue({
        duration: '',
        poll: generatePoll({ id: 'poll-1', name: 'Pizza or pasta?' }),
      } as never);
      await client.polls.getPoll('poll-1');
      getPoll.mockClear();

      await renderList({ client, scheduledMessages: [scheduledPoll()] });

      expect(screen.getByText('Poll')).toBeInTheDocument();
      expect(getPoll).not.toHaveBeenCalled();
    });
  });

  it('summarises attachments when the message has no text', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          message: {
            attachments: [
              { custom: {}, image_url: 'https://example.com/a.png', type: 'image' },
            ],
            custom: {},
            text: '',
          },
        }),
      ],
    });

    expect(screen.getByText('Image')).toBeInTheDocument();
  });

  it('marks a message that is being sent', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({ cid, status: SCHEDULED_MESSAGE_STATUS.Sending }),
      ],
    });

    expect(screen.getByText('Sending...')).toBeInTheDocument();
  });

  it('explains why a message failed', async () => {
    await renderList({
      scheduledMessages: [
        generateScheduledMessage({
          cid,
          failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.ChannelFrozen,
          status: SCHEDULED_MESSAGE_STATUS.Failed,
        }),
      ],
    });

    const item = screen.getByTestId('scheduled-message-item');

    expect(item).toHaveClass('str-chat__scheduled-message-item--failed');
    expect(within(item).getByText('This channel is frozen')).toBeInTheDocument();
  });

  it('loads the next page when scrolled to the end', async () => {
    const { client } = await renderList({
      scheduledMessages: [generateScheduledMessage({ cid })],
    });
    const query = vi
      .spyOn(client, 'queryScheduledMessages')
      .mockResolvedValue({ duration: '', scheduled_messages: [] } as never);
    setNextCursor(client);
    const list = screen.getByTestId('scheduled-message-list');
    Object.defineProperties(list, {
      clientHeight: { configurable: true, value: 100 },
      offsetParent: { configurable: true, value: document.body },
      scrollTop: { configurable: true, value: 0, writable: true },
    });
    Object.defineProperty(list.firstElementChild, 'scrollHeight', {
      configurable: true,
      value: 1000,
    });

    list.scrollTop = 900;
    fireEvent.scroll(list);

    await waitFor(() => expect(query).toHaveBeenCalledTimes(1));
  });

  it('renders items through the ScheduledMessageItem slot', async () => {
    const CustomItem = ({ scheduledMessage }: ScheduledMessageItemProps) => (
      <div data-testid='custom-item'>{scheduledMessage.id}</div>
    );

    await renderList({
      components: { ScheduledMessageItem: CustomItem },
      scheduledMessages: [generateScheduledMessage({ cid, id: 'scheduled-id' })],
    });

    expect(screen.getByTestId('custom-item')).toHaveTextContent('scheduled-id');
  });

  it.each([
    ['loading', { isLoading: true, items: undefined }],
    [
      'load error',
      { isLoading: false, items: undefined, lastQueryError: new Error('offline') },
    ],
  ])('has no accessibility violations in the %s state', async (_, state) => {
    const { client, container } = await renderList();

    setPaginatorState(client, state);

    expect(await axe(container)).toHaveNoViolations();
  });

  describe('when the focused message leaves the list', () => {
    const earlier = () =>
      generateScheduledMessage({ cid, id: 'earlier', scheduled_at: atLocalTime(29, 9) });
    const later = () =>
      generateScheduledMessage({ cid, id: 'later', scheduled_at: atLocalTime(29, 10) });
    const getActionButtons = (container: HTMLElement) =>
      container.querySelectorAll<HTMLElement>(
        '.str-chat__scheduled-message-actions-button',
      );

    it('moves focus to the next message', async () => {
      const laterMessage = later();
      const { client, container } = await renderList({
        scheduledMessages: [earlier(), laterMessage],
      });
      act(() => getActionButtons(container)[0].focus());

      await setPaginatorState(client, { items: [laterMessage] });

      expect(document.activeElement).toBe(getActionButtons(container)[0]);
    });

    it('moves focus to the previous message when the last one leaves', async () => {
      const earlierMessage = earlier();
      const { client, container } = await renderList({
        scheduledMessages: [earlierMessage, later()],
      });
      act(() => getActionButtons(container)[1].focus());

      await setPaginatorState(client, { items: [earlierMessage] });

      expect(document.activeElement).toBe(getActionButtons(container)[0]);
    });

    it('moves focus to the next message once it is deleted from its confirmation', async () => {
      const { client, container } = await renderList({
        scheduledMessages: [earlier(), later()],
      });
      getChannelByCid(client, cid).configState.partialNext({
        requestHandlers: {
          deleteScheduledMessageRequest: () => new Promise(() => undefined),
        },
      });

      await act(() => fireEvent.click(getActionButtons(container)[0]));
      await act(() =>
        fireEvent.click(screen.getByTestId('scheduled-message-action-delete')),
      );
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));

      await waitFor(() => expect(getListedTexts()).toHaveLength(1));
      await waitFor(() =>
        expect(document.activeElement).toBe(getActionButtons(container)[0]),
      );
    });

    it('leaves focus alone when it was outside the message', async () => {
      const laterMessage = later();
      const { client } = await renderList({
        scheduledMessages: [earlier(), laterMessage],
      });
      const outside = document.createElement('button');
      document.body.appendChild(outside);
      act(() => outside.focus());

      await setPaginatorState(client, { items: [laterMessage] });

      expect(document.activeElement).toBe(outside);
      outside.remove();
    });
  });

  describe('for a channel the client has not loaded', () => {
    it('names a direct message after the other member the server sent', async () => {
      await renderList({
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              members: [
                generateMember({ user: sara }),
                generateMember({ user: currentUser }),
              ],
            }),
          ),
        ],
      });

      expect(getRowChannelName()).toBe('Sara Lee');
      expect(getRowImageSources()).toContain('sara.png');
    });

    it('names a channel after the name and image the server sent', async () => {
      await renderList({
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              image: 'team.png',
              member_count: 12,
              name: 'Design team',
            }),
          ),
        ],
      });

      expect(getRowChannelName()).toBe('Design team');
      expect(getRowImageSources()).toContain('team.png');
    });

    it('names an unnamed group after the members the server sent', async () => {
      await renderList({
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              members: [
                generateMember({ user: ana }),
                generateMember({ user: marko }),
                generateMember({ user: currentUser }),
              ],
            }),
          ),
        ],
      });

      expect(getRowChannelName()).toBe('Ana Kovač, Marko Petrov');
      expect(getRowImageSources()).toEqual(
        expect.arrayContaining(['ana.png', 'marko.png']),
      );
    });

    it('shows a direct message whose other member has no name with the person icon', async () => {
      await renderList({
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              members: [
                generateMember({
                  user: generateUser({
                    id: 'nameless',
                    image: undefined,
                    name: undefined,
                  }),
                }),
                generateMember({ user: currentUser }),
              ],
            }),
          ),
        ],
      });

      // Not the initials of the "Direct message" placeholder.
      expect(getRowChannelName()).toBe('Direct message');
      expect(getRowAvatar()).toEqual({ icon: 'user', initials: undefined });
    });

    it('titles an unnamed group "Unnamed channel" and shows the people icon', async () => {
      // The summary carries one member: `member_count` says it is a group, too few to tile.
      await renderList({
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              member_count: 10,
              members: [
                generateMember({
                  user: generateUser({
                    id: 'nameless',
                    image: undefined,
                    name: undefined,
                  }),
                }),
              ],
            }),
          ),
        ],
      });

      expect(getRowChannelName()).toBe('Unnamed channel');
      expect(getRowAvatar()).toEqual({ icon: 'users', initials: undefined });
    });

    it("draws a loaded channel from its own state, not the server's summary", async () => {
      const { client } = await initClientWithChannels({
        channelsData: [
          {
            channel: { id: 'general', type: 'messaging' },
            members: [
              generateMember({ user: sara }),
              generateMember({ user: currentUser }),
            ],
          },
        ],
        customUser: currentUser,
      });

      await renderList({
        client,
        scheduledMessages: [
          inChannel(
            generateScheduledMessageChannel({
              members: [
                generateMember({ user: generateUser({ id: 'ghost', name: 'Ghost' }) }),
                generateMember({ user: currentUser }),
              ],
            }),
          ),
        ],
      });

      expect(getRowChannelName()).toBe('Sara Lee');
    });
  });

  it('has no accessibility violations', async () => {
    const { container } = await renderList({
      scheduledMessages: [
        generateScheduledMessage({ cid }),
        generateScheduledMessage({ cid, status: SCHEDULED_MESSAGE_STATUS.Failed }),
      ],
    });

    expect(await axe(container)).toHaveNoViolations();
  });
});
