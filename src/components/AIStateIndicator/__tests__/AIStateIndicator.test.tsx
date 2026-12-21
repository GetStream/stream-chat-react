import type React from 'react';
import { act, render, screen } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { AIStates, Thread } from 'stream-chat';
import type { AIState, Channel as ChannelType, Event, StreamChat } from 'stream-chat';

import { axe } from '../../../../axe-helper';
import { AIStateIndicator } from '../AIStateIndicator';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { ThreadProvider } from '../../Threads';
import { generateMessage, initClientWithChannels } from '../../../mock-builders';

const THINKING_LABEL = 'Thinking...';
const GENERATING_LABEL = 'Generating...';

const setAIState = (channel: ChannelType, ai_state: AIState) =>
  act(() => {
    channel.getClient().dispatchEvent(
      fromPartial<Event>({
        ai_state,
        channel_id: channel.id,
        channel_type: channel.type,
        cid: channel.cid,
        type: 'ai_indicator.update',
      }),
    );
  });

const renderInChat = (client: StreamChat, children: React.ReactNode) =>
  render(<Chat client={client}>{children}</Chat>);

describe('AIStateIndicator', () => {
  let client: StreamChat;
  let channel: ChannelType;
  let otherChannel: ChannelType;

  beforeEach(async () => {
    ({
      channels: [channel, otherChannel],
      client,
    } = await initClientWithChannels({ channelsData: [{}, {}] }));
  });

  it.each([
    [AIStates.Thinking, THINKING_LABEL],
    [AIStates.Generating, GENERATING_LABEL],
  ])('shows the label for %s inside Channel', async (aiState, label) => {
    renderInChat(
      client,
      <Channel channel={channel}>
        <AIStateIndicator />
      </Channel>,
    );

    await setAIState(channel, aiState);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it.each([AIStates.Idle, AIStates.Error, AIStates.ExternalSources])(
    'renders nothing for %s',
    async (aiState) => {
      renderInChat(
        client,
        <Channel channel={channel}>
          <AIStateIndicator />
        </Channel>,
      );

      await setAIState(channel, aiState);

      expect(screen.queryByText(THINKING_LABEL)).not.toBeInTheDocument();
      expect(screen.queryByText(GENERATING_LABEL)).not.toBeInTheDocument();
    },
  );

  it('follows the given channel outside Channel', async () => {
    renderInChat(client, <AIStateIndicator channel={channel} />);

    await setAIState(channel, AIStates.Thinking);

    expect(screen.getByText(THINKING_LABEL)).toBeInTheDocument();
  });

  it('follows the given channel over the one in context', async () => {
    renderInChat(
      client,
      <Channel channel={otherChannel}>
        <AIStateIndicator channel={channel} />
      </Channel>,
    );

    await setAIState(otherChannel, AIStates.Thinking);
    await setAIState(channel, AIStates.Generating);

    expect(screen.getByText(GENERATING_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(THINKING_LABEL)).not.toBeInTheDocument();
  });

  it('follows the thread channel over the Channel one', async () => {
    const thread = new Thread({
      channel: otherChannel,
      client,
      parentMessage: generateMessage({ cid: otherChannel.cid }),
    });
    renderInChat(
      client,
      <Channel channel={channel}>
        <ThreadProvider thread={thread}>
          <AIStateIndicator />
        </ThreadProvider>
      </Channel>,
    );

    await setAIState(channel, AIStates.Thinking);
    await setAIState(otherChannel, AIStates.Generating);

    expect(screen.getByText(GENERATING_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(THINKING_LABEL)).not.toBeInTheDocument();
  });

  it('updates when the AI state changes', async () => {
    renderInChat(client, <AIStateIndicator channel={channel} />);

    await setAIState(channel, AIStates.Thinking);
    await setAIState(channel, AIStates.Generating);

    expect(screen.getByText(GENERATING_LABEL)).toBeInTheDocument();

    await setAIState(channel, AIStates.Idle);

    expect(screen.queryByText(GENERATING_LABEL)).not.toBeInTheDocument();
  });

  it('throws without a given channel or one in context', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => renderInChat(client, <AIStateIndicator />)).toThrow(
      'Could not resolve a channel',
    );
  });

  it('has no accessibility violations', async () => {
    const { container } = renderInChat(client, <AIStateIndicator channel={channel} />);

    await setAIState(channel, AIStates.Thinking);

    expect(await axe(container)).toHaveNoViolations();
  });
});
