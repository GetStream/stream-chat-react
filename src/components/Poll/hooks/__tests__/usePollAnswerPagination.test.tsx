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

const dispatchAnswer = (client: StreamChat, answer: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent(
      generatePollVoteCastedEvent({ poll: pollData, pollVote: answer }),
    );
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

  it('reports loading on every render until the first page arrives', async () => {
    let resolveFirstPage: (result: QueryPollVotesResult) => void = () => undefined;
    const { wrapper } = await setUpPoll(
      () =>
        new Promise<QueryPollVotesResult>((resolve) => {
          resolveFirstPage = resolve;
        }),
    );
    const loadingBeforeFirstPage: boolean[] = [];
    const { result } = renderHook(
      () => {
        const pagination = usePollAnswerPagination();
        if (!pagination.answers.length) loadingBeforeFirstPage.push(pagination.loading);
        return pagination;
      },
      { wrapper },
    );
    await settle();

    resolveFirstPage({ duration: '', votes: [firstAnswer] } as QueryPollVotesResult);
    await settle();

    expect(result.current.answers).toEqual([firstAnswer]);
    expect(loadingBeforeFirstPage.length).toBeGreaterThan(1);
    expect(loadingBeforeFirstPage).not.toContain(false);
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

  it('orders by paginationParams.sort in place of the latest activity', async () => {
    const oldestFirst = [{ direction: 1, field: 'created_at' }];
    const { queryPollVotesSpy, result } = await renderAnswerPagination({
      getPaginationParams: () => ({ sort: oldestFirst }),
      queryPollVotes: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    expect(queryPollVotesSpy.mock.calls[0][1]?.sort).toEqual(oldestFirst);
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

  it("shows none of the previous poll's comments once the poll changes", async () => {
    const otherPollData = generatePoll({ id: 'other-poll' });
    const otherPollAnswer = {
      ...generateAnswer('other-poll-answer'),
      poll_id: otherPollData.id,
    };
    const { client } = await setUpPoll(({ poll_id }) =>
      answersPage(poll_id === otherPollData.id ? [otherPollAnswer] : [firstAnswer]),
    );
    client.polls.hydratePollCache([generateMessage({ poll: otherPollData })]);
    let shownPoll = client.polls.fromState(pollData.id) as Poll;
    const wrapper = ({ children }: PropsWithChildren) => (
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
          <PollProvider poll={shownPoll}>{children}</PollProvider>
        </TranslationProvider>
      </ChatProvider>
    );
    const shownAnswerIds: string[][] = [];
    const { rerender, result } = renderHook(
      () => {
        const pagination = usePollAnswerPagination();
        shownAnswerIds.push(answerIds(pagination.answers));
        return pagination;
      },
      { wrapper },
    );
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));
    const rendersOfFirstPoll = shownAnswerIds.length;

    shownPoll = client.polls.fromState(otherPollData.id) as Poll;
    rerender();

    await vi.waitFor(() => expect(result.current.answers).toEqual([otherPollAnswer]));
    expect(shownAnswerIds.slice(rendersOfFirstPoll).flat()).not.toContain(firstAnswer.id);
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
