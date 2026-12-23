import { act, renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { AIStates, formatMessage } from 'stream-chat';

import { useIncomingMessageAnnouncements } from '../useIncomingMessageAnnouncements';
import {
  dispatchChannelTruncatedEvent,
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
  Thread,
} from 'stream-chat';

const { announceMock } = vi.hoisted(() => ({ announceMock: vi.fn() }));

vi.mock('../../useAriaLiveAnnouncer', () => ({
  useAriaLiveAnnouncer: () => announceMock,
}));

const OWN_USER_ID = 'me';
const THREAD_ID = 'thread-a';
const OTHER_THREAD_ID = 'thread-b';
const CHECKING_SOURCES: AIState = 'AI_STATE_CHECKING_SOURCES';

const RUNNING_AI_STATES = [
  AIStates.ExternalSources,
  AIStates.Generating,
  AIStates.Thinking,
  CHECKING_SOURCES,
];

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

const CONTENT_WITHOUT_TEXT: [string, Partial<MessageResponse>][] = [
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

  const createThread = (id: string) =>
    client.threads.ensure({
      channel,
      parentMessage: generateMessage({ cid: channel.cid, id }),
    });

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

  const threadListProps = (thread: Thread): Partial<HookParams> => ({
    activeThreadId: thread.id,
    messagePaginator: thread.messagePaginator,
    threadList: true,
  });

  const dispatch = (event: Partial<Event>) =>
    act(() => client.dispatchEvent(fromPartial<Event>({ cid: channel.cid, ...event })));

  const receive = (message: MessageResponse, target = channel) =>
    act(() => dispatchMessageNewEvent(client, message, target));

  const update = (message: MessageResponse, changes: Partial<MessageResponse>) =>
    act(() => dispatchMessageUpdatedEvent(client, { ...message, ...changes }, channel));

  const setAIState = (aiState: AIState, message?: MessageResponse) =>
    dispatch({
      ai_state: aiState,
      message_id: message?.id,
      type: 'ai_indicator.update',
      user: message?.user ?? undefined,
    } as Partial<Event>);

  const clear = (user = assistant) => dispatch({ type: 'ai_indicator.clear', user });

  const clearWithoutUser = () => dispatch({ type: 'ai_indicator.clear' });

  const stop = () => dispatch({ type: 'ai_indicator.stop', user: ownUser });

  const recoverConnection = () => act(() => dispatchConnectionRecoveredEvent(client));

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

  describe('when a run ends', () => {
    it.each(ENDINGS)(
      'announces the held answer once on %s',
      (_, endRun, announcement) => {
        const answer = createAnswer();
        renderAnnouncements();

        receive(answer);
        setAIState(AIStates.Generating, answer);
        update(answer, { text: 'Full answer' });
        expectAnnounced();

        endRun(answer);
        expectAnnounced(announcement);

        clear();
        update(answer, { text: 'Full answer, edited' });
        clear();
        expectAnnounced(announcement);
      },
    );

    it.each(ENDINGS)(
      'says nothing about an answer that is still empty on %s, until its content arrives',
      (_, endRun) => {
        const answer = createAnswer();
        renderAnnouncements();

        receive(answer);
        setAIState(AIStates.Thinking, answer);
        endRun(answer);
        expectAnnounced();

        update(answer, { text: 'Something went wrong' });
        expectAnnounced(NEW_MESSAGE);
      },
    );

    it.each<[string, (answer: MessageResponse) => void]>([
      [
        'deleted',
        (answer) =>
          act(() =>
            dispatchMessageDeletedEvent(
              client,
              { ...answer, text: 'Partial answer', type: 'deleted' },
              channel,
            ),
          ),
      ],
      [
        'deleted for good',
        (answer) =>
          dispatch({
            hard_delete: true,
            message: { ...answer, cid: channel.cid },
            type: 'message.deleted',
          } as Partial<Event>),
      ],
      [
        'removed by a channel truncation',
        () => act(() => dispatchChannelTruncatedEvent(client, channel)),
      ],
    ])('says nothing about an answer that was %s while it ran', (_, remove) => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Generating, answer);
      update(answer, { text: 'Partial answer' });
      remove(answer);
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
      clear();

      expectAnnounced(NEW_MESSAGE);
    });
  });

  describe('while a run is going', () => {
    it.each(RUNNING_AI_STATES)('keeps holding an answer in the %s state', (aiState) => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(aiState, answer);
      update(answer, { text: 'Partial answer' });
      expectAnnounced();

      clear();
      expectAnnounced(READY);
    });

    it('keeps holding an answer when the idle state names another message', () => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Generating, answer);
      update(answer, { text: 'Partial answer' });
      setAIState(AIStates.Idle, createAnswer({ id: 'thread-answer' }));
      update(answer, { text: 'Partial answer, longer' });
      expectAnnounced();

      setAIState(AIStates.Idle, answer);
      expectAnnounced(READY);
    });

    it('keeps holding an answer when isMessageAIGenerated changes identity', () => {
      const answer = createAnswer();
      const { rerender } = renderAnnouncements();

      receive(answer);
      rerender({ isMessageAIGenerated: () => true });
      update(answer, { text: 'Hello' });

      expectAnnounced(NEW_MESSAGE);
    });
  });

  describe('with no run going', () => {
    it.each([['text', { text: 'Hello' }], ...CONTENT_WITHOUT_TEXT])(
      'announces a held answer as a new message once %s arrives',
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

    it.each([['text', { text: 'Hello' }], ...CONTENT_WITHOUT_TEXT])(
      'announces an AI-generated message that arrives with %s at once',
      (_, content) => {
        renderAnnouncements();

        receive(createAnswer(content));

        expect(announceMock).toHaveBeenCalledExactlyOnceWith(NEW_MESSAGE);
      },
    );

    it('announces an empty message at once without isMessageAIGenerated', () => {
      renderAnnouncements({ isMessageAIGenerated: undefined });

      receive(createAnswer());

      expect(announceMock).toHaveBeenCalledExactlyOnceWith(NEW_MESSAGE);
    });

    it('ignores updates of messages it does not hold', () => {
      const message = generateMessage({ text: 'Hi', user: alice });
      renderAnnouncements();

      update(message, { text: 'Hi, edited' });

      expectAnnounced();
    });

    it('does not hold an answer it already announced', () => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      update(answer, { text: 'Hello' });
      expectAnnounced(NEW_MESSAGE);

      receive(answer);
      update(answer, { text: 'Hello again' });
      expectAnnounced(NEW_MESSAGE);
    });
  });

  describe('when the connection recovers', () => {
    it('announces an answer with content as a new message, as its run may have been cut off', () => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Generating, answer);
      update(answer, { text: 'Partial answer' });
      recoverConnection();

      expectAnnounced(NEW_MESSAGE);
    });

    it('waits for the content of an answer that is still empty', () => {
      const answer = createAnswer();
      renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Generating, answer);
      clear();
      recoverConnection();
      expectAnnounced();

      update(answer, { text: 'Hello' });
      expectAnnounced(NEW_MESSAGE);
    });
  });

  describe('with two answers at once', () => {
    const first = createAnswer({ id: 'first' });
    const second = createAnswer({ id: 'second' });
    const helperAnswer = createAnswer({ id: 'helper-answer', user: helper });

    const run = (...answers: MessageResponse[]) =>
      answers.forEach((answer) => {
        receive(answer);
        setAIState(AIStates.Generating, answer);
        update(answer, { text: 'Partial answer' });
      });

    it.each<[string, MessageResponse, () => void]>([
      ['two answers of one user', second, () => clear()],
      ['two answers of one user, cleared without a user', second, clearWithoutUser],
      [
        'answers of different users, cleared without a user',
        helperAnswer,
        clearWithoutUser,
      ],
    ])('announces %s only once both have ended', (_, other, endRun) => {
      renderAnnouncements();

      run(first, other);
      endRun();
      update(other, { text: 'Partial answer, longer' });
      setAIState(AIStates.Generating, other);
      update(other, { text: 'Full answer' });
      expectAnnounced();

      endRun();
      expectAnnounced('2 new messages');

      endRun();
      update(first, { text: 'Full answer, edited' });
      expectAnnounced('2 new messages');
    });

    it('waits for the last of three answers of one user', () => {
      const third = createAnswer({ id: 'third' });
      renderAnnouncements();

      run(first, second, third);
      clear();
      clear();
      expectAnnounced();

      clear();
      expectAnnounced('3 new messages');
    });

    it('announces the next answer on its own after two answers ended', () => {
      const next = createAnswer({ id: 'next' });
      renderAnnouncements();

      run(first, second);
      clear();
      clear();
      expectAnnounced('2 new messages');

      run(next);
      clear();
      expectAnnounced('2 new messages', READY);
    });

    it('announces the answer of another user while two answers of one user run', () => {
      renderAnnouncements();

      run(first, second, helperAnswer);
      clear(helper);
      expectAnnounced('Answer from Helper is ready');

      clear();
      expectAnnounced('Answer from Helper is ready');

      clear();
      expectAnnounced('Answer from Helper is ready', '2 new messages');
    });

    it('attributes a clear without a user to the answer whose user did not clear', () => {
      renderAnnouncements();

      run(first, helperAnswer);
      clearWithoutUser();
      expectAnnounced();

      clear(assistant);
      expectAnnounced(READY, 'Answer from Helper is ready');
    });

    it('does not count a clear without a user as an ending of a certain user', () => {
      renderAnnouncements();

      run(first, second, helperAnswer);
      clearWithoutUser();
      clear();
      expectAnnounced();

      clear();
      expectAnnounced('2 new messages', 'Answer from Helper is ready');
    });

    it('announces the cleared answer once the other one fails', () => {
      renderAnnouncements();

      run(first, second);
      clear();
      expectAnnounced();

      setAIState(AIStates.Error, second);
      expectAnnounced(NEW_MESSAGE, READY);
    });

    it('announces only the answer that the error state names', () => {
      renderAnnouncements();

      run(first, second);
      setAIState(AIStates.Error, first);
      update(second, { text: 'Partial answer, longer' });
      expectAnnounced(NEW_MESSAGE);

      clear();
      expectAnnounced(NEW_MESSAGE, READY);
    });

    it('waits for a running answer that arrived with content', () => {
      const answerWithContent = createAnswer({ id: 'with-content', text: 'Hello' });
      renderAnnouncements();

      run(answerWithContent, first);
      expectAnnounced(NEW_MESSAGE);

      clear();
      expectAnnounced(NEW_MESSAGE);

      clear();
      expectAnnounced(NEW_MESSAGE, READY);
    });

    it('waits for a running answer in an open thread', () => {
      createThread(THREAD_ID);
      const reply = createAnswer({ id: 'reply', parent_id: THREAD_ID });
      renderAnnouncements({ activeThreadId: THREAD_ID });

      run(first, reply);
      clear();
      expectAnnounced();

      clear();
      expectAnnounced(READY);
    });

    it('does not wait for an answer that was deleted while it ran', () => {
      renderAnnouncements();

      run(first, second);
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
      run(first);
      clearWithoutUser();

      expectAnnounced(READY);
    });

    it.each<[string, () => void]>([
      ['a stop', () => stop()],
      ['a stop without a user', () => dispatch({ type: 'ai_indicator.stop' })],
      ['the connection recovering', () => recoverConnection()],
    ])('announces every answer on %s, also after one was cleared', (_, endRuns) => {
      renderAnnouncements();

      run(first, second, helperAnswer);
      clear();
      expectAnnounced();

      endRuns();
      expectAnnounced('3 new messages');

      run(createAnswer({ id: 'next' }));
      clear();
      expectAnnounced('3 new messages', READY);
    });

    it('announces each answer when the user who writes it clears the indicator', () => {
      renderAnnouncements();

      run(first, helperAnswer);
      clear(assistant);
      update(helperAnswer, { text: 'Partial answer, longer' });
      expectAnnounced(READY);

      clear(helper);
      expectAnnounced(READY, 'Answer from Helper is ready');
    });

    it('announces each answer when the idle state names it', () => {
      renderAnnouncements();

      run(first, second);
      setAIState(AIStates.Idle, second);
      update(first, { text: 'Partial answer, longer' });
      expectAnnounced(READY);

      setAIState(AIStates.Idle, first);
      expectAnnounced(READY, READY);
    });

    it('announces the answer that has content and keeps waiting for the empty one', () => {
      renderAnnouncements();

      receive(first);
      run(second);
      clear();
      expectAnnounced(READY);

      update(first, { text: 'Hello' });
      expectAnnounced(READY, NEW_MESSAGE);
    });

    it('counts a finished answer together with a message of the same second', () => {
      renderAnnouncements();
      receive(generateMessage({ text: 'Hi', user: alice }));

      run(first);
      clear();
      receive(generateMessage({ text: 'Hi again', user: alice }));

      expectAnnounced('New message from Alice', '2 new messages');
    });
  });

  describe('when the list mounts while a run is going', () => {
    it.each(RUNNING_AI_STATES)(
      'announces the newest answer in the %s state after an update for it',
      (aiState) => {
        const answer = createAnswer();
        receive(answer);
        setAIState(aiState, answer);
        renderAnnouncements();

        update(answer, { text: 'Full answer' });
        expectAnnounced();

        clear();
        expectAnnounced(READY);
      },
    );

    it.each<[string, () => void]>([
      ['ai_indicator.clear', () => clear()],
      ['ai_indicator.stop', () => stop()],
      ['the connection recovering', () => recoverConnection()],
    ])(
      'forgets the newest answer on %s when no update for it arrived, as it may not be the running one',
      (_, endRun) => {
        const answer = createAnswer({ text: 'Earlier answer' });
        receive(answer);
        setAIState(AIStates.Generating);
        renderAnnouncements();

        endRun();
        clear();
        update(answer, { text: 'Earlier answer, edited' });

        expectAnnounced();
      },
    );

    it('announces only the answer that arrives after it mounted', () => {
      const answer = createAnswer({ id: 'next-answer', user: helper });
      receive(createAnswer({ text: 'Earlier answer' }));
      setAIState(AIStates.Thinking);
      renderAnnouncements();

      receive(answer);
      update(answer, { text: 'Next answer' });
      dispatch({ type: 'ai_indicator.clear' });

      expectAnnounced('Answer from Helper is ready');
    });

    it.each<[string, AIState, MessageResponse]>([
      ['no run is going', AIStates.Idle, createAnswer()],
      [
        'it is not AI-generated',
        AIStates.Generating,
        generateMessage({ id: 'not-ai', text: '', user: alice }),
      ],
      [
        'it is the own message',
        AIStates.Generating,
        generateMessage({ id: 'own', text: '', user: ownUser }),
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
    it('forgets the answers of the channel it leaves', () => {
      const answer = createAnswer();
      const { rerender } = renderAnnouncements();

      receive(answer);
      rerender({ channel: otherChannel });
      update(answer, { text: 'Full answer' });
      clear();

      expectAnnounced();
    });

    it('announces an answer that still runs when it comes back to its channel', () => {
      const answer = createAnswer();
      const { rerender } = renderAnnouncements();

      receive(answer);
      setAIState(AIStates.Thinking, answer);
      rerender({ channel: otherChannel });
      rerender({});
      update(answer, { text: 'Full answer' });
      clear();

      expectAnnounced(READY);
    });

    it('does not hold an answer it already announced', () => {
      const answer = createAnswer({ text: 'Partial answer' });
      const { rerender } = renderAnnouncements({ activeThreadId: THREAD_ID });

      receive(answer);
      setAIState(AIStates.Generating, answer);
      rerender({ activeThreadId: OTHER_THREAD_ID });
      update(answer, { text: 'Full answer' });
      clear();

      expectAnnounced(NEW_MESSAGE);
    });
  });

  describe('in a thread', () => {
    it('announces a reply from the thread list only', () => {
      const thread = createThread(THREAD_ID);
      const reply = createAnswer({ parent_id: THREAD_ID });
      renderAnnouncements({ activeThreadId: THREAD_ID });
      renderAnnouncements(threadListProps(thread));

      receive(reply);
      setAIState(AIStates.Generating, reply);
      update(reply, { text: 'Reply' });
      clear();

      expectAnnounced(READY);
    });

    it('does not hold an answer of the channel in the thread list', () => {
      const answer = createAnswer();
      renderAnnouncements(threadListProps(createThread(THREAD_ID)));

      receive(answer);
      update(answer, { text: 'Full answer' });
      clear();

      expectAnnounced();
    });

    it('forgets the replies of the thread it leaves, and holds one that still runs when it comes back', () => {
      const thread = createThread(THREAD_ID);
      const otherThread = createThread(OTHER_THREAD_ID);
      const reply = createAnswer({ parent_id: THREAD_ID });
      const { rerender } = renderAnnouncements(threadListProps(thread));

      receive(reply);
      setAIState(AIStates.Generating, reply);
      rerender(threadListProps(otherThread));
      update(reply, { text: 'Partial reply' });
      expectAnnounced();

      rerender(threadListProps(thread));
      update(reply, { text: 'Reply' });
      clear();
      expectAnnounced(READY);
    });
  });

  it('ignores the answers of another channel', () => {
    const answer = createAnswer();
    renderAnnouncements();

    receive(answer, otherChannel);
    clear();

    expectAnnounced();
  });

  it('announces nothing after it unmounts', () => {
    const answer = createAnswer();
    const { unmount } = renderAnnouncements();

    receive(answer);
    update(answer, {});
    unmount();
    update(answer, { text: 'Full answer' });
    clear();
    recoverConnection();

    expectAnnounced();
  });
});
