import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { PollVotesPaginator } from 'stream-chat';
import type {
  Poll,
  PollAnswersQueryParams,
  PollVoteResponseData,
  StreamChat,
} from 'stream-chat';

import { usePollAnswerPagination } from '../usePollAnswerPagination';
import { ChatProvider, PollProvider, TranslationProvider } from '../../../../context';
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

const ANSWERED_AT = '2024-10-22T15:58:27.756166Z';

const generateAnswer = (
  id: string,
  {
    answerText = `${id} text`,
    createdAt = ANSWERED_AT,
    updatedAt = createdAt,
  }: { answerText?: string; createdAt?: string; updatedAt?: string } = {},
) =>
  ({
    answer_text: answerText,
    created_at: createdAt,
    id,
    is_answer: true,
    poll_id: pollData.id,
    updated_at: updatedAt,
    user: { id: `${id}-author`, name: `${id} author` },
    user_id: `${id}-author`,
  }) as unknown as PollVoteResponseData;

const firstAnswer = generateAnswer('first-answer');
const filteredAnswer = generateAnswer('filtered-answer');

const LATEST_ACTIVITY_FIRST = [{ direction: -1, field: 'updated_at' }];

const answersPage = (
  votes: PollVoteResponseData[],
  cursors: { next?: string; prev?: string } = {},
): Promise<QueryPollVotesResult> =>
  Promise.resolve({ duration: '', votes, ...cursors } as QueryPollVotesResult);

const paramsOfUser = (userId?: string): PollAnswersQueryParams =>
  userId ? { filter: { user_id: userId } } : {};

const MAX_RENDERS_BEFORE_STABLE_PARAMS = 50;

const setUpPoll = async (queryPollVotes: QueryPollVotes) => {
  const client = await getTestClientWithUser(generateUser());
  client.polls.hydratePollCache([generateMessage({ poll: pollData })]);
  client.polls.registerSubscriptions();
  const poll = client.polls.fromState(pollData.id) as Poll;
  const queryPollVotesSpy = vi
    .spyOn(client, 'queryPollVotes')
    .mockImplementation(queryPollVotes);

  const wrapper = ({ children }: PropsWithChildren) => (
    <ChatProvider value={mockChatContext({ client })}>
      <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
        <PollProvider poll={poll}>{children}</PollProvider>
      </TranslationProvider>
    </ChatProvider>
  );

  return { client, queryPollVotesSpy, wrapper };
};

const renderAnswerPagination = async ({
  getPaginationParams = paramsOfUser,
  queryPollVotes,
}: {
  getPaginationParams?: (userId?: string) => PollAnswersQueryParams;
  queryPollVotes: QueryPollVotes;
}) => {
  const { client, queryPollVotesSpy, wrapper } = await setUpPoll(queryPollVotes);

  let renderCount = 0;
  let lastParams: { params: PollAnswersQueryParams; userId?: string } | undefined;
  const paramsOfRender = (userId?: string) => {
    renderCount += 1;
    const keepsLastParams = renderCount > MAX_RENDERS_BEFORE_STABLE_PARAMS;
    if (!lastParams || !keepsLastParams || lastParams.userId !== userId) {
      lastParams = { params: getPaginationParams(userId), userId };
    }
    return lastParams.params;
  };

  const result = renderHook(
    ({ userId }: { userId?: string }) =>
      usePollAnswerPagination({ paginationParams: paramsOfRender(userId) }),
    { initialProps: {}, wrapper },
  );

  return { ...result, client, queryPollVotesSpy };
};

const settle = () => act(() => Promise.resolve());

const holdPage = () => {
  let resolvePage: (votes: PollVoteResponseData[]) => void = () => undefined;
  const page = new Promise<QueryPollVotesResult>((resolve) => {
    resolvePage = (votes) => resolve({ duration: '', votes } as QueryPollVotesResult);
  });
  const releasePage = (votes: PollVoteResponseData[]) =>
    act(async () => {
      resolvePage(votes);
      await page;
    });
  return { page, releasePage };
};

const dispatchAnswer = (client: StreamChat, answer: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent(
      generatePollVoteCastedEvent({ poll: pollData, pollVote: answer }),
    );
  });
};

const dispatchEditedAnswer = (client: StreamChat, answer: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent({
      ...generatePollVoteCastedEvent({ poll: pollData, pollVote: answer }),
      type: 'poll.vote_changed',
    });
  });
};

const dispatchRemovedAnswer = (client: StreamChat, answer: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent({
      ...generatePollVoteCastedEvent({ poll: pollData, pollVote: answer }),
      type: 'poll.vote_removed',
    });
  });
};

let clockTime = Date.UTC(2025, 0, 1);
const readClock = () => new Date((clockTime += 1));
const paramsUpToNow = (): PollAnswersQueryParams => ({
  filter: { created_at: { $lte: readClock() } },
});

const answerIds = (answers: PollVoteResponseData[]) => answers.map(({ id }) => id);

describe('usePollAnswerPagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('queries the comments of the poll, the most recently written or edited first', async () => {
    const { queryPollVotesSpy, result } = await renderAnswerPagination({
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    expect(queryPollVotesSpy).toHaveBeenCalledWith(
      { poll_id: pollData.id },
      { filter: { is_answer: true }, sort: LATEST_ACTIVITY_FIRST },
    );
  });

  it('keeps the limit of paginationParams.options on the next page and adds its cursor', async () => {
    const { queryPollVotesSpy, result } = await renderAnswerPagination({
      getPaginationParams: () => ({ options: { limit: 3 } }),
      queryPollVotes: () => answersPage([firstAnswer], { next: 'next-cursor' }),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    await act(() => result.current.loadMore());

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[0][1]).toEqual({
      filter: { is_answer: true },
      limit: 3,
      sort: LATEST_ACTIVITY_FIRST,
    });
    expect(queryPollVotesSpy.mock.calls[1][1]).toEqual({
      filter: { is_answer: true },
      limit: 3,
      next: 'next-cursor',
      sort: LATEST_ACTIVITY_FIRST,
    });
  });

  it('breaks ties of the latest activity by paginationParams.sort', async () => {
    const oldestFirst = [{ direction: 1, field: 'created_at' }];
    const { queryPollVotesSpy, result } = await renderAnswerPagination({
      getPaginationParams: () => ({ sort: oldestFirst }),
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    expect(queryPollVotesSpy.mock.calls[0][1]?.sort).toEqual([
      ...LATEST_ACTIVITY_FIRST,
      ...oldestFirst,
    ]);
  });

  it('starts at the newest page when paginationParams.options holds a cursor', async () => {
    const { queryPollVotesSpy, result } = await renderAnswerPagination({
      getPaginationParams: () => ({ options: { limit: 3, next: 'mid-list-cursor' } }),
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    expect(queryPollVotesSpy.mock.calls[0][1]).toEqual({
      filter: { is_answer: true },
      limit: 3,
      sort: LATEST_ACTIVITY_FIRST,
    });
  });

  it('lists a new and an edited comment after a further page that returns prev', async () => {
    const newestAnswer = generateAnswer('newest-answer', {
      createdAt: '2024-01-04T00:00:00.000000Z',
    });
    const olderAnswer = generateAnswer('older-answer', {
      createdAt: '2024-01-03T00:00:00.000000Z',
    });
    const editedAnswerCreatedAt = '2024-01-02T00:00:00.000000Z';
    const editedAnswer = generateAnswer('edited-answer', {
      createdAt: editedAnswerCreatedAt,
    });
    const oldestAnswer = generateAnswer('oldest-answer', {
      createdAt: '2024-01-01T00:00:00.000000Z',
    });
    const realtimeAnswer = generateAnswer('realtime-answer', {
      createdAt: '2024-02-01T00:00:00.000000Z',
    });
    const { client, result } = await renderAnswerPagination({
      queryPollVotes: (_path, request) =>
        request?.next
          ? answersPage([editedAnswer, oldestAnswer], { prev: 'prev-cursor' })
          : answersPage([newestAnswer, olderAnswer], { next: 'next-cursor' }),
    });
    await vi.waitFor(() =>
      expect(result.current.answers).toEqual([newestAnswer, olderAnswer]),
    );
    await act(() => result.current.loadMore());

    dispatchEditedAnswer(
      client,
      generateAnswer(editedAnswer.id, {
        answerText: 'edited text',
        createdAt: editedAnswerCreatedAt,
        updatedAt: '2024-03-01T00:00:00.000000Z',
      }),
    );
    dispatchAnswer(client, realtimeAnswer);

    expect(answerIds(result.current.answers)).toEqual([
      editedAnswer.id,
      realtimeAnswer.id,
      newestAnswer.id,
      olderAnswer.id,
      oldestAnswer.id,
    ]);
    expect(result.current.answers[0].answer_text).toBe('edited text');
  });

  it('lists a comment edited while the first page loads with its edit', async () => {
    const newerAnswer = generateAnswer('newer-answer', {
      createdAt: '2024-10-23T09:00:00.000000Z',
    });
    const { page, releasePage } = holdPage();
    const { client, queryPollVotesSpy, result } = await renderAnswerPagination({
      queryPollVotes: () => page,
    });
    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(1));

    dispatchEditedAnswer(
      client,
      generateAnswer(firstAnswer.id, {
        answerText: 'edited text',
        createdAt: ANSWERED_AT,
        updatedAt: '2024-11-01T00:00:00.000000Z',
      }),
    );
    await releasePage([newerAnswer, firstAnswer]);

    expect(answerIds(result.current.answers)).toEqual([firstAnswer.id, newerAnswer.id]);
    expect(result.current.answers[0].answer_text).toBe('edited text');
  });

  it('keeps a comment removed while the first page loads out of the list', async () => {
    const newerAnswer = generateAnswer('newer-answer', {
      createdAt: '2024-10-23T09:00:00.000000Z',
    });
    const { page, releasePage } = holdPage();
    const { client, queryPollVotesSpy, result } = await renderAnswerPagination({
      queryPollVotes: () => page,
    });
    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(1));

    dispatchRemovedAnswer(client, firstAnswer);
    await releasePage([newerAnswer, firstAnswer]);

    expect(answerIds(result.current.answers)).toEqual([newerAnswer.id]);
  });

  it('keeps querying with the params it mounted with when the caller passes other params', async () => {
    const { queryPollVotesSpy, rerender, result } = await renderAnswerPagination({
      queryPollVotes: (_path, request) =>
        answersPage(request?.filter?.user_id ? [filteredAnswer] : [firstAnswer], {
          next: 'next-cursor',
        }),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    rerender({ userId: 'filtered-user' });
    await settle();
    await act(() => result.current.loadMore());

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]?.filter).toEqual({ is_answer: true });
    expect(queryPollVotesSpy.mock.calls[1][1]?.next).toBe('next-cursor');
    expect(result.current.answers).toEqual([firstAnswer]);
  });

  it('keeps the clock date it mounted with when the caller re-renders', async () => {
    const { queryPollVotesSpy, rerender, result } = await renderAnswerPagination({
      getPaginationParams: paramsUpToNow,
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    rerender({});
    rerender({});
    await settle();

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);
  });

  it('starts over with a new query when remounted with other params', async () => {
    const { queryPollVotesSpy, wrapper } = await setUpPoll((_path, request) =>
      answersPage(request?.filter?.user_id ? [filteredAnswer] : [firstAnswer]),
    );
    const firstList = renderHook(() => usePollAnswerPagination(), { wrapper });
    await vi.waitFor(() =>
      expect(firstList.result.current.answers).toEqual([firstAnswer]),
    );
    firstList.unmount();

    const remountedList = renderHook(
      () => usePollAnswerPagination({ paginationParams: paramsOfUser('filtered-user') }),
      { wrapper },
    );

    await vi.waitFor(() =>
      expect(remountedList.result.current.answers).toEqual([filteredAnswer]),
    );
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]?.filter).toEqual({
      is_answer: true,
      user_id: 'filtered-user',
    });
  });

  it('keeps separate comments in two lists of one poll mounted at once', async () => {
    const { wrapper } = await setUpPoll((_path, request) =>
      answersPage(request?.filter?.user_id ? [filteredAnswer] : [firstAnswer]),
    );

    const allAnswersList = renderHook(() => usePollAnswerPagination(), { wrapper });
    const filteredList = renderHook(
      () => usePollAnswerPagination({ paginationParams: paramsOfUser('filtered-user') }),
      { wrapper },
    );

    await vi.waitFor(() =>
      expect(allAnswersList.result.current.answers).toEqual([firstAnswer]),
    );
    await vi.waitFor(() =>
      expect(filteredList.result.current.answers).toEqual([filteredAnswer]),
    );
  });

  it('returns the error of a failed query', async () => {
    const queryError = new Error('comments failed');
    const { result } = await renderAnswerPagination({
      queryPollVotes: () => Promise.reject(queryError),
    });

    await vi.waitFor(() => expect(result.current.error).toBe(queryError));
  });

  it('stops taking comments once unmounted', async () => {
    const { client, result, unmount } = await renderAnswerPagination({
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));
    unmount();
    const ingestItemSpy = vi.spyOn(PollVotesPaginator.prototype, 'ingestItem');

    dispatchAnswer(client, generateAnswer('answer-after-unmount'));

    expect(ingestItemSpy).not.toHaveBeenCalled();
  });

  it('leaves out a realtime comment that does not match paginationParams.filter', async () => {
    const otherUsersAnswer = generateAnswer('other-users-answer', {
      createdAt: '2024-10-23T09:00:00.000000Z',
    });
    const { client, result } = await renderAnswerPagination({
      getPaginationParams: () => paramsOfUser(firstAnswer.user_id),
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    dispatchAnswer(client, otherUsersAnswer);
    await settle();

    expect(answerIds(result.current.answers)).toEqual([firstAnswer.id]);
  });
});
