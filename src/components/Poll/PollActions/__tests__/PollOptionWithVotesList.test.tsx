import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Poll, PollVoteResponseData, StreamChat } from 'stream-chat';

import { PollOptionWithVotesList } from '../PollResults/PollOptionWithVotesList';
import {
  ChatProvider,
  PollProvider,
  TranslationProvider,
  WithComponents,
} from '../../../../context';
import type { ComponentContextValue } from '../../../../context/ComponentContext';
import type { ListLoadingNextPageUIProps } from '../../../ListStates';
import {
  generateMessage,
  generatePoll,
  generatePollVoteCastedEvent,
  generateUser,
  getTestClientWithUser,
  mockChatContext,
  mockTranslationContextValue,
} from '../../../../mock-builders';
import { mockT } from '../../../../mock-builders/translator';

type QueryPollVotes = StreamChat['queryPollVotes'];
type QueryPollVotesResult = Awaited<ReturnType<QueryPollVotes>>;

const pollData = generatePoll();
const option = pollData.options[0];
const otherOption = pollData.options[1];

const vote = {
  created_at: '2024-10-22T15:58:27.756166Z',
  id: 'vote-1',
  option_id: option.id,
  poll_id: pollData.id,
  updated_at: '2024-10-22T15:58:27.756166Z',
  user: { id: 'voter', name: 'Voting User' },
  user_id: 'voter',
} as unknown as PollVoteResponseData;

const votesPage = (
  votes: PollVoteResponseData[],
  next?: string,
): Promise<QueryPollVotesResult> =>
  Promise.resolve({ duration: '', next, votes } as QueryPollVotesResult);

const pending = () => new Promise<QueryPollVotesResult>(() => undefined);

const nextMacrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const renderVotesList = async ({
  overrides = {},
  queryPollVotes,
}: {
  overrides?: Partial<ComponentContextValue>;
  queryPollVotes: QueryPollVotes;
}) => {
  const client = await getTestClientWithUser(generateUser());
  client.polls.hydratePollCache([generateMessage({ poll: pollData })]);
  client.polls.registerSubscriptions();
  const poll = client.polls.fromState(pollData.id) as Poll;
  const queryPollVotesSpy = vi
    .spyOn(client, 'queryPollVotes')
    .mockImplementation(queryPollVotes);

  const result = render(
    <ChatProvider value={mockChatContext({ client })}>
      <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
        <PollProvider poll={poll}>
          <WithComponents overrides={overrides}>
            <PollOptionWithVotesList option={option} optionOrderNumber={1} />
          </WithComponents>
        </PollProvider>
      </TranslationProvider>
    </ChatProvider>,
  );

  return { ...result, client, queryPollVotesSpy };
};

/** jsdom has no layout: a root with an `offsetParent` reads as scrolled to its bottom edge. */
const scrollToBottom = (container: HTMLElement) => {
  const root = container.querySelector(
    '.str-chat__infinite-scroll-paginator',
  ) as HTMLElement;
  Object.defineProperty(root, 'offsetParent', {
    configurable: true,
    value: document.body,
  });
  fireEvent.scroll(root);
};

describe('PollOptionWithVotesList', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the loading state below the option header while the first page loads', async () => {
    const { container } = await renderVotesList({ queryPollVotes: pending });

    expect(
      container.querySelector(
        '.str-chat__poll-option__votes-paginated-list .str-chat__loading-indicator-placeholder .str-chat__loading-indicator',
      ),
    ).toBeInTheDocument();
  });

  it('shows the ListLoadErrorUI below the option header when the first page fails', async () => {
    const { container } = await renderVotesList({
      queryPollVotes: () => Promise.reject(new Error('votes failed')),
    });

    expect(await screen.findByText("Couldn't load the list")).toBeInTheDocument();
    expect(
      container.querySelector(
        '.str-chat__poll-option__votes-paginated-list .str-chat__list-load-error',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('votes failed')).not.toBeInTheDocument();
  });

  it('queries a failed first page again only on Try again, not on scrolling', async () => {
    const { container, queryPollVotesSpy } = await renderVotesList({
      queryPollVotes: () => Promise.reject(new Error('votes failed')),
    });
    await screen.findByText("Couldn't load the list");

    act(() => scrollToBottom(container));
    await act(() => Promise.resolve());

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the error when a vote arrives in realtime before the first page loads', async () => {
    const { client } = await renderVotesList({
      queryPollVotes: () => Promise.reject(new Error('votes failed')),
    });
    await screen.findByText("Couldn't load the list");

    act(() => {
      client.dispatchEvent(
        generatePollVoteCastedEvent({ poll: pollData, pollVote: vote }),
      );
    });

    expect(screen.getByText("Couldn't load the list")).toBeInTheDocument();
    expect(screen.queryByText('Voting User')).not.toBeInTheDocument();
  });

  it('keeps the error when a vote arrives while the first page loads and that page fails, and lists it once from the retried page', async () => {
    let rejectFirstPage: (error: Error) => void = () => undefined;
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(
        () =>
          new Promise<QueryPollVotesResult>((_, reject) => {
            rejectFirstPage = reject;
          }),
      )
      .mockImplementationOnce(() => votesPage([vote]));
    const { client, queryPollVotesSpy } = await renderVotesList({ queryPollVotes });
    await act(() => nextMacrotask());
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);

    act(() => {
      client.dispatchEvent(
        generatePollVoteCastedEvent({ poll: pollData, pollVote: vote }),
      );
    });
    act(() => {
      rejectFirstPage(new Error('votes failed'));
    });

    expect(await screen.findByText("Couldn't load the list")).toBeInTheDocument();
    expect(screen.queryByText('Voting User')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Voting User')).toBeInTheDocument();
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Voting User')).toHaveLength(1);
  });

  it('removes a vote moved to another option from the list', async () => {
    const { client } = await renderVotesList({
      queryPollVotes: () => votesPage([vote]),
    });
    await screen.findByText('Voting User');

    act(() => {
      client.dispatchEvent({
        ...generatePollVoteCastedEvent({
          poll: pollData,
          pollVote: { ...vote, option_id: otherOption.id },
        }),
        type: 'poll.vote_changed',
      });
    });

    expect(screen.queryByText('Voting User')).not.toBeInTheDocument();
  });

  it('queries the first page again on Try again and shows the loaded votes', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockRejectedValueOnce(new Error('votes failed'))
      .mockImplementationOnce(() => votesPage([vote]));
    const { container, queryPollVotesSpy } = await renderVotesList({
      queryPollVotes,
    });

    const retryButton = await screen.findByRole('button', { name: 'Try again' });
    fireEvent.click(retryButton);

    await vi.waitFor(() =>
      expect(
        container.querySelector('.str-chat__list-load-error'),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Voting User')).toBeInTheDocument();
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]?.next).toBeUndefined();
  });

  it('keeps the loaded votes without an error when a further page fails', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([vote], 'next-cursor'))
      .mockRejectedValueOnce(new Error('next page failed'));
    const { container, queryPollVotesSpy } = await renderVotesList({
      queryPollVotes,
    });
    await screen.findByText('Voting User');

    act(() => scrollToBottom(container));

    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(2));
    await act(() => Promise.resolve());
    expect(screen.getByText('Voting User')).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load the list")).not.toBeInTheDocument();
  });

  it('queries every page with the server page size', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([vote], 'next-cursor'))
      .mockImplementationOnce(() => votesPage([]));
    const { container, queryPollVotesSpy } = await renderVotesList({
      queryPollVotes,
    });
    await screen.findByText('Voting User');

    act(() => scrollToBottom(container));

    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(2));
    expect(queryPollVotesSpy.mock.calls[0][1]).not.toHaveProperty('limit');
    expect(queryPollVotesSpy.mock.calls[1][1]).not.toHaveProperty('limit');
    expect(queryPollVotesSpy.mock.calls[1][1]?.next).toBe('next-cursor');
  });

  it('renders the LoadingIndicator from ComponentContext while the next page loads', async () => {
    const CustomLoadingIndicator = () => <div data-testid='custom-loading-indicator' />;
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([vote], 'next-cursor'))
      .mockImplementationOnce(pending);
    const { container } = await renderVotesList({
      overrides: { LoadingIndicator: CustomLoadingIndicator },
      queryPollVotes,
    });

    await screen.findByText('Voting User');
    expect(screen.queryByTestId('custom-loading-indicator')).not.toBeInTheDocument();

    act(() => scrollToBottom(container));

    expect(await screen.findByTestId('custom-loading-indicator')).toBeInTheDocument();
    expect(
      container.querySelector('.str-chat__loading-indicator'),
    ).not.toBeInTheDocument();
  });

  it('renders ListLoadingNextPageUI over the LoadingIndicator while the next page loads', async () => {
    const CustomLoadingIndicator = () => <div data-testid='custom-loading-indicator' />;
    const ListLoadingNextPageUI = () => <div data-testid='next-page' />;
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([vote], 'next-cursor'))
      .mockImplementationOnce(pending);
    const { container } = await renderVotesList({
      overrides: {
        ListLoadingNextPageUI,
        LoadingIndicator: CustomLoadingIndicator,
      },
      queryPollVotes,
    });

    await screen.findByText('Voting User');
    act(() => scrollToBottom(container));

    expect(await screen.findByTestId('next-page')).toBeInTheDocument();
    expect(screen.queryByTestId('custom-loading-indicator')).not.toBeInTheDocument();
  });

  it('renders the shared ListLoadingNextPageUI', async () => {
    const ListLoadingNextPageUI = ({
      isLoading,
      position,
    }: ListLoadingNextPageUIProps) => (
      <div data-testid='next-page'>{`${position} ${isLoading}`}</div>
    );

    await renderVotesList({
      overrides: { ListLoadingNextPageUI },
      queryPollVotes: () => votesPage([vote], 'next-cursor'),
    });

    expect(await screen.findByText('Voting User')).toBeInTheDocument();
    expect(screen.getByTestId('next-page')).toHaveTextContent('bottom false');
  });
});
