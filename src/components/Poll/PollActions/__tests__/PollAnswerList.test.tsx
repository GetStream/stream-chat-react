import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Poll, PollVoteResponseData, StreamChat } from 'stream-chat';

import { PollAnswerList } from '../PollAnswerList';
import { AriaLiveAnnouncerProvider, AriaLiveOutlet } from '../../../Accessibility';
import {
  ChatProvider,
  PollProvider,
  TranslationProvider,
  WithComponents,
} from '../../../../context';
import type { ComponentContextValue } from '../../../../context/ComponentContext';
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

// The error's title; the live region announcing the error holds the same text.
const LOAD_ERROR_TITLE = '.str-chat__list-load-error__title';

type QueryPollVotes = StreamChat['queryPollVotes'];
type QueryPollVotesResult = Awaited<ReturnType<QueryPollVotes>>;

const pollData = generatePoll();

const answer = {
  answer_text: 'Pizza, obviously',
  created_at: '2024-10-22T15:58:27.756166Z',
  id: 'answer-1',
  is_answer: true,
  poll_id: pollData.id,
  updated_at: '2024-10-22T15:58:27.756166Z',
  user: { id: 'other-user', name: 'Other User' },
  user_id: 'other-user',
} as unknown as PollVoteResponseData;

const olderAnswer = {
  ...answer,
  answer_text: 'Pasta, of course',
  created_at: '2024-10-21T10:00:00.000000Z',
  id: 'answer-2',
  updated_at: '2024-10-21T10:00:00.000000Z',
  user: { id: 'third-user', name: 'Third User' },
  user_id: 'third-user',
} as unknown as PollVoteResponseData;

const answerTexts = (container: HTMLElement) =>
  [...container.querySelectorAll('.str-chat__poll-answer__text')].map(
    (element) => element.textContent,
  );

const answersPage = (
  votes: PollVoteResponseData[],
  next?: string,
): Promise<QueryPollVotesResult> =>
  Promise.resolve({ duration: '', next, votes } as QueryPollVotesResult);

const pending = () => new Promise<QueryPollVotesResult>(() => undefined);

const nextMacrotask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const renderAnswerList = async ({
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
    <AriaLiveAnnouncerProvider>
      <AriaLiveOutlet />
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
          <PollProvider poll={poll}>
            <WithComponents overrides={overrides}>
              <PollAnswerList onUpdateOwnAnswerClick={vi.fn()} />
            </WithComponents>
          </PollProvider>
        </TranslationProvider>
      </ChatProvider>
    </AriaLiveAnnouncerProvider>,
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

describe('PollAnswerList', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the loading state inside the answer list while the first page loads', async () => {
    const { container } = await renderAnswerList({ queryPollVotes: pending });

    expect(
      container.querySelector(
        '.str-chat__poll-answer-list .str-chat__loading-indicator-placeholder .str-chat__loading-indicator',
      ),
    ).toBeInTheDocument();
    expect(container.querySelector('.str-chat__poll-answer')).not.toBeInTheDocument();
  });

  it('shows the ListLoadErrorUI, not the raw error, when the first page fails', async () => {
    await renderAnswerList({
      queryPollVotes: () => Promise.reject(new Error('answers failed')),
    });

    expect(
      await screen.findByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE }),
    ).toBeInTheDocument();
    expect(screen.queryByText('answers failed')).not.toBeInTheDocument();
    expect(screen.queryByText('No comments yet')).not.toBeInTheDocument();
  });

  it('queries the first page again on Try again and shows the loaded answers', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockRejectedValueOnce(new Error('answers failed'))
      .mockImplementationOnce(() => answersPage([answer]));
    const { queryPollVotesSpy } = await renderAnswerList({ queryPollVotes });

    const retryButton = await screen.findByRole('button', { name: 'Try again' });
    fireEvent.click(retryButton);

    expect(await screen.findByText('Pizza, obviously')).toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE }),
    ).not.toBeInTheDocument();
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]).not.toHaveProperty('next');
  });

  it('announces a failed first page', async () => {
    await renderAnswerList({
      queryPollVotes: () => Promise.reject(new Error('answers failed')),
    });

    const politeRegion = screen.getByTestId('str-chat__aria-live-region--polite');
    await vi.waitFor(() =>
      expect(politeRegion).toHaveTextContent("Couldn't load the list"),
    );
  });

  it('announces a retry that loads the comments', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockRejectedValueOnce(new Error('answers failed'))
      .mockImplementationOnce(() => answersPage([answer]));
    await renderAnswerList({ queryPollVotes });

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Comments loaded')).toBeInTheDocument();
  });

  it('keeps the error and its focused Try again button while a retry runs and when it fails', async () => {
    let rejectRetry: (error: Error) => void = () => undefined;
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockRejectedValueOnce(new Error('answers failed'))
      .mockImplementationOnce(
        () =>
          new Promise<QueryPollVotesResult>((_, reject) => {
            rejectRetry = reject;
          }),
      );
    await renderAnswerList({ queryPollVotes });
    const retryButton = await screen.findByRole('button', { name: 'Try again' });
    retryButton.focus();

    fireEvent.click(retryButton);
    expect(retryButton).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      rejectRetry(new Error('answers failed again'));
      await Promise.resolve();
    });

    await vi.waitFor(() => expect(retryButton).toHaveAttribute('aria-busy', 'false'));
    expect(retryButton).toBeInTheDocument();
    expect(document.activeElement).toBe(retryButton);
    expect(screen.queryByText('Comments loaded')).not.toBeInTheDocument();
  });

  it('keeps the error when a comment arrives in realtime before the first page loads', async () => {
    const { client } = await renderAnswerList({
      queryPollVotes: () => Promise.reject(new Error('answers failed')),
    });
    await screen.findByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE });

    act(() => {
      client.dispatchEvent(generatePollVoteCastedEvent({ pollVote: answer }));
    });

    expect(
      screen.getByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Pizza, obviously')).not.toBeInTheDocument();
  });

  it('keeps the error when a comment arrives while the first page loads and that page fails, and lists it once from the retried page', async () => {
    let rejectFirstPage: (error: Error) => void = () => undefined;
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(
        () =>
          new Promise<QueryPollVotesResult>((_, reject) => {
            rejectFirstPage = reject;
          }),
      )
      .mockImplementationOnce(() => answersPage([answer]));
    const { client, queryPollVotesSpy } = await renderAnswerList({ queryPollVotes });
    await act(() => nextMacrotask());
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);

    act(() => {
      client.dispatchEvent(generatePollVoteCastedEvent({ pollVote: answer }));
    });
    act(() => {
      rejectFirstPage(new Error('answers failed'));
    });

    expect(
      await screen.findByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Pizza, obviously')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Pizza, obviously')).toBeInTheDocument();
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Pizza, obviously')).toHaveLength(1);
  });

  it('lists a comment that arrived in realtime once when the retried page contains it too', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockRejectedValueOnce(new Error('answers failed'))
      .mockImplementationOnce(() => answersPage([answer]));
    const { client, queryPollVotesSpy } = await renderAnswerList({ queryPollVotes });
    const retryButton = await screen.findByRole('button', { name: 'Try again' });
    act(() => {
      client.dispatchEvent(generatePollVoteCastedEvent({ pollVote: answer }));
    });

    fireEvent.click(retryButton);

    expect(await screen.findByText('Pizza, obviously')).toBeInTheDocument();
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Pizza, obviously')).toHaveLength(1);
  });

  it('shows a comment cast in realtime', async () => {
    const { client } = await renderAnswerList({ queryPollVotes: () => answersPage([]) });
    await screen.findByText('No comments yet');

    act(() => {
      client.dispatchEvent(generatePollVoteCastedEvent({ pollVote: answer }));
    });

    expect(await screen.findByText('Pizza, obviously')).toBeInTheDocument();
  });

  it('moves a comment edited in realtime to the top of the list', async () => {
    const { client, container } = await renderAnswerList({
      queryPollVotes: () => answersPage([answer, olderAnswer]),
    });
    await screen.findByText('Pasta, of course');
    expect(answerTexts(container)).toEqual(['Pizza, obviously', 'Pasta, of course']);

    act(() => {
      client.dispatchEvent({
        ...generatePollVoteCastedEvent({
          pollVote: {
            ...olderAnswer,
            answer_text: 'Pasta, on second thought',
            updated_at: '2024-10-23T09:00:00.000000Z',
          } as unknown as PollVoteResponseData,
        }),
        type: 'poll.vote_changed',
      });
    });

    await vi.waitFor(() =>
      expect(answerTexts(container)).toEqual([
        'Pasta, on second thought',
        'Pizza, obviously',
      ]),
    );
  });

  it('renders the app ListLoadErrorUI when the first page fails', async () => {
    const ListLoadErrorUI = ({ error }: { error: Error }) => (
      <div data-testid='load-error'>{error.message}</div>
    );
    await renderAnswerList({
      overrides: { ListLoadErrorUI },
      queryPollVotes: () => Promise.reject(new Error('answers failed')),
    });

    expect(await screen.findByTestId('load-error')).toHaveTextContent('answers failed');
  });

  it('queries the first and the next page with the server page size', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => answersPage([answer], 'next-cursor'))
      .mockImplementationOnce(() => answersPage([]));
    const { container, queryPollVotesSpy } = await renderAnswerList({ queryPollVotes });
    await screen.findByText('Pizza, obviously');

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
      .mockImplementationOnce(() => answersPage([answer], 'next-cursor'))
      .mockImplementationOnce(pending);
    const { container } = await renderAnswerList({
      overrides: { LoadingIndicator: CustomLoadingIndicator },
      queryPollVotes,
    });

    await screen.findByText('Pizza, obviously');
    expect(screen.queryByTestId('custom-loading-indicator')).not.toBeInTheDocument();

    act(() => scrollToBottom(container));

    expect(await screen.findByTestId('custom-loading-indicator')).toBeInTheDocument();
    expect(
      container.querySelector(
        '.str-chat__loading-indicator-placeholder [data-testid="custom-loading-indicator"]',
      ),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.str-chat__loading-indicator'),
    ).not.toBeInTheDocument();
  });

  it('keeps the loaded answers without an error when a further page fails', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => answersPage([answer], 'next-cursor'))
      .mockRejectedValueOnce(new Error('next page failed'));
    const { container, queryPollVotesSpy } = await renderAnswerList({ queryPollVotes });

    await screen.findByText('Pizza, obviously');

    act(() => scrollToBottom(container));

    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(2));
    expect(queryPollVotesSpy).toHaveBeenLastCalledWith(
      { poll_id: pollData.id },
      expect.objectContaining({ next: 'next-cursor' }),
    );
    // Lets the failed query settle.
    await act(() => Promise.resolve());
    expect(screen.getByText('Pizza, obviously')).toBeInTheDocument();
    expect(screen.queryByText('next page failed')).not.toBeInTheDocument();
    expect(
      screen.queryByText("Couldn't load the list", { selector: LOAD_ERROR_TITLE }),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state when the poll has no comments', async () => {
    await renderAnswerList({ queryPollVotes: () => answersPage([]) });

    const text = await screen.findByText('No comments yet');
    const emptyState = text.closest('.str-chat__poll-answer-list-empty');
    expect(emptyState).toBeInTheDocument();
    expect(emptyState?.querySelector('svg')).toBeInTheDocument();
  });

  it('renders the shared list-state overrides', async () => {
    const ListEmptyUI = () => <div data-testid='empty' />;

    await renderAnswerList({
      overrides: { ListEmptyUI },
      queryPollVotes: () => answersPage([]),
    });

    expect(await screen.findByTestId('empty')).toBeInTheDocument();
    expect(screen.queryByText('No comments yet')).not.toBeInTheDocument();
  });
});
