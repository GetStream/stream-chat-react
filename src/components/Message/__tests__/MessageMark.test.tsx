import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Channel, LocalMessage, StreamChat } from 'stream-chat';

import {
  ChannelInstanceProvider,
  ChatProvider,
  MessageProvider,
  TranslationProvider,
} from '../../../context';
import { MessageMark } from '../MessageMark';
import type { MessageMarkProps } from '../MessageMark';
import {
  generateMember,
  generateMessage,
  generateUser,
  initClientWithChannels,
  mockChatContext,
  mockMessageContext,
  mockTranslationContextValue,
} from '../../../mock-builders';
import { mockT } from '../../../mock-builders/translator';
import { axe } from '../../../../axe-helper';

const ownUser = generateUser({ id: 'own-user' });
const otherUsers = [1, 2, 3].map((index) => generateUser({ id: `other-user-${index}` }));

const withPlayedCount = (message: LocalMessage, count: number) => ({
  ...message,
  mark_groups: { played: { count, latest_by: [] } },
});

const setupChannel = async ({
  markTypes = ['played'],
  memberCount = 4,
}: { markTypes?: string[]; memberCount?: number } = {}) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: { config: { mark_types: markTypes }, member_count: memberCount },
        members: [ownUser, ...otherUsers]
          .slice(0, memberCount)
          .map((user) => generateMember({ user })),
      },
    ],
    customUser: ownUser,
  });
  return { channel, client };
};

type MarkTreeParams = {
  channel: Channel;
  client: StreamChat;
  isMyMessage?: boolean;
  markProps?: MessageMarkProps & { ref?: React.Ref<HTMLButtonElement> };
  message: LocalMessage;
  onClick?: () => void;
};

const markTree = ({
  channel,
  client,
  isMyMessage = true,
  markProps,
  message,
  onClick,
}: MarkTreeParams) => (
  <ChatProvider value={mockChatContext({ client })}>
    <TranslationProvider value={mockTranslationContextValue({ t: mockT })}>
      <ChannelInstanceProvider value={{ channel }}>
        <MessageProvider
          value={mockMessageContext({ isMyMessage: () => isMyMessage, message })}
        >
          <MessageMark onClick={onClick} {...markProps} />
        </MessageProvider>
      </ChannelInstanceProvider>
    </TranslationProvider>
  </ChatProvider>
);

const renderMark = (params: MarkTreeParams) => render(markTree(params));

describe('MessageMark', () => {
  it('reads "Played" in a direct message', async () => {
    const { channel, client } = await setupChannel({ memberCount: 2 });

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 1),
    });

    expect(screen.getByTestId('message-mark')).toHaveTextContent('Played');
    expect(screen.getByTestId('message-mark')).not.toHaveTextContent('Played by');
  });

  it('reads "Played by" and the count in a group channel', async () => {
    const { channel, client } = await setupChannel();

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 3),
    });

    expect(screen.getByText('Played by 3')).toBeInTheDocument();
  });

  it('caps the count at 99+', async () => {
    const { channel, client } = await setupChannel();

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 100),
    });

    expect(screen.getByText('Played by 99+')).toBeInTheDocument();
  });

  it('renders nothing before anyone played the message', async () => {
    const { channel, client } = await setupChannel();

    const { container } = renderMark({
      channel,
      client,
      message: generateMessage({ user: ownUser }),
    });

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on another user's message", async () => {
    const { channel, client } = await setupChannel();

    const { container } = renderMark({
      channel,
      client,
      isMyMessage: false,
      message: withPlayedCount(generateMessage({ user: otherUsers[0] }), 2),
    });

    expect(container).toBeEmptyDOMElement();
  });

  it('does not subscribe to the channel for a message that cannot show a mark', async () => {
    const { channel, client } = await setupChannel();
    const configSubscription = vi.spyOn(channel.configState, 'subscribeWithSelector');
    const stateSubscription = vi.spyOn(channel.state, 'subscribeWithSelector');

    renderMark({
      channel,
      client,
      isMyMessage: false,
      message: withPlayedCount(generateMessage({ user: otherUsers[0] }), 2),
    });

    expect(configSubscription).not.toHaveBeenCalled();
    expect(stateSubscription).not.toHaveBeenCalled();
  });

  it('renders nothing on a deleted message', async () => {
    const { channel, client } = await setupChannel();

    const { container } = renderMark({
      channel,
      client,
      message: withPlayedCount(
        generateMessage({ type: 'deleted', user: ownUser }) as LocalMessage,
        2,
      ),
    });

    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the channel type has no played mark', async () => {
    const { channel, client } = await setupChannel({ markTypes: [] });

    const { container } = renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
    });

    expect(container).toBeEmptyDOMElement();
  });

  it('appears once the channel config with the played mark arrives', async () => {
    const { channel, client } = await setupChannel({ markTypes: [] });
    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
    });

    act(() => {
      client.channelServerConfigs = {
        ...client.channelServerConfigs,
        [channel.cid]: { ...channel.serverConfig, mark_types: ['played'] },
      };
    });

    expect(screen.getByText('Played by 2')).toBeInTheDocument();
  });

  it('hides the separator from assistive technology', async () => {
    const { channel, client } = await setupChannel();

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
    });

    expect(screen.getByText('·')).toHaveAttribute('aria-hidden', 'true');
  });

  it('is plain text without onClick', async () => {
    const { channel, client } = await setupChannel();

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
    });

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is a button that calls onClick when given one', async () => {
    const { channel, client } = await setupChannel();
    const onClick = vi.fn();

    renderMark({
      channel,
      client,
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
      onClick,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Played by 2' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('gives its button the ref and the popup state', async () => {
    const { channel, client } = await setupChannel();
    const ref = React.createRef<HTMLButtonElement>();

    renderMark({
      channel,
      client,
      markProps: { 'aria-expanded': true, 'aria-haspopup': 'dialog', ref },
      message: withPlayedCount(generateMessage({ user: ownUser }), 2),
      onClick: vi.fn(),
    });
    const button = screen.getByRole('button', { name: 'Played by 2' });

    expect(ref.current).toBe(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('unmounts its children with the mark when the message is deleted', async () => {
    const { channel, client } = await setupChannel();
    const message = withPlayedCount(generateMessage({ user: ownUser }), 2);
    const markProps = { children: <div data-testid='played-by-popup' /> };

    const { rerender } = renderMark({ channel, client, markProps, message });
    expect(screen.getByTestId('played-by-popup')).toBeInTheDocument();

    rerender(
      markTree({
        channel,
        client,
        markProps,
        message: { ...message, deleted_at: new Date(), type: 'deleted' },
      }),
    );

    expect(screen.queryByTestId('played-by-popup')).not.toBeInTheDocument();
  });

  it('has no accessibility violations as text or as a button', async () => {
    const { channel, client } = await setupChannel();
    const message = withPlayedCount(generateMessage({ user: ownUser }), 2);

    const { container: textContainer } = renderMark({ channel, client, message });
    const { container: buttonContainer } = renderMark({
      channel,
      client,
      message,
      onClick: vi.fn(),
    });

    expect(await axe(textContainer)).toHaveNoViolations();
    expect(await axe(buttonContainer)).toHaveNoViolations();
  });
});
