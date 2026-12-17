import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';
import { PollVotesPaginator } from 'stream-chat';
import type {
  Poll,
  PollOptionVotesQueryParams,
  PollVoteResponseData,
  StreamChat,
} from 'stream-chat';

import { usePollOptionVotesPagination } from '../usePollOptionVotesPagination';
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
const [firstOption, secondOption] = pollData.options;

const VOTED_AT = '2024-10-22T15:58:27.756166Z';

const generateVote = (
  id: string,
  optionId: string,
  createdAt = VOTED_AT,
  updatedAt = createdAt,
) =>
  ({
    created_at: createdAt,
    id,
    option_id: optionId,
    poll_id: pollData.id,
    updated_at: updatedAt,
    user: { id: `${id}-voter`, name: `${id} voter` },
    user_id: `${id}-voter`,
  }) as unknown as PollVoteResponseData;

const firstOptionVote = generateVote('first-option-vote', firstOption.id);
const firstOptionRealtimeVote = generateVote(
  'first-option-realtime-vote',
  firstOption.id,
  '2024-10-23T09:00:00.000000Z',
);
const secondOptionVote = generateVote('second-option-vote', secondOption.id);

const NEWEST_FIRST = [{ direction: -1, field: 'created_at' }];

const votesPage = (
  votes: PollVoteResponseData[],
  cursors: { next?: string; prev?: string } = {},
): Promise<QueryPollVotesResult> =>
  Promise.resolve({ duration: '', votes, ...cursors } as QueryPollVotesResult);

const votesOfOption = (optionId: unknown) =>
  optionId === firstOption.id ? [firstOptionVote] : [secondOptionVote];

const paramsOfOption = (
  optionId: string,
  options?: PollOptionVotesQueryParams['options'],
): PollOptionVotesQueryParams => ({ filter: { option_id: optionId }, options });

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

const renderOptionVotesPagination = async ({
  getPaginationParams,
  initialOptionId = firstOption.id,
  queryPollVotes,
  reactStrictMode = false,
}: {
  getPaginationParams?: (optionId: string) => PollOptionVotesQueryParams;
  initialOptionId?: string;
  queryPollVotes: QueryPollVotes;
  reactStrictMode?: boolean;
}) => {
  const { client, queryPollVotesSpy, wrapper } = await setUpPoll(queryPollVotes);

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
    {
      initialProps: { paginationParams: paramsOfOption(initialOptionId) },
      reactStrictMode,
      wrapper,
    },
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

const dispatchVote = (client: StreamChat, vote: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent(generatePollVoteCastedEvent({ poll: pollData, pollVote: vote }));
  });
};

const dispatchChangedVote = (client: StreamChat, vote: PollVoteResponseData) => {
  act(() => {
    client.dispatchEvent({
      ...generatePollVoteCastedEvent({ poll: pollData, pollVote: vote }),
      type: 'poll.vote_changed',
    });
  });
};

const voteIds = (votes: PollVoteResponseData[]) => votes.map(({ id }) => id);

describe('usePollOptionVotesPagination', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the limit of paginationParams.options on the next page and adds its cursor', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([firstOptionVote], { next: 'next-cursor' }))
      .mockImplementationOnce(() => votesPage([]));
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => paramsOfOption(optionId, { limit: 3 }),
      queryPollVotes,
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    await act(() => result.current.loadMore());

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[0]).toEqual([
      { poll_id: pollData.id },
      { filter: { option_id: firstOption.id }, limit: 3, sort: NEWEST_FIRST },
    ]);
    expect(queryPollVotesSpy.mock.calls[1][1]).toEqual({
      filter: { option_id: firstOption.id },
      limit: 3,
      next: 'next-cursor',
      sort: NEWEST_FIRST,
    });
  });

  it('sends no limit on any page when paginationParams.options has none', async () => {
    const queryPollVotes = vi
      .fn<QueryPollVotes>()
      .mockImplementationOnce(() => votesPage([firstOptionVote], { next: 'next-cursor' }))
      .mockImplementationOnce(() => votesPage([]));
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      queryPollVotes,
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    await act(() => result.current.loadMore());

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[0][1]).not.toHaveProperty('limit');
    expect(queryPollVotesSpy.mock.calls[1][1]).not.toHaveProperty('limit');
    expect(queryPollVotesSpy.mock.calls[1][1]?.next).toBe('next-cursor');
  });

  it('breaks ties of newest first by paginationParams.sort', async () => {
    const byVoter = [{ direction: 1, field: 'user_id' }];
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => ({
        filter: { option_id: optionId },
        sort: byVoter,
      }),
      queryPollVotes: () => votesPage([firstOptionVote]),
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    expect(queryPollVotesSpy.mock.calls[0][1]?.sort).toEqual([
      ...NEWEST_FIRST,
      ...byVoter,
    ]);
  });

  it('starts at the newest page when paginationParams.options holds a cursor', async () => {
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) =>
        paramsOfOption(optionId, { limit: 3, next: 'mid-list-cursor' }),
      queryPollVotes: () => votesPage([firstOptionVote]),
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    expect(queryPollVotesSpy.mock.calls[0][1]).toEqual({
      filter: { option_id: firstOption.id },
      limit: 3,
      sort: NEWEST_FIRST,
    });
  });

  it('lists a new vote after a further page that returns prev', async () => {
    const newerVote = generateVote(
      'newer-vote',
      firstOption.id,
      '2024-01-03T00:00:00.000000Z',
    );
    const olderVote = generateVote(
      'older-vote',
      firstOption.id,
      '2024-01-02T00:00:00.000000Z',
    );
    const realtimeVote = generateVote(
      'realtime-vote',
      firstOption.id,
      '2024-02-01T00:00:00.000000Z',
    );
    const { client, result } = await renderOptionVotesPagination({
      queryPollVotes: (_path, request) =>
        request?.next
          ? votesPage([olderVote], { prev: 'prev-cursor' })
          : votesPage([newerVote], { next: 'next-cursor' }),
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([newerVote]));
    await act(() => result.current.loadMore());

    dispatchVote(client, realtimeVote);

    expect(voteIds(result.current.votes)).toEqual([
      realtimeVote.id,
      newerVote.id,
      olderVote.id,
    ]);
  });

  it('keeps a vote moved to another option while the first page loads out of the list', async () => {
    const { page, releasePage } = holdPage();
    const { client, queryPollVotesSpy, result } = await renderOptionVotesPagination({
      queryPollVotes: () => page,
    });
    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(1));

    dispatchChangedVote(
      client,
      generateVote(
        firstOptionVote.id,
        secondOption.id,
        VOTED_AT,
        '2024-11-01T00:00:00.000000Z',
      ),
    );
    await releasePage([firstOptionRealtimeVote, firstOptionVote]);

    expect(voteIds(result.current.votes)).toEqual([firstOptionRealtimeVote.id]);
  });

  it('lists a vote moved into an option with no votes after a vote cast there', async () => {
    const castVote = generateVote(
      'cast-vote',
      firstOption.id,
      '2024-10-03T00:00:00.000000Z',
    );
    const movedVote = generateVote(
      'moved-vote',
      firstOption.id,
      '2024-10-02T00:00:00.000000Z',
      '2024-10-04T00:00:00.000000Z',
    );
    const { client, queryPollVotesSpy, result } = await renderOptionVotesPagination({
      queryPollVotes: () => votesPage([]),
    });
    await vi.waitFor(() => expect(queryPollVotesSpy).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(result.current.loading).toBe(false));

    dispatchVote(client, castVote);
    dispatchChangedVote(client, movedVote);

    expect(voteIds(result.current.votes)).toEqual([castVote.id, movedVote.id]);
  });

  it('starts over with a new query when remounted for another option', async () => {
    const { queryPollVotesSpy, wrapper } = await setUpPoll((_path, request) =>
      votesPage(votesOfOption(request?.filter?.option_id)),
    );
    const firstList = renderHook(
      () =>
        usePollOptionVotesPagination({
          paginationParams: paramsOfOption(firstOption.id),
        }),
      { wrapper },
    );
    await vi.waitFor(() =>
      expect(firstList.result.current.votes).toEqual([firstOptionVote]),
    );
    firstList.unmount();

    const remountedList = renderHook(
      () =>
        usePollOptionVotesPagination({
          paginationParams: paramsOfOption(secondOption.id),
        }),
      { wrapper },
    );

    await vi.waitFor(() =>
      expect(remountedList.result.current.votes).toEqual([secondOptionVote]),
    );
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]?.filter).toEqual({
      option_id: secondOption.id,
    });
  });

  it('starts over with a new query when remounted for the same option with other params', async () => {
    const { queryPollVotesSpy, wrapper } = await setUpPoll((_path, request) =>
      votesPage(request?.filter?.user_id ? [firstOptionRealtimeVote] : [firstOptionVote]),
    );
    const firstList = renderHook(
      () =>
        usePollOptionVotesPagination({
          paginationParams: paramsOfOption(firstOption.id),
        }),
      { wrapper },
    );
    await vi.waitFor(() =>
      expect(firstList.result.current.votes).toEqual([firstOptionVote]),
    );
    firstList.unmount();

    const remountedList = renderHook(
      () =>
        usePollOptionVotesPagination({
          paginationParams: {
            filter: {
              option_id: firstOption.id,
              user_id: firstOptionRealtimeVote.user_id,
            },
            options: { limit: 3 },
          },
        }),
      { wrapper },
    );

    await vi.waitFor(() =>
      expect(remountedList.result.current.votes).toEqual([firstOptionRealtimeVote]),
    );
    expect(queryPollVotesSpy).toHaveBeenCalledTimes(2);
    expect(queryPollVotesSpy.mock.calls[1][1]).toEqual({
      filter: { option_id: firstOption.id, user_id: firstOptionRealtimeVote.user_id },
      limit: 3,
      sort: NEWEST_FIRST,
    });
  });

  it('returns the error of a failed query', async () => {
    const queryError = new Error('votes failed');
    const { result } = await renderOptionVotesPagination({
      queryPollVotes: () => Promise.reject(queryError),
    });

    await vi.waitFor(() => expect(result.current.error).toBe(queryError));
  });

  it('stops taking votes once unmounted', async () => {
    const { client, result, unmount } = await renderOptionVotesPagination({
      queryPollVotes: () => votesPage([firstOptionVote]),
    });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));
    unmount();
    const ingestItemSpy = vi.spyOn(PollVotesPaginator.prototype, 'ingestItem');

    dispatchVote(client, firstOptionRealtimeVote);

    expect(ingestItemSpy).not.toHaveBeenCalled();
  });

  it('sends one first query when mounted in StrictMode', async () => {
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      queryPollVotes: () => votesPage([firstOptionVote]),
      reactStrictMode: true,
    });

    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));
    await settle();

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps listing the option it mounted with when the caller passes another option', async () => {
    const { client, queryPollVotesSpy, rerender, result } =
      await renderOptionVotesPagination({
        queryPollVotes: (_path, request) =>
          votesPage(votesOfOption(request?.filter?.option_id), { next: 'next-cursor' }),
      });
    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));

    rerender({ paginationParams: paramsOfOption(secondOption.id) });
    act(() => {
      client.dispatchEvent(
        generatePollVoteCastedEvent({ pollVote: firstOptionRealtimeVote }),
      );
    });
    await settle();

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);
    expect(result.current.votes).toEqual([firstOptionRealtimeVote, firstOptionVote]);
  });

  it('queries once when inline paginationParams hold a clock date that changes on every render', async () => {
    let clockTime = Date.UTC(2024, 0, 1);
    const { queryPollVotesSpy, result } = await renderOptionVotesPagination({
      getPaginationParams: (optionId) => ({
        filter: { created_at: { $lte: new Date((clockTime += 1)) }, option_id: optionId },
      }),
      queryPollVotes: () => votesPage([firstOptionVote]),
    });

    await vi.waitFor(() => expect(result.current.votes).toEqual([firstOptionVote]));
    await settle();

    expect(queryPollVotesSpy).toHaveBeenCalledTimes(1);
  });
});
