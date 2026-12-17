import { act, renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { StateStore } from '@stream-io/state-store';
import { AIStates } from 'stream-chat';

import { useIncomingMessageAnnouncements } from '../useIncomingMessageAnnouncements';

import type {
  AIState,
  Attachment,
  Channel,
  ChannelState,
  Event,
  LocalMessage,
  MessagePaginator,
} from 'stream-chat';
import { convertDateToTimestamp } from '../../../../mock-builders';

const { announceMock, tMock } = vi.hoisted(() => ({
  announceMock: vi.fn(),
  tMock: vi.fn((key: string, second?: unknown, third?: unknown) => {
    const defaultValue = typeof second === 'string' ? second : undefined;
    const options = ((typeof second === 'object' ? second : third) ?? {}) as Record<
      string,
      unknown
    >;
    let template = defaultValue;
    if (template === undefined && typeof options.count === 'number') {
      template = (
        options.count === 1 ? options.defaultValue_one : options.defaultValue_other
      ) as string | undefined;
    }
    template ??= options.defaultValue as string | undefined;
    template ??= key;
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, name: string) => {
      const value = options[name];
      return value === undefined || value === null ? whole : String(value);
    });
  }),
}));

vi.mock('../../useAriaLiveAnnouncer', () => ({
  useAriaLiveAnnouncer: () => announceMock,
}));

vi.mock('../../../../context/TranslationContext', () => ({
  useTranslationContext: () => ({ t: tMock }),
}));

const createMessage = ({
  attachments,
  id,
  parentId,
  text,
  userId,
  userName,
}: {
  attachments?: Attachment[];
  id: string;
  parentId?: string;
  text?: string;
  userId: string;
  userName?: string;
}) =>
  fromPartial<LocalMessage>({
    attachments,
    created_at: convertDateToTimestamp(new Date('2026-04-22T10:00:00.000Z')),
    id,
    parent_id: parentId,
    status: 'received',
    text,
    type: 'regular',
    user: { id: userId, name: userName },
  });

const AI_ANSWER_EVENT_TYPES = [
  'ai_indicator.clear',
  'ai_indicator.stop',
  'ai_indicator.update',
  'connection.recovered',
  'message.deleted',
  'message.updated',
] as const;

const CLIENT_EVENT_TYPES: Event['type'][] = ['connection.recovered'];

const createEmitter = () => {
  const handlersByType = new Map<string, Set<(event: Event) => void>>();
  const on = vi.fn((eventType: string, handler: (event: Event) => void) => {
    const handlers = handlersByType.get(eventType) ?? new Set();
    handlers.add(handler);
    handlersByType.set(eventType, handlers);

    return {
      unsubscribe: () => handlers.delete(handler),
    };
  });
  const dispatch = (event: Event) =>
    handlersByType.get(event.type)?.forEach((handler) => handler(event));
  const countHandlers = (type: Event['type']) => handlersByType.get(type)?.size ?? 0;

  return { countHandlers, dispatch, on };
};

const createMessagePaginator = (messages: LocalMessage[]) =>
  fromPartial<MessagePaginator>({ items: messages });

const createChannelMock = ({ aiState = AIStates.Idle }: { aiState?: AIState } = {}) => {
  const channelEmitter = createEmitter();
  const clientEmitter = createEmitter();
  const state = new StateStore<{ aiState: AIState }>({ aiState });
  const channel = fromPartial<Channel>({
    cid: 'messaging:test-channel',
    getClient: () => fromPartial({ on: clientEmitter.on }),
    on: channelEmitter.on,
    state: fromPartial<ChannelState>(state),
  });

  const emitterOf = (type: Event['type']) =>
    CLIENT_EVENT_TYPES.includes(type) ? clientEmitter : channelEmitter;

  const emit = (type: Event['type'], payload: Partial<Event> = {}) =>
    emitterOf(type).dispatch(fromPartial<Event>({ ...payload, type } as Partial<Event>));

  const emitMessageNew = (message: LocalMessage, cid?: string) =>
    emit('message.new', {
      message: fromPartial(message),
      user: message.user,
      ...(typeof cid !== 'undefined' ? { cid } : {}),
    });

  const emitMessageUpdated = (message: LocalMessage) =>
    emit('message.updated', { message: fromPartial(message), user: message.user });

  const setAIState = (aiState: AIState) => state.partialNext({ aiState });

  const countHandlers = (type: Event['type']) => emitterOf(type).countHandlers(type);

  return { channel, countHandlers, emit, emitMessageNew, emitMessageUpdated, setAIState };
};

const isMessageAIGenerated = () => true;

const createEmptyAnswer = (id = 'ai-answer') =>
  createMessage({ id, text: '', userId: 'assistant', userName: 'Assistant' });

const createAnswer = (text = 'Full answer') =>
  createMessage({ id: 'ai-answer', text, userId: 'assistant', userName: 'Assistant' });

const advanceThrottle = () =>
  act(() => {
    vi.advanceTimersByTime(1000);
  });

describe('useIncomingMessageAnnouncements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces incoming message.new events for channel list', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(
      createMessage({ id: 'm-1', userId: 'alice', userName: 'Alice' }),
      'messaging:test-channel',
    );

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Alice');
  });

  it('announces incoming message.new events even when cid is absent', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(
      createMessage({
        id: 'm-no-cid',
        userId: 'alice',
        userName: 'Alice',
      }),
      undefined,
    );

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Alice');
  });

  it("doesn't announce own incoming events", () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(
      createMessage({ id: 'm-1', userId: 'me', userName: 'Me' }),
      'messaging:test-channel',
    );

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('throttles and batches multiple message.new events within one second', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(
      createMessage({ id: 'm-1', userId: 'alice', userName: 'Alice' }),
      'messaging:test-channel',
    );
    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenLastCalledWith('New message from Alice');

    emitMessageNew(
      createMessage({ id: 'm-2', userId: 'bob', userName: 'Bob' }),
      'messaging:test-channel',
    );
    emitMessageNew(
      createMessage({ id: 'm-3', userId: 'charlie', userName: 'Charlie' }),
      'messaging:test-channel',
    );
    expect(announceMock).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(announceMock).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(announceMock).toHaveBeenCalledTimes(2);
    expect(announceMock).toHaveBeenLastCalledWith('2 new messages');
  });

  it('avoids duplicate announcements with simultaneous channel and thread message lists', () => {
    const { channel, emitMessageNew } = createChannelMock();
    const threadId = 'thread-1';

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: threadId,
        channel,
        ownUserId: 'me',
      }),
    );

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: threadId,
        channel,
        ownUserId: 'me',
        threadList: true,
      }),
    );

    emitMessageNew(
      createMessage({
        id: 'thread-reply',
        parentId: threadId,
        userId: 'alice',
        userName: 'Alice',
      }),
      'messaging:test-channel',
    );
    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenLastCalledWith('New message from Alice');

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    emitMessageNew(
      createMessage({
        id: 'channel-message',
        userId: 'bob',
        userName: 'Bob',
      }),
      'messaging:test-channel',
    );
    expect(announceMock).toHaveBeenCalledTimes(2);
    expect(announceMock).toHaveBeenLastCalledWith('New message from Bob');
  });

  it('passes isMessageAIGenerated the message in its local shape', () => {
    const { channel, emitMessageNew } = createChannelMock();
    const isLocalAIMessage = vi.fn(() => true);

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated: isLocalAIMessage,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(createEmptyAnswer());

    expect(isLocalAIMessage).toHaveBeenCalledWith(
      expect.objectContaining({ updated_at: expect.any(Number) }),
    );
  });

  it('holds an empty AI-generated message until ai_indicator.clear, then announces that the answer is ready once', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    advanceThrottle();
    expect(announceMock).not.toHaveBeenCalled();

    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('announces a pending answer on ai_indicator.stop', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.stop');

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('announces a pending answer as a new message when ai_indicator.update reports the error state', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.update', { ai_state: AIStates.Error });

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('does not announce a pending answer on ai_indicator.update with the thinking or generating state', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.update', { ai_state: AIStates.Thinking });
    emit('ai_indicator.update', { ai_state: AIStates.Generating });
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('announces a pending answer as a new message when its text arrives while no AI indicator is running', () => {
    const { channel, emitMessageNew, emitMessageUpdated } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emitMessageUpdated(
      createMessage({ id: 'ai-answer', text: 'Hello', userId: 'assistant' }),
    );

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it.each<[string, Partial<LocalMessage>]>([
    [
      'an attachment',
      {
        attachments: [
          fromPartial<Attachment>({
            image_url: 'https://example.com/a.png',
            type: 'image',
          }),
        ],
      },
    ],
    ['a poll', { poll_id: 'poll-1' }],
    [
      'a shared location',
      { shared_location: fromPartial({ latitude: 1, longitude: 2 }) },
    ],
  ])(
    'announces a pending answer as a new message when an update brings only %s while no AI indicator is running',
    (_, content) => {
      const { channel, emitMessageNew, emitMessageUpdated } = createChannelMock();

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          ownUserId: 'me',
        }),
      );

      emitMessageNew(createEmptyAnswer());
      emitMessageUpdated({ ...createEmptyAnswer(), ...content });

      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
    },
  );

  it.each([AIStates.ExternalSources, AIStates.Generating, AIStates.Thinking])(
    'keeps holding an answer whose text arrives in the %s state until ai_indicator.clear',
    (aiState) => {
      const { channel, emit, emitMessageNew, emitMessageUpdated, setAIState } =
        createChannelMock();

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          ownUserId: 'me',
        }),
      );

      emitMessageNew(createEmptyAnswer());
      setAIState(aiState);
      emitMessageUpdated(
        createMessage({ id: 'ai-answer', text: 'Hello', userId: 'assistant' }),
      );
      advanceThrottle();
      expect(announceMock).not.toHaveBeenCalled();

      setAIState(AIStates.Idle);
      emit('ai_indicator.clear');

      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
    },
  );

  it('keeps holding an answer whose update is still empty', () => {
    const { channel, emitMessageNew, emitMessageUpdated } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emitMessageUpdated(createEmptyAnswer());
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('ignores updates of messages it does not hold', () => {
    const { channel, emitMessageUpdated } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageUpdated(
      createMessage({ id: 'm-1', text: 'Edited', userId: 'alice', userName: 'Alice' }),
    );
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('announces a pending answer as a new message when the connection recovers', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('connection.recovered');
    advanceThrottle();
    emitMessageNew(createEmptyAnswer('ai-answer-2'));
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledTimes(2);
    expect(announceMock).toHaveBeenNthCalledWith(1, 'New message from Assistant');
    expect(announceMock).toHaveBeenNthCalledWith(2, 'Answer from Assistant is ready');
  });

  it('drops a pending answer when its message is deleted', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('message.deleted', { message: fromPartial(createEmptyAnswer()) });
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('keeps holding an answer when another message is deleted', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('message.deleted', {
      message: fromPartial(
        createMessage({ id: 'm-1', text: 'Hi', userId: 'bob', userName: 'Bob' }),
      ),
    });
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('announces a filled answer once even when later updates and an ai_indicator.clear follow', () => {
    const { channel, emit, emitMessageNew, emitMessageUpdated } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emitMessageUpdated(
      createMessage({ id: 'ai-answer', text: 'Hello', userId: 'assistant' }),
    );
    advanceThrottle();
    emitMessageUpdated(
      createMessage({ id: 'ai-answer', text: 'Hello, edited', userId: 'assistant' }),
    );
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('announces an AI-generated message with attachments at once as a new message', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(
      createMessage({
        attachments: [
          fromPartial<Attachment>({
            image_url: 'https://example.com/chart.png',
            type: 'image',
          }),
        ],
        id: 'ai-answer',
        text: '',
        userId: 'assistant',
        userName: 'Assistant',
      }),
    );

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it.each<[string, Partial<LocalMessage>]>([
    ['a poll', { poll_id: 'poll-1' }],
    [
      'a shared location',
      { shared_location: fromPartial({ latitude: 1, longitude: 2 }) },
    ],
  ])(
    'announces an AI-generated message with %s at once as a new message',
    (_, content) => {
      const { channel, emitMessageNew } = createChannelMock();

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          ownUserId: 'me',
        }),
      );

      emitMessageNew({ ...createEmptyAnswer(), ...content });

      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
    },
  );

  it('announces an AI-generated message that arrives with text at once', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(
      createMessage({
        id: 'ai-answer',
        text: 'Here is the answer',
        userId: 'assistant',
        userName: 'Assistant',
      }),
    );

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('announces an empty message at once without isMessageAIGenerated', () => {
    const { channel, emitMessageNew } = createChannelMock();

    renderHook(() => useIncomingMessageAnnouncements({ channel, ownUserId: 'me' }));

    emitMessageNew(createEmptyAnswer());

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('announces an AI answer only once', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('collapses several AI answers that finish together into the new messages count', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer('ai-answer-1'));
    emitMessageNew(createEmptyAnswer('ai-answer-2'));
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('2 new messages');
  });

  it('keeps a pending AI answer when isMessageAIGenerated changes identity', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    const { rerender } = renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated: () => true,
        ownUserId: 'me',
      }),
    );

    emitMessageNew(createEmptyAnswer());
    rerender();
    emitMessageNew(
      createMessage({ id: 'm-1', text: 'Hello', userId: 'alice', userName: 'Alice' }),
    );
    emit('ai_indicator.clear');
    rerender();
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(2);
    expect(announceMock).toHaveBeenNthCalledWith(1, 'New message from Alice');
    expect(announceMock).toHaveBeenNthCalledWith(2, 'Answer from Assistant is ready');
  });

  it('drops pending AI answers when the channel changes', () => {
    const first = createChannelMock();
    const second = createChannelMock();

    const { rerender } = renderHook(
      ({ channel }) =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          ownUserId: 'me',
        }),
      { initialProps: { channel: first.channel } },
    );

    first.emitMessageNew(createEmptyAnswer());
    rerender({ channel: second.channel });
    first.emit('ai_indicator.clear');
    second.emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('drops pending AI answers when the thread list switches to another thread', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    const { rerender } = renderHook(
      ({ activeThreadId }) =>
        useIncomingMessageAnnouncements({
          activeThreadId,
          channel,
          isMessageAIGenerated,
          ownUserId: 'me',
          threadList: true,
        }),
      { initialProps: { activeThreadId: 'thread-a' } },
    );

    emitMessageNew(
      createMessage({
        id: 'answer-a',
        parentId: 'thread-a',
        text: '',
        userId: 'assistant',
        userName: 'Assistant',
      }),
    );
    rerender({ activeThreadId: 'thread-b' });
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('announces an empty AI reply of the active thread from the thread list only', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();
    const threadId = 'thread-1';

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: threadId,
        channel,
        isMessageAIGenerated,
        ownUserId: 'me',
      }),
    );
    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: threadId,
        channel,
        isMessageAIGenerated,
        ownUserId: 'me',
        threadList: true,
      }),
    );

    emitMessageNew(
      createMessage({
        id: 'ai-reply',
        parentId: threadId,
        text: '',
        userId: 'assistant',
        userName: 'Assistant',
      }),
    );
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('does not hold an empty AI answer of the channel in the thread list', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: 'thread-1',
        channel,
        isMessageAIGenerated,
        ownUserId: 'me',
        threadList: true,
      }),
    );

    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('does not hold an empty AI answer from another channel', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    emitMessageNew(createEmptyAnswer(), 'messaging:other-channel');
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it.each([AIStates.ExternalSources, AIStates.Generating, AIStates.Thinking])(
    'holds the newest AI-generated message when it mounts in the %s state and announces it on ai_indicator.clear after an update for it',
    (aiState) => {
      const { channel, emit, emitMessageUpdated } = createChannelMock({ aiState });

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          messagePaginator: createMessagePaginator([createEmptyAnswer()]),
          ownUserId: 'me',
        }),
      );
      emitMessageUpdated(createAnswer());
      advanceThrottle();
      expect(announceMock).not.toHaveBeenCalled();

      emit('ai_indicator.clear');

      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
    },
  );

  it('announces an answer held on mount as a new message when its first update arrives after the indicator went idle', () => {
    const { channel, emitMessageUpdated, setAIState } = createChannelMock({
      aiState: AIStates.Generating,
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createEmptyAnswer()]),
        ownUserId: 'me',
      }),
    );
    setAIState(AIStates.Idle);
    emitMessageUpdated(createAnswer());

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('keeps holding an empty answer when the predicate no longer matches its update', () => {
    const { channel, emitMessageUpdated, setAIState } = createChannelMock({
      aiState: AIStates.Generating,
    });
    const isMessageAIGeneratedOnce = vi
      .fn()
      .mockReturnValueOnce(true)
      .mockReturnValue(false);

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated: isMessageAIGeneratedOnce,
        messagePaginator: createMessagePaginator([createEmptyAnswer()]),
        ownUserId: 'me',
      }),
    );
    setAIState(AIStates.Idle);
    emitMessageUpdated(createEmptyAnswer());
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();

    emitMessageUpdated(createAnswer());

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('holds the newest AI-generated message that already has text when it mounts while the answer runs', () => {
    const { channel, emit, emitMessageUpdated } = createChannelMock({
      aiState: AIStates.Generating,
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createAnswer('Partial answer')]),
        ownUserId: 'me',
      }),
    );
    emitMessageUpdated(createAnswer());
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('does not announce the AI-generated message it held on mount when no update for it arrives before the answer ends', () => {
    const { channel, emit, emitMessageUpdated } = createChannelMock({
      aiState: AIStates.Generating,
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createAnswer()]),
        ownUserId: 'me',
      }),
    );
    emitMessageUpdated(
      createMessage({
        id: 'thread-reply',
        parentId: 'ai-answer',
        text: 'Reply',
        userId: 'assistant',
      }),
    );
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('forgets the AI-generated message it held on mount when the answer ends, so a later edit is not announced', () => {
    const { channel, emit, emitMessageUpdated, setAIState } = createChannelMock({
      aiState: AIStates.Generating,
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createAnswer()]),
        ownUserId: 'me',
      }),
    );
    emit('ai_indicator.clear');
    setAIState(AIStates.Idle);
    emitMessageUpdated(createAnswer('Edited answer'));
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('announces only the AI answer that arrives empty after mount, not the newest message held on mount without an update', () => {
    const { channel, emit, emitMessageNew, emitMessageUpdated } = createChannelMock({
      aiState: AIStates.Thinking,
    });
    const nextAnswer = createMessage({
      id: 'next-answer',
      text: '',
      userId: 'assistant-2',
      userName: 'Assistant 2',
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createAnswer()]),
        ownUserId: 'me',
      }),
    );
    emitMessageNew(nextAnswer);
    emitMessageUpdated({ ...nextAnswer, text: 'Next answer' });
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant 2 is ready');
  });

  it.each([
    ['no AI indicator runs', AIStates.Idle, createEmptyAnswer(), isMessageAIGenerated],
    [
      'the message is not AI-generated',
      AIStates.Generating,
      createEmptyAnswer(),
      () => false,
    ],
    [
      'the message is the user’s own',
      AIStates.Generating,
      createMessage({ id: 'own', text: '', userId: 'me' }),
      isMessageAIGenerated,
    ],
    [
      'the message is a thread reply',
      AIStates.Generating,
      createMessage({ id: 'reply', parentId: 'thread-1', text: '', userId: 'assistant' }),
      isMessageAIGenerated,
    ],
  ])(
    'does not hold the newest message when it mounts while %s',
    (_, aiState, message, isMessageAIGeneratedForTest) => {
      const { channel, emit, emitMessageUpdated } = createChannelMock({ aiState });

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated: isMessageAIGeneratedForTest,
          messagePaginator: createMessagePaginator([message]),
          ownUserId: 'me',
        }),
      );
      emitMessageUpdated({ ...message, text: 'Hello' });
      emit('ai_indicator.clear');
      advanceThrottle();

      expect(announceMock).not.toHaveBeenCalled();
    },
  );

  it('holds the newest AI-generated message of the channel it switches to while that answer runs', () => {
    const first = createChannelMock();
    const second = createChannelMock({ aiState: AIStates.Generating });
    const messagePaginator = createMessagePaginator([createEmptyAnswer()]);

    const { rerender } = renderHook(
      ({ channel }) =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          messagePaginator,
          ownUserId: 'me',
        }),
      { initialProps: { channel: first.channel } },
    );
    rerender({ channel: second.channel });
    second.emitMessageUpdated(createAnswer());
    second.emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('holds the newest reply of the thread the thread list switches to while that answer runs', () => {
    const { channel, emit, emitMessageUpdated, setAIState } = createChannelMock();
    const reply = createMessage({
      id: 'reply-b',
      parentId: 'thread-b',
      text: '',
      userId: 'assistant',
      userName: 'Assistant',
    });

    const { rerender } = renderHook(
      ({ activeThreadId, messagePaginator }) =>
        useIncomingMessageAnnouncements({
          activeThreadId,
          channel,
          isMessageAIGenerated,
          messagePaginator,
          ownUserId: 'me',
          threadList: true,
        }),
      {
        initialProps: {
          activeThreadId: 'thread-a',
          messagePaginator: createMessagePaginator([]),
        },
      },
    );
    setAIState(AIStates.Generating);
    rerender({
      activeThreadId: 'thread-b',
      messagePaginator: createMessagePaginator([reply]),
    });
    emitMessageUpdated({ ...reply, text: 'Reply' });
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('holds the newest reply of its thread when the thread list mounts while the answer runs', () => {
    const { channel, emit, emitMessageUpdated } = createChannelMock({
      aiState: AIStates.Generating,
    });
    const reply = createMessage({
      id: 'reply',
      parentId: 'thread-1',
      text: '',
      userId: 'assistant',
      userName: 'Assistant',
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: 'thread-1',
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([reply]),
        ownUserId: 'me',
        threadList: true,
      }),
    );
    emitMessageUpdated({ ...reply, text: 'Reply' });
    emit('ai_indicator.clear');

    expect(announceMock).toHaveBeenCalledWith('Answer from Assistant is ready');
  });

  it('does not hold a newest message outside its thread when the thread list mounts while the answer runs', () => {
    const { channel, emit, emitMessageUpdated } = createChannelMock({
      aiState: AIStates.Generating,
    });

    renderHook(() =>
      useIncomingMessageAnnouncements({
        activeThreadId: 'thread-1',
        channel,
        isMessageAIGenerated,
        messagePaginator: createMessagePaginator([createEmptyAnswer()]),
        ownUserId: 'me',
        threadList: true,
      }),
    );
    emitMessageUpdated(createAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });

  it('does not hold an AI answer it already announced when its effect runs again while the answer runs', () => {
    const answer = createAnswer('Partial answer');
    const { channel, emit, emitMessageNew, emitMessageUpdated, setAIState } =
      createChannelMock();

    const { rerender } = renderHook(
      ({ activeThreadId }: { activeThreadId: string }) =>
        useIncomingMessageAnnouncements({
          activeThreadId,
          channel,
          isMessageAIGenerated,
          messagePaginator: createMessagePaginator([answer]),
          ownUserId: 'me',
        }),
      { initialProps: { activeThreadId: 'thread-1' } },
    );
    setAIState(AIStates.Generating);
    emitMessageNew(answer);
    rerender({ activeThreadId: 'thread-2' });
    advanceThrottle();
    emitMessageUpdated(createAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
    expect(announceMock).toHaveBeenCalledWith('New message from Assistant');
  });

  it('does not hold an AI answer again when its message.new arrives after the answer was announced', () => {
    const { channel, emit, emitMessageNew } = createChannelMock();

    renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );
    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();
    emitMessageNew(createEmptyAnswer());
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the connection recovers', 'connection.recovered', {}],
    [
      'ai_indicator.update reports the error state',
      'ai_indicator.update',
      { ai_state: AIStates.Error },
    ],
  ] as const)(
    'drops the AI-generated message it held on mount without an update when %s',
    (_, type, payload) => {
      const { channel, emit, emitMessageUpdated, setAIState } = createChannelMock({
        aiState: AIStates.Generating,
      });

      renderHook(() =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          messagePaginator: createMessagePaginator([createAnswer()]),
          ownUserId: 'me',
        }),
      );
      emit(type, payload);
      setAIState(AIStates.Idle);
      emitMessageUpdated(createAnswer('Edited answer'));
      advanceThrottle();

      expect(announceMock).not.toHaveBeenCalled();
    },
  );

  it('announces an empty answer held before the list switches channel and back while it runs', () => {
    const first = createChannelMock();
    const second = createChannelMock();
    const answer = createEmptyAnswer();

    const { rerender } = renderHook(
      ({ channel, messagePaginator }) =>
        useIncomingMessageAnnouncements({
          channel,
          isMessageAIGenerated,
          messagePaginator,
          ownUserId: 'me',
        }),
      {
        initialProps: {
          channel: first.channel,
          messagePaginator: createMessagePaginator([]),
        },
      },
    );
    first.setAIState(AIStates.Thinking);
    first.emitMessageNew(answer);
    rerender({ channel: second.channel, messagePaginator: createMessagePaginator([]) });
    rerender({
      channel: first.channel,
      messagePaginator: createMessagePaginator([answer]),
    });
    first.setAIState(AIStates.Generating);
    first.emitMessageUpdated(createAnswer());
    first.emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock.mock.calls).toEqual([['Answer from Assistant is ready']]);
  });

  it('announces an empty reply held before the thread list switches thread and back while it runs', () => {
    const { channel, emit, emitMessageNew, emitMessageUpdated, setAIState } =
      createChannelMock();
    const reply = createMessage({
      id: 'reply-a',
      parentId: 'thread-a',
      text: '',
      userId: 'assistant',
      userName: 'Assistant',
    });

    const { rerender } = renderHook(
      ({ activeThreadId, messagePaginator }) =>
        useIncomingMessageAnnouncements({
          activeThreadId,
          channel,
          isMessageAIGenerated,
          messagePaginator,
          ownUserId: 'me',
          threadList: true,
        }),
      {
        initialProps: {
          activeThreadId: 'thread-a',
          messagePaginator: createMessagePaginator([]),
        },
      },
    );
    setAIState(AIStates.Thinking);
    emitMessageNew(reply);
    rerender({
      activeThreadId: 'thread-b',
      messagePaginator: createMessagePaginator([]),
    });
    rerender({
      activeThreadId: 'thread-a',
      messagePaginator: createMessagePaginator([reply]),
    });
    setAIState(AIStates.Generating);
    emitMessageUpdated({ ...reply, text: 'Reply' });
    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock.mock.calls).toEqual([['Answer from Assistant is ready']]);
  });

  it('unsubscribes the AI answer handlers on unmount', () => {
    const { channel, countHandlers, emit, emitMessageNew } = createChannelMock();

    const { unmount } = renderHook(() =>
      useIncomingMessageAnnouncements({ channel, isMessageAIGenerated, ownUserId: 'me' }),
    );

    AI_ANSWER_EVENT_TYPES.forEach((type) => expect(countHandlers(type)).toBe(1));

    emitMessageNew(createEmptyAnswer());
    unmount();

    AI_ANSWER_EVENT_TYPES.forEach((type) => expect(countHandlers(type)).toBe(0));

    emit('ai_indicator.clear');
    advanceThrottle();

    expect(announceMock).not.toHaveBeenCalled();
  });
});
