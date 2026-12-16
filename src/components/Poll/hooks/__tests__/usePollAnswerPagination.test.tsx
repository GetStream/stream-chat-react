import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { Poll } from 'stream-chat';
import type { PollAnswersQueryParams, PollVoteResponseData } from 'stream-chat';

import { usePollAnswerPagination } from '../usePollAnswerPagination';
import { ChatProvider, PollProvider, TranslationProvider } from '../../../../context';
import {
  generatePoll,
  generatePollVoteCastedEvent,
  generateUser,
  getTestClientWithUser,
  mockChatContext,
  mockTranslationContextValue,
} from '../../../../mock-builders';
import { mockT } from '../../../../mock-builders/translator';

type QueryAnswersResult = Awaited<ReturnType<Poll['queryAnswers']>>;

const pollData = generatePoll();

const generateAnswer = (id: string, pollId = pollData.id) =>
  ({
    answer_text: `${id} text`,
    created_at: '2024-10-22T15:58:27.756166Z',
    id,
    is_answer: true,
    poll_id: pollId,
    updated_at: '2024-10-22T15:58:27.756166Z',
    user: { id: `${id}-author`, name: `${id} author` },
    user_id: `${id}-author`,
  }) as unknown as PollVoteResponseData;

const firstAnswer = generateAnswer('first-answer');
const filteredAnswer = generateAnswer('filtered-answer');

const answersPage = (
  votes: PollVoteResponseData[],
  next?: string,
): Promise<QueryAnswersResult> =>
  Promise.resolve({ duration: '', next, votes } as QueryAnswersResult);

const paramsOfUser = (userId?: string): PollAnswersQueryParams =>
  userId ? { filter: { user_id: userId } } : {};

const MAX_RENDERS_BEFORE_STABLE_PARAMS = 50;

const renderAnswerPagination = async ({
  getPaginationParams = paramsOfUser,
  queryAnswers,
}: {
  getPaginationParams?: (userId?: string) => PollAnswersQueryParams;
  queryAnswers: Poll['queryAnswers'];
}) => {
  const client = await getTestClientWithUser(generateUser());
  const poll = new Poll({ client, poll: pollData });
  const queryAnswersSpy = vi.spyOn(poll, 'queryAnswers').mockImplementation(queryAnswers);

  const wrapper = ({ children }: PropsWithChildren) => (
    <ChatProvider value={mockChatContext({ client })}>
      <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
        <PollProvider poll={poll}>{children}</PollProvider>
      </TranslationProvider>
    </ChatProvider>
  );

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

  return { ...result, client, queryAnswersSpy };
};

const settle = () => act(() => Promise.resolve());

let clockTime = Date.UTC(2024, 0, 1);
const readClock = () => new Date((clockTime += 1));
const paramsUpToNow = (): PollAnswersQueryParams => ({
  filter: { created_at: { $lte: readClock() } },
});

describe('usePollAnswerPagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not query again when re-rendered with inline paginationParams of the same values', async () => {
    const { queryAnswersSpy, rerender, result } = await renderAnswerPagination({
      queryAnswers: () => answersPage([firstAnswer], 'next-cursor'),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));
    const answersBeforeRerender = result.current.answers;

    rerender({});
    await settle();

    expect(queryAnswersSpy).toHaveBeenCalledTimes(1);
    expect(result.current.answers).toBe(answersBeforeRerender);
  });

  it('keeps paginationParams.options on the next page and adds its cursor', async () => {
    const { queryAnswersSpy, result } = await renderAnswerPagination({
      getPaginationParams: () => ({ options: { limit: 3 } }),
      queryAnswers: () => answersPage([firstAnswer], 'next-cursor'),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    await act(() => result.current.loadMore());

    expect(queryAnswersSpy.mock.calls[0][0].options).toEqual({ limit: 3 });
    expect(queryAnswersSpy.mock.calls[1][0].options).toEqual({
      limit: 3,
      next: 'next-cursor',
    });
  });

  it('keeps querying with the params it mounted with when the caller passes other params', async () => {
    const { queryAnswersSpy, rerender, result } = await renderAnswerPagination({
      queryAnswers: ({ filter }) =>
        answersPage(filter?.user_id ? [filteredAnswer] : [firstAnswer], 'next-cursor'),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    rerender({ userId: 'filtered-user' });
    await settle();
    await act(() => result.current.loadMore());

    expect(queryAnswersSpy).toHaveBeenCalledTimes(2);
    expect(queryAnswersSpy.mock.calls[1][0]?.filter).toBeUndefined();
    expect(queryAnswersSpy.mock.calls[1][0]?.options?.next).toBe('next-cursor');
    expect(result.current.answers).toEqual([firstAnswer]);
  });

  it('queries once when inline paginationParams hold a clock date that changes on every render', async () => {
    const { queryAnswersSpy, result } = await renderAnswerPagination({
      getPaginationParams: paramsUpToNow,
      queryAnswers: () => answersPage([firstAnswer]),
    });

    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));
    await settle();

    expect(queryAnswersSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the clock date it mounted with when the caller re-renders', async () => {
    const { queryAnswersSpy, rerender, result } = await renderAnswerPagination({
      getPaginationParams: paramsUpToNow,
      queryAnswers: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    rerender({});
    rerender({});
    await settle();

    expect(queryAnswersSpy).toHaveBeenCalledTimes(1);
  });

  it('does not query again when a comment arrives in realtime and the params hold a clock date', async () => {
    const realtimeAnswer = generateAnswer('realtime-answer');
    const { client, queryAnswersSpy, result } = await renderAnswerPagination({
      getPaginationParams: paramsUpToNow,
      queryAnswers: () => answersPage([firstAnswer]),
    });
    await vi.waitFor(() => expect(result.current.answers).toEqual([firstAnswer]));

    act(() => {
      client.dispatchEvent(
        generatePollVoteCastedEvent({ poll: pollData, pollVote: realtimeAnswer }),
      );
    });
    await settle();

    expect(result.current.answers.map(({ id }) => id)).toEqual([
      realtimeAnswer.id,
      firstAnswer.id,
    ]);
    expect(queryAnswersSpy).toHaveBeenCalledTimes(1);
  });
});
