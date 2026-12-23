import { act, renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { AIStates, formatMessage } from 'stream-chat';

import { useIncomingMessageAnnouncements } from '../useIncomingMessageAnnouncements';
import {
  dispatchConnectionRecoveredEvent,
  dispatchMessageDeletedEvent,
  dispatchMessageNewEvent,
  dispatchMessageUpdatedEvent,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../../mock-builders';

import type {
  AIState,
  Attachment,
  Channel,
  Event,
  MessageResponse,
  StreamChat,
} from 'stream-chat';

const { announceMock } = vi.hoisted(() => ({ announceMock: vi.fn() }));

vi.mock('../../useAriaLiveAnnouncer', () => ({
  useAriaLiveAnnouncer: () => announceMock,
}));

const OWN_USER_ID = 'me';
const THREAD_ID = 'thread-a';
const CHECKING_SOURCES: AIState = 'AI_STATE_CHECKING_SOURCES';

const READY = 'Answer from Assistant is ready';
const NEW_MESSAGE = 'New message from Assistant';

const ownUser = generateUser({ id: OWN_USER_ID, name: 'Me' });
const assistant = generateUser({ id: 'assistant', name: 'Assistant' });
const helper = generateUser({ id: 'helper', name: 'Helper' });
const alice = generateUser({ id: 'alice', name: 'Alice' });

const isMessageAIGenerated = ({ user }: { user?: { id: string } | null }) =>
  user?.id === assistant.id || user?.id === helper.id;

const image = fromPartial<Attachment>({
  image_url: 'https://example.com/chart.png',
  type: 'image',
});

const CONTENT: [string, Partial<MessageResponse>][] = [
  ['text', { text: 'Hello' }],
  ['an attachment', { attachments: [image] }],
  ['a poll', { poll_id: 'poll-1' }],
  ['a shared location', { shared_location: fromPartial({ latitude: 1, longitude: 2 }) }],
];

const createAnswer = (overrides: Partial<MessageResponse> = {}) =>
  generateMessage({ id: 'answer', text: '', user: assistant, ...overrides });

type HookParams = Parameters<typeof useIncomingMessageAnnouncements>[0];

describe('useHeldAIAnswers', () => {
  let client: StreamChat;
  let channel: Channel;
  let otherChannel: Channel;

  const renderAnnouncements = (initialProps: Partial<HookParams> = {}) =>
    renderHook(
      (props: Partial<HookParams>) =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          messagePaginator: (props.channel ?? channel).messagePaginator,
          ownUserId: OWN_USER_ID,
          ...props,
        }),
      { initialProps },
    );

  const dispatch = (event: Partial<Event>) =>
    act(() => client.dispatchEvent(fromPartial<Event>({ cid: channel.cid, ...event })));

  const receive = (message: MessageResponse, target = channel) =>
    act(() => dispatchMessageNewEvent(client, message, target));

  const update = (
    message: MessageResponse,
    changes: Partial<MessageResponse>,
    target = channel,
  ) => act(() => dispatchMessageUpdatedEvent(client, { ...message, ...changes }, target));

  const setAIState = (aiState: AIState, message?: MessageResponse, target = channel) =>
    dispatch({
      ai_state: aiState,
      cid: target.cid,
      message_id: message?.id,
      type: 'ai_indicator.update',
      user: message?.user ?? undefined,
    } as Partial<Event>);

  const clear = (user = assistant, target = channel) =>
    dispatch({ cid: target.cid, type: 'ai_indicator.clear', user });

  const clearWithoutUser = () => dispatch({ type: 'ai_indicator.clear' });

  const stop = () => dispatch({ type: 'ai_indicator.stop', user: ownUser });

  const run = (answers: MessageResponse[], target = channel) =>
    answers.forEach((answer) => {
      receive(answer, target);
      setAIState(AIStates.Generating, answer, target);
      update(answer, { text: 'Partial answer' }, target);
    });

  const flushThrottle = () => act(() => vi.advanceTimersByTime(1000));

  const expectAnnounced = (...messages: string[]) => {
    flushThrottle();
    expect(announceMock.mock.calls.map(([message]) => message)).toEqual(messages);
  };

  const ENDINGS: [string, (answer: MessageResponse) => void, string][] = [
    ['ai_indicator.clear', () => clear(), READY],
    ['the idle state', (answer) => setAIState(AIStates.Idle, answer), READY],
    ['ai_indicator.stop', () => stop(), NEW_MESSAGE],
    ['the error state', (answer) => setAIState(AIStates.Error, answer), NEW_MESSAGE],
  ];

  beforeEach(async () => {
    ({
      channels: [channel, otherChannel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        { channel: { id: 'first', type: 'messaging' } },
        { channel: { id: 'second', type: 'messaging' } },
      ],
      customUser: ownUser,
    }));
    client.threads.registerSubscriptions();
    announceMock.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    client.threads.unregisterSubscriptions();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('with one answer', () => {
    it.each(ENDINGS)(
      'announces the held answer once on %s',
      (_, endRun, announcement) => {
        const answer = createAnswer();
        renderAnnouncements();

        run([answer]);
        expectAnnounced();

        endRun(answer);
        expectAnnounced(announcement);

        update(answer, { text: 'Full answer, edited' });
        clear();
        expectAnnounced(announcement);
      },
    );

    it('says nothing about an answer that ends empty, until its content arrives', () => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Thinking, answer);
      clear();
      expectAnnounced();

      update(answer, { text: 'Something went wrong' });
      expectAnnounced(NEW_MESSAGE);
    });

    it('says nothing about an answer deleted while it ran', () => {
      const answer = createAnswer();
      renderAnnouncements();

      run([answer]);
      dispatch({
        hard_delete: true,
        message: { ...answer, cid: channel.cid },
        type: 'message.deleted',
      } as Partial<Event>);
      clear();

      expectAnnounced();
    });

    it('announces an answer that arrives while the list shows older messages', () => {
      const answer = createAnswer();
      channel.messagePaginator.setItems({
        cursor: { headward: 'older', tailward: null },
        isFirstPage: false,
        valueOrFactory: [
          formatMessage(generateMessage({ cid: channel.cid, id: 'older', user: alice })),
        ],
      });
      renderAnnouncements();

      receive(answer);
      expect(channel.messagePaginator.items?.map(({ id }) => id)).toEqual(['older']);
      update(answer, { text: 'Full answer' });

      expectAnnounced(NEW_MESSAGE);
    });

    it('keeps holding an answer when the idle state names another message', () => {
      const answer = createAnswer();
      renderAnnouncements();

      run([answer]);
      setAIState(AIStates.Idle, createAnswer({ id: 'thread-answer' }));
      update(answer, { text: 'Partial answer, longer' });
      expectAnnounced();

      setAIState(AIStates.Idle, answer);
      expectAnnounced(READY);
    });

    it('announces a partial answer as a new message when the connection recovers', () => {
      renderAnnouncements();

      run([createAnswer()]);
      act(() => dispatchConnectionRecoveredEvent(client));

      expectAnnounced(NEW_MESSAGE);
    });

    it.each(CONTENT)(
      'announces an answer without a run as a new message once %s arrives',
      (_, content) => {
        const answer = createAnswer();
        renderAnnouncements();

        receive(answer);
        update(answer, {});
        expectAnnounced();

        update(answer, content);
        expectAnnounced(NEW_MESSAGE);
      },
    );
  });

  describe('with several answers at once', () => {
    const first = createAnswer({ id: 'first' });
    const second = createAnswer({ id: 'second' });
    const helperAnswer = createAnswer({ id: 'helper-answer', user: helper });

    it('waits for both answers of one user, but not for the answer of another user', () => {
      renderAnnouncements();

      run([first, second, helperAnswer]);
      clear(helper);
      expectAnnounced('Answer from Helper is ready');

      clear();
      expectAnnounced('Answer from Helper is ready');

      clear();
      expectAnnounced('Answer from Helper is ready', '2 new messages');
    });

    it('does not count a clear without a user as an ending of a certain user', () => {
      renderAnnouncements();

      run([first, second, helperAnswer]);
      clearWithoutUser();
      clear();
      expectAnnounced();

      clear();
      expectAnnounced('2 new messages', 'Answer from Helper is ready');
    });

    it('does not call an answer ready when one of two unnamed endings is an error', () => {
      const announcedAnswer = createAnswer({ id: 'announced', text: 'Hello' });
      renderAnnouncements();

      run([announcedAnswer, first]);
      expectAnnounced(NEW_MESSAGE);

      clearWithoutUser();
      setAIState(AIStates.Error);
      expectAnnounced(NEW_MESSAGE, NEW_MESSAGE);
    });

    it('announces only the answer that the error state names', () => {
      renderAnnouncements();

      run([first, second]);
      setAIState(AIStates.Error, first);
      update(second, { text: 'Partial answer, longer' });
      expectAnnounced(NEW_MESSAGE);

      clear();
      expectAnnounced(NEW_MESSAGE, READY);
    });

    it('announces every answer on a stop, also after one was cleared', () => {
      renderAnnouncements();

      run([first, second, helperAnswer]);
      clear();
      expectAnnounced();

      stop();
      expectAnnounced('3 new messages');

      run([createAnswer({ id: 'next' })]);
      clear();
      expectAnnounced('3 new messages', READY);
    });

    it('does not wait for an answer that was deleted while it ran', () => {
      renderAnnouncements();

      run([first, second]);
      act(() =>
        dispatchMessageDeletedEvent(client, { ...first, type: 'deleted' }, channel),
      );
      clear();

      expectAnnounced(READY);
    });

    it('does not wait for a message of a person that the indicator names', () => {
      const question = generateMessage({ id: 'question', text: 'Why?', user: ownUser });
      renderAnnouncements();

      receive(question);
      setAIState(AIStates.Thinking, question);
      run([first]);
      clearWithoutUser();

      expectAnnounced(READY);
    });
  });

  describe('when the list mounts while a run is going', () => {
    it('forgets the newest answer when no update for it arrived before the run ended', () => {
      const answer = createAnswer({ text: 'Earlier answer' });
      receive(answer);
      setAIState(AIStates.Generating);
      renderAnnouncements();

      clear();
      update(answer, { text: 'Earlier answer, edited' });

      expectAnnounced();
    });

    it.each<[string, AIState, MessageResponse]>([
      ['no run is going', AIStates.Idle, createAnswer()],
      [
        'it is not AI-generated',
        AIStates.Generating,
        generateMessage({ id: 'not-ai', text: '', user: alice }),
      ],
    ])('does not hold the newest message when %s', (_, aiState, message) => {
      receive(message);
      setAIState(aiState);
      renderAnnouncements();

      update(message, { text: 'Hello' });
      clear();

      expectAnnounced();
    });
  });

  describe('when the list switches', () => {
    it('keeps the runs of the channel it leaves out of the next one', () => {
      const nextAnswers = [
        createAnswer({ id: 'next-1' }),
        createAnswer({ id: 'next-2' }),
      ];
      const { rerender } = renderAnnouncements();

      run([createAnswer({ id: 'first' }), createAnswer({ id: 'second' })]);
      clear();
      rerender({ channel: otherChannel });
      run(nextAnswers, otherChannel);
      clear(assistant, otherChannel);
      expectAnnounced();

      clear(assistant, otherChannel);
      expectAnnounced('2 new messages');
    });

    it('announces an answer that still runs when it comes back to its channel', () => {
      const answer = createAnswer();
      const { rerender } = renderAnnouncements();

      receive(answer);
      setAIState(CHECKING_SOURCES, answer);
      rerender({ channel: otherChannel });
      rerender({});
      update(answer, { text: 'Full answer' });
      clear();

      expectAnnounced(READY);
    });
  });

  it('announces a thread reply from the thread list only', () => {
    const thread = client.threads.ensure({
      channel,
      parentMessage: generateMessage({ cid: channel.cid, id: THREAD_ID }),
    });
    renderAnnouncements({ activeThreadId: THREAD_ID });
    renderAnnouncements({
      activeThreadId: THREAD_ID,
      messagePaginator: thread.messagePaginator,
      threadList: true,
    });

    run([createAnswer({ parent_id: THREAD_ID })]);
    clear();

    expectAnnounced(READY);
  });

  it('announces nothing after it unmounts', () => {
    const { unmount } = renderAnnouncements();

    run([createAnswer()]);
    unmount();
    clear();

    expectAnnounced();
  });
});
