import type React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';

import { Message } from '../Message';
import { MessageUI } from '../MessageUI';

import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { WithComponents } from '../../../context';
import { useMessageContext } from '../../../context/MessageContext';
import type { MessageContextValue } from '../../../context/MessageContext';
import {
  generateMessage,
  generatePoll,
  generateReaction,
  generateUser,
  getOrCreateChannelApi,
  getTestClientWithUser,
  initClientWithChannels,
  useMockedApis,
} from '../../../mock-builders';
import { mockedApiResponse } from '../../../mock-builders/api/utils';
import { generateChannel } from '../../../mock-builders/generator/channel';
import { defaultReactionOptions } from '../../Reactions';
import type {
  ChannelConfigWithInfo,
  Channel as ChannelType,
  StreamChat,
  UserMuteResponse,
} from 'stream-chat';
import type { ComponentContextValue } from '../../../context';
import type { MessageProps } from '../types';

vi.mock('../../ChatView', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../ChatView')>();
  return {
    ...actual,
    useChatViewContext: vi.fn(() => ({
      activeView: 'channels',
      setActiveView: vi.fn(),
    })),
    useThreadsViewContext: vi.fn(() => ({
      activeThread: undefined,
      setActiveThread: vi.fn(),
    })),
  };
});

const alice = generateUser({ id: 'alice', image: 'alice-avatar.jpg', name: 'alice' });
const bob = generateUser({ image: 'bob-avatar.jpg', name: 'bob' });

const sendAction = vi.fn();
const sendReaction = vi.fn();
const deleteReaction = vi.fn();
const mouseEventMock = fromPartial<React.BaseSyntheticEvent>({
  preventDefault: vi.fn(() => {}),
});

const CustomMessageUIComponent = vi.fn(({ contextCallback }) => {
  const messageContext = useMessageContext();
  contextCallback(messageContext);
  return <div>Message</div>;
});

// Channel from the most recent render, so tests can spy on channel.messagePaginator etc.
let lastChannel: ChannelType;

const capabilitiesObjectToArray = (capabilities: Record<string, boolean> = {}) =>
  Object.keys(capabilities).filter((key) => capabilities[key]);

// Renders under real <Chat>/<Channel> providers. Capabilities come from the channel's
// `own_capabilities` and the membership role.
async function renderComponent({
  channelActionOpts = {},
  channelConfig = { replies: true },
  channelStateOpts = {},
  clientOpts,
  components,
  contextCallback = () => {},
  message,
  props = {},
  renderer = render,
}: {
  channelActionOpts?: Record<string, unknown>;
  channelConfig?: Partial<ChannelConfigWithInfo>;
  channelStateOpts?: Record<string, any>;
  clientOpts?: { client?: StreamChat };
  components?: Partial<ComponentContextValue>;
  contextCallback?: (ctx: Record<string, unknown>) => void;
  message: any;
  props?: Partial<MessageProps> & Record<string, unknown>;
  renderer?: typeof render;
  [key: string]: unknown;
}) {
  const {
    channelCapabilities = { 'send-reaction': true },
    channelConfig: channelConfigOverride,
    mutes,
    state: stateOverrides,
    type = 'messaging',
  } = channelStateOpts;

  const own_capabilities = capabilitiesObjectToArray(channelCapabilities);
  const config = (channelConfigOverride ?? channelConfig) as ChannelConfigWithInfo;

  let channel: ChannelType;
  let client: StreamChat;

  if (clientOpts?.client) {
    client = clientOpts.client;
    const channelData = generateChannel({
      channel: { config, own_capabilities, type } as any,
    });
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useMockedApis(client, [getOrCreateChannelApi(channelData)]);
    channel = client.channel(type, channelData.channel.id);
    await channel.watch();
    client.channelServerConfigsStore.partialNext({
      configs: { ...client.channelServerConfigs, [channel.cid]: config as never },
    });
  } else {
    ({
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [{ channel: { config, own_capabilities, type } } as any],
      customUser: alice,
    }));
  }

  // Applies membership, members and watchers overrides to the channel state.
  if (stateOverrides) {
    if (stateOverrides.membership) {
      channel.state.membership = {
        ...channel.state.membership,
        ...stateOverrides.membership,
      };
    }
    if (stateOverrides.members) channel.state.members = stateOverrides.members;
    if (stateOverrides.watchers) channel.state.watchers = stateOverrides.watchers;
  }

  if (mutes && client.user) {
    client.user = { ...client.user, mutes };
    client.mutedUsers = mutes;
  }

  // Reactions go through the client, actions through the channel.
  vi.spyOn(client, 'sendReaction').mockImplementation(sendReaction as any);
  vi.spyOn(client, 'deleteReaction').mockImplementation(deleteReaction as any);
  vi.spyOn(channel, 'sendAction').mockImplementation(sendAction as any);

  lastChannel = channel;

  // Built once, so a rerender changes only the message props and exercises the memo bail-out.
  const overrides = {
    MessageUI: () => <CustomMessageUIComponent contextCallback={contextCallback} />,
    reactionOptions: defaultReactionOptions,
    ...components,
  };
  const renderTree = (messageProps: typeof props) => (
    <Chat client={client}>
      <Channel channel={channel}>
        <WithComponents overrides={overrides}>
          <Message
            message={message}
            onMentionsClick={channelActionOpts.onMentionsClick as any}
            onMentionsHover={channelActionOpts.onMentionsHover as any}
            openThread={channelActionOpts.openThread as any}
            {...messageProps}
          />
        </WithComponents>
      </Channel>
    </Chat>
  );

  const result = renderer(renderTree(props));
  return {
    ...result,
    rerenderWithProps: (nextProps: typeof props) =>
      result.rerender(renderTree(nextProps)),
  };
}

function renderComponentWithMessage(
  props: Partial<MessageProps> & Record<string, unknown> = {},
  channelStateOpts: Record<string, any> = {},
  channelConfig: Partial<ChannelConfigWithInfo> = { replies: true },
) {
  const message = generateMessage();
  return renderComponent({ channelConfig, channelStateOpts, message, props });
}

describe('<Message /> component', () => {
  beforeEach(vi.clearAllMocks);
  afterEach(cleanup);

  describe('default translation view', () => {
    it('is translated for a poll message', async () => {
      let context: Record<string, unknown> = {};
      const poll = generatePoll({ id: 'poll-default-view' });
      await renderComponent({
        contextCallback: (ctx) => (context = ctx),
        message: generateMessage({ poll, poll_id: poll.id, text: '' }),
      });
      expect(context.translationView).toBe('translated');
    });

    it('is original for a message with neither i18n nor a poll', async () => {
      let context: Record<string, unknown> = {};
      await renderComponent({
        contextCallback: (ctx) => (context = ctx),
        message: generateMessage({
          i18n: undefined,
          poll: undefined,
          poll_id: undefined,
        }),
      });
      expect(context.translationView).toBe('original');
    });
  });

  it('should not pass custom props to its Message child component', async () => {
    await renderComponentWithMessage({
      customProp: 'some custom prop',
    });

    expect(CustomMessageUIComponent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        customProp: 'some custom prop',
      }),
      {},
    );
  });

  it("should warn if message's own reactions contain a reaction from a different user then the currently active one", async () => {
    const reaction = generateReaction({ user: bob });
    const message = generateMessage({ own_reactions: [reaction] });
    let context: MessageContextValue;

    vi.spyOn(console, 'warn').mockImplementationOnce(() => null);

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    context.handleReaction();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining(
        'message.own_reactions contained reactions from a different user',
      ),
    );
  });

  it('should delete own reaction from channel if it was already there', async () => {
    const reaction = generateReaction({ user: alice });
    const message = generateMessage({ own_reactions: [reaction] });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await context.handleReaction(reaction.type);
    expect(deleteReaction).toHaveBeenCalledWith({
      id: message.id,
      type: reaction.type,
    });
  });

  it('should send reaction', async () => {
    const reaction = generateReaction({ user: bob });
    const message = generateMessage({ own_reactions: [] });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await context.handleReaction(reaction.type);
    expect(sendReaction).toHaveBeenCalledWith(
      { id: message.id },
      {
        reaction: {
          emoji_code: '❤️',
          type: reaction.type,
        },
      },
    );
  });

  it('should rollback reaction if channel update fails', async () => {
    const reaction = generateReaction({ user: bob });
    const message = generateMessage({ own_reactions: [] });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    lastChannel.messagePaginator.ingestItem({ ...message, cid: lastChannel.cid });
    let rejectRequest: () => void = () => undefined;
    sendReaction.mockImplementationOnce(
      () => new Promise((_, reject) => (rejectRequest = reject)),
    );

    const pending = context.handleReaction(reaction.type);
    expect(
      lastChannel.getClient().messageStore.get(message.id)?.own_reactions,
    ).toHaveLength(1);
    rejectRequest();
    await pending;
    expect(sendReaction).toHaveBeenCalledWith(
      { id: message.id },
      expect.objectContaining({
        reaction: expect.objectContaining({ type: reaction.type }),
      }),
    );
    expect(lastChannel.getClient().messageStore.get(message.id)?.own_reactions).toEqual(
      [],
    );
  });

  it('should update message after an action', async () => {
    const currentMessage = generateMessage();
    const updatedMessage = generateMessage();
    const action = { name: 'action', value: 'value' };
    let context: MessageContextValue;

    sendAction.mockImplementationOnce(() => Promise.resolve({ message: updatedMessage }));

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message: currentMessage,
    });

    const ingestSpy = vi.spyOn(lastChannel.messagePaginator, 'ingestItem');

    await context.handleAction(action.name, action.value, mouseEventMock);

    expect(sendAction).toHaveBeenCalledWith(currentMessage.id, {
      [action.name]: action.value,
    });
    expect(ingestSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: updatedMessage.id }),
    );
  });

  it('should fallback to original message after an action fails', async () => {
    const currentMessage = generateMessage({ user: bob });
    const action = { name: 'action', value: 'value' };
    let context: MessageContextValue;

    sendAction.mockImplementationOnce(() => Promise.resolve(undefined));

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message: currentMessage,
    });

    const removeItemSpy = vi.spyOn(lastChannel.messagePaginator, 'removeItem');

    await context.handleAction(action.name, action.value, mouseEventMock);

    expect(sendAction).toHaveBeenCalledWith(currentMessage.id, {
      [action.name]: action.value,
    });
    expect(removeItemSpy).toHaveBeenCalledWith({
      item: expect.objectContaining({ id: currentMessage.id }),
    });
  });

  it('should handle retry', async () => {
    const message = generateMessage();
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    const retrySpy = vi
      .spyOn(lastChannel.messageOperations, 'retry')
      .mockResolvedValue(undefined as any);

    await context.handleRetry(message);
    expect(retrySpy).toHaveBeenCalledWith({
      localMessage: expect.objectContaining({ id: message.id }),
    });
  });

  it('does not reject when a retry fails again', async () => {
    const message = generateMessage();
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    vi.spyOn(lastChannel.messageOperations, 'retry').mockRejectedValue(
      new Error('still failing'),
    );

    await expect(context.handleRetry(message)).resolves.toBeUndefined();
    expect(lastChannel.getClient().notifications.notifications).toHaveLength(0);
  });

  it('says the message can no longer be edited when a resent edit is past the edit window', async () => {
    // Failed, but with a confirmed text update: an edit that failed, not a send.
    const message = generateMessage({
      message_text_updated_at: new Date(),
      status: 'failed',
      text: 'edited',
    });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    const client = lastChannel.getClient();
    const update = vi.spyOn(client, 'updateMessage');
    useMockedApis(client, [
      mockedApiResponse(
        { code: 142, message: 'This message can no longer be edited' },
        'post',
        403,
      ),
    ]);

    await act(async () => {
      await expect(context.handleRetry(message)).resolves.toBeUndefined();
    });

    expect(update).toHaveBeenCalledTimes(1);
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: 'You can no longer edit this message',
        severity: 'info',
        type: 'validation:message:edit:window-expired',
      }),
    ]);
  });

  it('should trigger channel mentions handler when there is one set and user clicks on a mention', async () => {
    const message = generateMessage({ mentioned_users: [bob] });
    const onMentionsClick = vi.fn(() => {});
    let context: MessageContextValue;

    await renderComponent({
      channelActionOpts: { onMentionsClick },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    context.onMentionsClickMessage?.(mouseEventMock);
    expect(onMentionsClick).toHaveBeenCalledWith(mouseEventMock, message);
  });

  it('should trigger channel mentions hover on mentions hover', async () => {
    const message = generateMessage({ mentioned_users: [bob] });
    const onMentionsHover = vi.fn(() => {});
    let context: MessageContextValue;

    await renderComponent({
      channelActionOpts: { onMentionsHover },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    context.onMentionsHoverMessage?.(mouseEventMock);
    expect(onMentionsHover).toHaveBeenCalledWith(mouseEventMock, message);
  });

  it('should leave the mention handlers undefined when none is set', async () => {
    const message = generateMessage({ mentioned_users: [bob] });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    expect(context.onMentionsClickMessage).toBeUndefined();
    expect(context.onMentionsHoverMessage).toBeUndefined();
  });

  it('should provide showAvatar and its later changes in the message context', async () => {
    const message = generateMessage({ user: alice });
    let context: MessageContextValue;

    const { rerenderWithProps } = await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
      props: { showAvatar: 'incoming' },
    });
    expect(context.showAvatar).toBe('incoming');

    rerenderWithProps({ showAvatar: false });
    expect(context.showAvatar).toBe(false);
  });

  it('should update the default MessageUI avatar class when showAvatar changes', async () => {
    const message = generateMessage({ user: bob });

    const { container, rerenderWithProps } = await renderComponent({
      components: { MessageUI },
      message,
      props: { showAvatar: 'incoming' },
    });
    const messageElement = () => container.querySelector('.str-chat__message');
    expect(messageElement()).toHaveClass('str-chat__message--with-avatar');

    rerenderWithProps({ showAvatar: false });
    expect(messageElement()).not.toHaveClass('str-chat__message--with-avatar');
  });

  it('should trigger channel onUserClick handler when a user element is clicked', async () => {
    const message = generateMessage({ user: bob });
    const onUserClickMock = vi.fn(() => {});
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
      props: { onUserClick: onUserClickMock },
    });

    context.onUserClick(mouseEventMock);
    expect(onUserClickMock).toHaveBeenCalledWith(mouseEventMock, message.user);
  });

  it.each([
    ['onUserClick', 'onUserClick', 'user'],
    ['onUserHover', 'onUserHover', 'user'],
    ['onMentionsClick', 'onMentionsClickMessage', 'message'],
    ['onMentionsHover', 'onMentionsHoverMessage', 'message'],
  ] as const)(
    'should call the latest %s after the handler is swapped',
    async (propName, contextName, secondArgument) => {
      const message = generateMessage({ mentioned_users: [bob], user: bob });
      const firstHandler = vi.fn();
      const nextHandler = vi.fn();
      let context: MessageContextValue;

      const { rerenderWithProps } = await renderComponent({
        contextCallback: (ctx) => {
          context = ctx;
        },
        message,
        props: { [propName]: firstHandler },
      });
      const handlerBeforeSwap = context[contextName];

      rerenderWithProps({ [propName]: nextHandler });
      handlerBeforeSwap?.(mouseEventMock);

      expect(firstHandler).not.toHaveBeenCalled();
      expect(nextHandler).toHaveBeenCalledWith(
        mouseEventMock,
        secondArgument === 'user' ? message.user : message,
      );
    },
  );

  it('should trigger channel onUserHover handler when a user element is hovered', async () => {
    const message = generateMessage({ user: bob });
    const onUserHoverMock = vi.fn(() => {});
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
      props: { onUserHover: onUserHoverMock },
    });

    context.onUserHover(mouseEventMock);
    expect(onUserHoverMock).toHaveBeenCalledWith(mouseEventMock, message.user);
  });

  it('should allow to mute a user when it is successful', async () => {
    const message = generateMessage({ user: bob });
    const client = await getTestClientWithUser(alice);
    const muteUser = vi.fn(() => Promise.resolve());
    // @ts-expect-error - mock implementation has simplified signature
    vi.spyOn(client.moderation, 'mute').mockImplementation(muteUser);
    let context: MessageContextValue;

    await renderComponent({
      channelStateOpts: { mutes: [] },
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await context.handleMute(mouseEventMock);

    expect(muteUser).toHaveBeenCalledWith({ target_ids: [bob.id] });
  });

  it('should throw when muting a user fails', async () => {
    const message = generateMessage({ user: bob });
    const client = await getTestClientWithUser(alice);
    const muteUser = vi.fn(() => Promise.reject(new Error('mute failed')));
    vi.spyOn(client.moderation, 'mute').mockImplementation(muteUser);
    let context: MessageContextValue;

    await renderComponent({
      channelStateOpts: { mutes: [] },
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await expect(context.handleMute(mouseEventMock)).rejects.toThrow('mute failed');

    expect(muteUser).toHaveBeenCalledWith({ target_ids: [bob.id] });
  });

  it('should allow to unmute a user when it is successful', async () => {
    const message = generateMessage({ user: bob });
    const client = await getTestClientWithUser(alice);
    const unmuteUser = vi.fn(() => Promise.resolve());
    // @ts-expect-error - mock implementation has simplified signature
    vi.spyOn(client.moderation, 'unmute').mockImplementation(unmuteUser);
    let context: MessageContextValue;

    await renderComponent({
      channelStateOpts: {
        mutes: [fromPartial<UserMuteResponse>({ target: { id: bob.id } })],
      },
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await context.handleMute(mouseEventMock);

    expect(unmuteUser).toHaveBeenCalledWith({ target_ids: [bob.id] });
  });

  it('should throw when unmuting a user fails', async () => {
    const message = generateMessage({ user: bob });
    const client = await getTestClientWithUser(alice);
    const unmuteUser = vi.fn(() => Promise.reject(new Error('unmute failed')));
    vi.spyOn(client.moderation, 'unmute').mockImplementation(unmuteUser);
    let context: MessageContextValue;

    await renderComponent({
      channelStateOpts: {
        mutes: [fromPartial<UserMuteResponse>({ target: { id: bob.id } })],
      },
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await expect(context.handleMute(mouseEventMock)).rejects.toThrow('unmute failed');

    expect(unmuteUser).toHaveBeenCalledWith({ target_ids: [bob.id] });
  });

  it('should allow to flag a message when it is successful', async () => {
    const message = generateMessage();
    const client = await getTestClientWithUser(alice);
    const flagMessage = vi.fn(() => Promise.resolve());
    // @ts-expect-error - mock implementation has simplified signature
    vi.spyOn(client.moderation, 'flagMessage').mockImplementation(flagMessage);
    let context: MessageContextValue;

    await renderComponent({
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await context.handleFlag(mouseEventMock);

    expect(flagMessage).toHaveBeenCalledWith({ message_id: message.id });
  });

  it('should throw when flagging a message fails', async () => {
    const message = generateMessage();
    const client = await getTestClientWithUser(alice);
    const flagMessage = vi.fn(() => Promise.reject(new Error('flag failed')));
    vi.spyOn(client.moderation, 'flagMessage').mockImplementation(flagMessage);
    let context: MessageContextValue;

    await renderComponent({
      clientOpts: { client },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    await expect(context.handleFlag(mouseEventMock)).rejects.toThrow('flag failed');

    expect(flagMessage).toHaveBeenCalledWith({ message_id: message.id });
  });

  it('should allow user to retry sending a message', async () => {
    const message = generateMessage();
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    const retrySpy = vi
      .spyOn(lastChannel.messageOperations, 'retry')
      .mockResolvedValue(undefined as any);

    context.handleRetry(message);
    expect(retrySpy).toHaveBeenCalledWith({
      localMessage: expect.objectContaining({ id: message.id }),
    });
  });

  it('should allow user to open a thread', async () => {
    const message = generateMessage();
    const openThread = vi.fn();
    let context: MessageContextValue;

    await renderComponent({
      channelActionOpts: { openThread },
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    context.handleOpenThread(mouseEventMock);
    expect(openThread).toHaveBeenCalledWith(message, mouseEventMock);
  });

  it('should correctly tell if message belongs to currently set user', async () => {
    const message = generateMessage({ user: alice });
    let context: MessageContextValue;

    await renderComponent({
      contextCallback: (ctx) => {
        context = ctx;
      },
      message,
    });

    expect(context.isMyMessage(message)).toBe(true);
  });

  it('should rerender if message changes', async () => {
    const message = generateMessage({ text: 'Hello!', user: alice });
    const UIMock = vi.fn(() => <div>UI mock</div>);

    const { rerender } = await renderComponent({
      components: { MessageUI: UIMock },
      message,
    });

    const updatedMessage = generateMessage({ text: 'Hello*', user: alice });
    // Mount renders more than once (the translator arrives through `Streami18n`'s store when
    // `init()` settles), so only assert it mounted, then count from a clean slate.
    expect(UIMock).toHaveBeenCalled();
    UIMock.mockClear();

    await renderComponent({
      components: { MessageUI: UIMock },
      message: updatedMessage,
      renderer: rerender,
    });

    expect(UIMock).toHaveBeenCalledTimes(1);
  });

  it('should rerender if readBy changes', async () => {
    const message = generateMessage({ user: alice });
    const UIMock = vi.fn(() => <div>UI mock</div>);

    const { rerender } = await renderComponent({
      components: { MessageUI: UIMock },
      message,
    });

    // Mount renders more than once (the translator arrives through `Streami18n`'s store when
    // `init()` settles), so only assert it mounted, then count from a clean slate.
    expect(UIMock).toHaveBeenCalled();
    UIMock.mockClear();

    await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: { readBy: [bob] },
      renderer: rerender,
    });

    expect(UIMock).toHaveBeenCalledTimes(1);
  });

  it('should rerender if groupStyles change', async () => {
    const message = generateMessage({ user: alice });
    const UIMock = vi.fn(() => <div>UI mock</div>);

    const { rerender } = await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: { groupStyles: ['bottom'] },
    });

    // Mount renders more than once (the translator arrives through `Streami18n`'s store when
    // `init()` settles), so only assert it mounted, then count from a clean slate.
    expect(UIMock).toHaveBeenCalled();
    UIMock.mockClear();

    await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: { groupStyles: ['bottom', 'left'] as any },
      renderer: rerender,
    });

    expect(UIMock).toHaveBeenCalledTimes(1);
  });

  it('should last received id changes', async () => {
    const message = generateMessage({ user: alice });
    const UIMock = vi.fn(() => <div>UI mock</div>);

    const { rerender } = await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: { lastReceivedId: 'last-received-id-1' },
    });

    // Mount renders more than once (the translator arrives through `Streami18n`'s store when
    // `init()` settles), so only assert it mounted, then count from a clean slate.
    expect(UIMock).toHaveBeenCalled();
    UIMock.mockClear();

    await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: { lastReceivedId: 'last-received-id-2' },
      renderer: rerender,
    });

    expect(UIMock).toHaveBeenCalledTimes(1);
  });

  it('should rerender if message list changes position', async () => {
    const message = generateMessage({ user: alice });
    const UIMock = vi.fn(() => <div>UI mock</div>);

    const { rerender } = await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: {
        messageListRect: fromPartial<DOMRect>({
          height: 100,
          width: 100,
          x: 10,
          y: 10,
        }),
      },
    });

    // Mount renders more than once (the translator arrives through `Streami18n`'s store when
    // `init()` settles), so only assert it mounted, then count from a clean slate.
    expect(UIMock).toHaveBeenCalled();
    UIMock.mockClear();

    await renderComponent({
      components: { MessageUI: UIMock },
      message,
      props: {
        messageListRect: fromPartial<DOMRect>({
          height: 200,
          width: 200,
          x: 20,
          y: 20,
        }),
      },
      renderer: rerender,
    });

    expect(UIMock).toHaveBeenCalledTimes(1);
  });
});
