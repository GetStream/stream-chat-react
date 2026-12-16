import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { Poll } from 'stream-chat';
import type { PollOptionVotesQueryParams, PollVoteResponseData } from 'stream-chat';

import { usePollOptionVotesPagination } from '../usePollOptionVotesPagination';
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

type QueryOptionVotesResult = Awaited<ReturnType<Poll['queryOptionVotes']>>;

const pollData = generatePoll();
const [firstOption, secondOption] = pollData.options;

const generateVote = (id: string, optionId: string) =>
  ({
    created_at: '2024-10-22T15:58:27.756166Z',
    id,
    option_id: optionId,
    poll_id: pollData.id,
    updated_at: '2024-10-22T15:58:27.756166Z',
    user: { id: `${id}-voter`, name: `${id} voter` },
    user_id: `${id}-voter`,
  }) as unknown as PollVoteResponseData;

const firstOptionVote = generateVote('first-option-vote', firstOption.id);
const firstOptionRealtimeVote = generateVote(
  'first-option-realtime-vote',
  firstOption.id,
);
const secondOptionVote = generateVote('second-option-vote', secondOption.id);

const votesPage = (
  votes: PollVoteResponseData[],
  next?: string,
): Promise<QueryOptionVotesResult> =>
  Promise.resolve({ duration: '', next, votes } as QueryOptionVotesResult);

const votesOfOption = (optionId: string) =>
  optionId === firstOption.id ? [firstOptionVote] : [secondOptionVote];

const paramsOfOption = (
  optionId: string,
  options?: PollOptionVotesQueryParams['options'],
): PollOptionVotesQueryParams => ({ filter: { option_id: optionId }, options });

const MAX_RENDERS_BEFORE_STABLE_PARAMS = 50;

const renderOptionVotesPagination = async ({
  getPaginationParams,
  initialOptionId = firstOption.id,
  queryOptionVotes,
}: {
  getPaginationParams?: (optionId: string) => PollOptionVotesQueryParams;
  initialOptionId?: string;
  queryOptionVotes: Poll['queryOptionVotes'];
}) => {
  const client = await getTestClientWithUser(generateUser());
  const poll = new Poll({ client, poll: pollData });
  const queryOptionVotesSpy = vi
    .spyOn(poll, 'queryOptionVotes')
    .mockImplementation(queryOptionVotes);

  const wrapper = ({ children }: PropsWithChildren) => (
    <ChatProvider value={mockChatContext({ client })}>
      <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
        <PollProvider poll={poll}>{children}</PollProvider>
      </TranslationProvider>
    </ChatProvider>
  );

  let renderCount = 0;
  let lastParams: PollOptionVotesQueryParams | undefined;
  const paramsOfRender = (paginationParams: PollOptionVotesQueryParams) => {
    if (!getPaginationParams) return paginationParams;
    renderCount += 1;
    const keepsLastParams = renderCount > MAX_RENDERS_BEFORE_STABLE_PARAMS;
    const optionId = paginationParams.filter.option_id;
    if (!lastParams || !keepsLastParams || lastParams.filter.option_id !== optionId) {
      lastParams = getPaginationParams(optionId);
    }
    return lastParams;
  };

  const result = renderHook(
    ({ paginationParams }: { paginationParams: PollOptionVotesQueryParams }) =>
      usePollOptionVotesPagination({
        paginationParams: paramsOfRender(paginationParams),
      }),
    { initialProps: { paginationParams: paramsOfOption(initialOptionId) }, wrapper },
  );

  return { ...result, client, queryOptionVotesSpy };
};

const settle = () => act(() => Promise.resolve());

describe('usePollOptionVotesPagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the limit of paginationParams.options on the next page and adds its cursor', async () => {
    const queryOptionVotes = vi
      .fn<Poll['queryOptionVotes']>()
      .mockImplementationOnce(() => votesPage([firstOptionVote], 'next-cursor'))
      .mockImplementationOnce(() => votesPage([]));
    const { queryOptionVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => paramsOfOption(optionId, { limit: 3 }),
      queryOptionVotes,
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    await act(() => result.current.loadMore());

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryOptionVotesSpy.mock.calls[0][0]?.options).toEqual({ limit: 3 });
    expect(queryOptionVotesSpy.mock.calls[1][0]?.options).toEqual({
      limit: 3,
      next: 'next-cursor',
    });
  });

  it('sends no limit on any page when paginationParams.options has none', async () => {
    const queryOptionVotes = vi
      .fn<Poll['queryOptionVotes']>()
      .mockImplementationOnce(() => votesPage([firstOptionVote], 'next-cursor'))
      .mockImplementationOnce(() => votesPage([]));
    const { queryOptionVotesSpy, result } = await renderOptionVotesPagination({
      queryOptionVotes,
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    await act(() => result.current.loadMore());

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryOptionVotesSpy.mock.calls[0][0]?.options?.limit).toBeUndefined();
    expect(queryOptionVotesSpy.mock.calls[1][0]?.options).toEqual({
      next: 'next-cursor',
    });
  });

  it('keeps listing the option it mounted with when the caller passes another option', async () => {
    const { client, queryOptionVotesSpy, rerender, result } =
      await renderOptionVotesPagination({
        queryOptionVotes: ({ filter }) =>
          votesPage(votesOfOption(filter.option_id), 'next-cursor'),
      });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    rerender({ paginationParams: paramsOfOption(secondOption.id) });
    act(() => {
      client.dispatchEvent(
        generatePollVoteCastedEvent({ pollVote: firstOptionRealtimeVote }),
      );
    });
    await settle();

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(1);
    expect(result.current.votes).toEqual([firstOptionRealtimeVote, firstOptionVote]);
  });

  it('does not query again when re-rendered with new paginationParams of the same values', async () => {
    const { queryOptionVotesSpy, rerender, result } = await renderOptionVotesPagination({
      queryOptionVotes: () => votesPage([firstOptionVote], 'next-cursor'),
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));
    const votesBeforeRerender = result.current.votes;

    rerender({ paginationParams: paramsOfOption(firstOption.id) });
    await settle();

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(1);
    expect(result.current.votes).toBe(votesBeforeRerender);
  });

  it('queries a failing first page once when paginationParams are created on every render', async () => {
    const queryOptionVotes = vi
      .fn<Poll['queryOptionVotes']>()
      .mockImplementationOnce(() => Promise.reject(new Error('votes failed')))
      .mockImplementation(() => new Promise<QueryOptionVotesResult>(() => {}));
    const { queryOptionVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => paramsOfOption(optionId),
      queryOptionVotes,
    });

    await vi.waitFor(() => expect(result.current.error).toBeDefined());
    await settle();
    await settle();

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(1);
  });

  it('queries once when inline paginationParams hold a clock date that changes on every render', async () => {
    let clockTime = Date.UTC(2024, 0, 1);
    const { queryOptionVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => ({
        filter: { created_at: { $lte: new Date((clockTime += 1)) }, option_id: optionId },
      }),
      queryOptionVotes: () => votesPage([firstOptionVote]),
    });

    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));
    await settle();

    expect(queryOptionVotesSpy).toHaveBeenCalledTimes(1);
  });
});
