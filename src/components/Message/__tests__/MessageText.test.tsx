import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { axe } from '../../../../axe-helper';

import {
  ComponentProvider,
  DialogManagerProvider,
  MessageProvider,
  TranslationProvider,
} from '../../../context';
import {
  countReactions,
  generateMessage,
  generateReaction,
  generateUser,
  groupReactions,
  initClientWithChannels,
  mockComponentContext,
  mockMessageContext,
  mockTranslationContextValue,
} from '../../../mock-builders';

import {
  MessageTranslationViewProvider,
  useMessageTranslationViewContext,
} from '../../../context/MessageTranslationViewContext';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { Attachment } from '../../Attachment';
import { defaultReactionOptions } from '../../Reactions';
import { Message } from '../Message';
import { MessageUI } from '../MessageUI';
import { MessageText } from '../MessageText';
import type { MessageProps } from '../types';
import type { MessageTextProps } from '../MessageText';
import type { TranslationContextValue } from '../../../context';
import { mockT } from '../../../mock-builders/translator';
import { convertDateToTimestamp } from '../../../mock-builders';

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

vi.mock('../../MessageActions', () => ({
  MessageActions: vi.fn(() => <div data-testid='mocked-message-actions' />),
}));

const alice = generateUser({ name: 'alice' });
const bob = generateUser({ name: 'bob' });
const onMentionsHoverMock = vi.fn();
const onMentionsClickMock = vi.fn();
const defaultProps = {
  message: generateMessage(),
};

function generateAliceMessage(messageOptions) {
  return generateMessage({
    user: alice,
    ...messageOptions,
  });
}

type MentionHandlers = Pick<MessageProps, 'onMentionsClick' | 'onMentionsHover'>;

async function renderMessageText({
  customProps = {},
  mentionHandlers = {
    onMentionsClick: onMentionsClickMock,
    onMentionsHover: onMentionsHoverMock,
  } as MentionHandlers,
} = {}) {
  // Renders under real <Chat>/<Channel> providers. Mention handlers are <Message> props.
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({ customUser: alice });
  const customDateTimeParser = vi.fn(() => ({ format: vi.fn() }));
  const renderMessageTextDirectly =
    'customInnerClass' in customProps || 'customWrapperClass' in customProps;

  const renderTree = (handlers: MentionHandlers) => (
    <Chat client={client}>
      <Channel channel={channel}>
        <TranslationProvider
          value={mockTranslationContextValue({
            t: mockT as TranslationContextValue['t'],
            tDateTimeParser:
              customDateTimeParser as TranslationContextValue['tDateTimeParser'],
            userLanguage: 'en',
          })}
        >
          <ComponentProvider
            value={mockComponentContext({
              Attachment,

              MessageUI: () => <MessageUI />,
              reactionOptions: defaultReactionOptions,
            })}
          >
            <DialogManagerProvider id='message-dialog-manager-provider'>
              {renderMessageTextDirectly ? (
                <MessageProvider
                  value={mockMessageContext({
                    message: defaultProps.message,
                    onMentionsClickMessage: onMentionsClickMock,
                    onMentionsHoverMessage: onMentionsHoverMock,
                    ...customProps,
                  })}
                >
                  <MessageText {...(defaultProps as MessageTextProps)} {...customProps} />
                </MessageProvider>
              ) : (
                <Message
                  {...(defaultProps as MessageProps)}
                  {...customProps}
                  onMentionsClick={handlers.onMentionsClick}
                  onMentionsHover={handlers.onMentionsHover}
                >
                  <MessageText {...(defaultProps as MessageTextProps)} {...customProps} />
                </Message>
              )}
            </DialogManagerProvider>
          </ComponentProvider>
        </TranslationProvider>
      </Channel>
    </Chat>
  );

  const result = render(renderTree(mentionHandlers));
  return {
    ...result,
    rerenderWithMentionHandlers: (handlers: MentionHandlers) =>
      result.rerender(renderTree(handlers)),
  };
}

const messageTextTestId = 'message-text-inner-wrapper';

describe('<MessageText />', () => {
  beforeEach(vi.clearAllMocks);
  it('should not render anything if message is not set', async () => {
    const { container, queryByTestId } = await renderMessageText({
      customProps: { message: {} },
    });
    expect(queryByTestId(messageTextTestId)).not.toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should not render anything if message text is not set', async () => {
    const { container, queryByTestId } = await renderMessageText({
      customProps: { message: {} },
    });
    expect(queryByTestId(messageTextTestId)).not.toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should set attachments css class modifier when message has text and is focused', async () => {
    const attachment = {
      image_url: 'http://image.jpg',
      type: 'image',
    };
    const message = generateAliceMessage({
      attachments: [attachment, attachment, attachment],
    });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(getByTestId(messageTextTestId)).toHaveClass(
      'str-chat__message-text-inner--has-attachment',
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should set emoji css class when message has text that is only emojis', async () => {
    const message = generateAliceMessage({ text: '🤖🤖🤖🤖' });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(getByTestId(messageTextTestId)).toHaveClass(
      'str-chat__message-text-inner--is-emoji',
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should handle message mention mouse hover event', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(onMentionsHoverMock).not.toHaveBeenCalled();
    fireEvent.mouseOver(getByTestId(messageTextTestId));
    expect(onMentionsHoverMock).toHaveBeenCalledTimes(1);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should make only inner wrapper focusable when message has mentions', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });

    const innerWrapper = getByTestId(messageTextTestId);
    const outerWrapper = innerWrapper.parentElement;

    expect(outerWrapper).not.toHaveAttribute('tabindex');
    expect(innerWrapper).toHaveAttribute('tabindex', '0');
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should mark mentions as clickable when an onMentionsClick handler is set', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { getByTestId } = await renderMessageText({ customProps: { message } });

    expect(getByTestId(messageTextTestId)).toHaveClass(
      'str-chat__message-text-inner--mentions-clickable',
    );
  });

  it('should keep mentions non-interactive without an onMentionsClick handler', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
      mentionHandlers: {},
    });

    const innerWrapper = getByTestId(messageTextTestId);
    const outerWrapper = innerWrapper.parentElement;

    expect(innerWrapper).not.toHaveClass(
      'str-chat__message-text-inner--mentions-clickable',
    );
    expect(outerWrapper).toHaveAttribute('tabindex', '0');
    expect(innerWrapper).not.toHaveAttribute('tabindex');
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should make mentions clickable when onMentionsClick is set after the first render', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { getByTestId, rerenderWithMentionHandlers } = await renderMessageText({
      customProps: { message },
      mentionHandlers: {},
    });
    expect(getByTestId(messageTextTestId)).not.toHaveClass(
      'str-chat__message-text-inner--mentions-clickable',
    );

    rerenderWithMentionHandlers({ onMentionsClick: onMentionsClickMock });

    expect(getByTestId(messageTextTestId)).toHaveClass(
      'str-chat__message-text-inner--mentions-clickable',
    );
    fireEvent.click(getByTestId(messageTextTestId));
    expect(onMentionsClickMock).toHaveBeenCalledTimes(1);
  });

  it('should fire a hover-only mention handler without making mentions focusable', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { getByTestId } = await renderMessageText({
      customProps: { message },
      mentionHandlers: { onMentionsHover: onMentionsHoverMock },
    });

    const innerWrapper = getByTestId(messageTextTestId);
    fireEvent.mouseOver(innerWrapper);

    expect(onMentionsHoverMock).toHaveBeenCalledTimes(1);
    expect(innerWrapper).not.toHaveAttribute('tabindex');
    expect(innerWrapper.parentElement).toHaveAttribute('tabindex', '0');
    expect(innerWrapper).not.toHaveClass(
      'str-chat__message-text-inner--mentions-clickable',
    );
  });

  it('should handle message mention mouse click event', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(onMentionsClickMock).not.toHaveBeenCalled();
    fireEvent.click(getByTestId(messageTextTestId));
    expect(onMentionsClickMock).toHaveBeenCalledTimes(1);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should handle message mention keyboard interaction with Enter and Space', async () => {
    const message = generateAliceMessage({ mentioned_users: [bob] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });

    expect(onMentionsClickMock).not.toHaveBeenCalled();
    fireEvent.keyDown(getByTestId(messageTextTestId), { key: 'Enter' });
    fireEvent.keyDown(getByTestId(messageTextTestId), { key: ' ' });
    fireEvent.keyDown(getByTestId(messageTextTestId), { key: 'Escape' });
    expect(onMentionsClickMock).toHaveBeenCalledTimes(2);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should keep only outer wrapper focusable when message has no mentions', async () => {
    const message = generateAliceMessage({ mentioned_users: [] });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });

    const innerWrapper = getByTestId(messageTextTestId);
    const outerWrapper = innerWrapper.parentElement;

    expect(outerWrapper).toHaveAttribute('tabindex', '0');
    expect(innerWrapper).not.toHaveAttribute('tabindex');
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it.each([
    ['channel mention', { mentioned_channel: true, text: 'Hello @channel' }],
    ['here mention', { mentioned_here: true, text: 'Hello @here' }],
    ['role mention', { mentioned_roles: ['admin'], text: 'Hello @admin' }],
    [
      'user-group mention',
      {
        mentioned_groups: [
          fromPartial({
            created_at: convertDateToTimestamp('2026-05-28T00:00:00.000Z'),
            id: 'backend-team',
            name: 'Backend Team',
            updated_at: convertDateToTimestamp('2026-05-28T00:00:00.000Z'),
          }),
        ],
        text: 'Hello @Backend Team',
      },
    ],
  ])('should make only inner wrapper focusable for a %s', async (_, messageOptions) => {
    const message = generateAliceMessage(messageOptions);
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });

    const innerWrapper = getByTestId(messageTextTestId);
    const outerWrapper = innerWrapper.parentElement;

    expect(outerWrapper).not.toHaveAttribute('tabindex');
    expect(innerWrapper).toHaveAttribute('tabindex', '0');
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should expose sender context on the focusable message wrapper', async () => {
    const text = 'Hello, world!';
    const message = generateAliceMessage({ text });
    const { getByTestId } = await renderMessageText({
      customProps: { message },
    });

    const focusableWrapper = getByTestId(messageTextTestId).parentElement;

    expect(focusableWrapper).toHaveAccessibleName(`Message from alice, ${text}`);
  });

  it('should expose sender context on the mention-interactive text wrapper', async () => {
    const text = 'Hello @bob';
    const message = generateAliceMessage({ mentioned_users: [bob], text });
    const { getByTestId } = await renderMessageText({
      customProps: { message },
    });

    expect(getByTestId(messageTextTestId)).toHaveAccessibleName(
      `Message from alice, ${text}`,
    );
  });

  it('should not expose message user id in the accessible name fallback', async () => {
    const text = 'Hello, world!';
    const message = generateMessage({
      text,
      user: generateUser({ id: 'alice-id', name: undefined }),
    });
    const { getByTestId } = await renderMessageText({
      customProps: { message },
    });

    const focusableWrapper = getByTestId(messageTextTestId).parentElement;

    expect(focusableWrapper).toHaveAccessibleName(`Message, ${text}`);
  });

  it('should inform that message was not sent when message is has type "error"', async () => {
    const message = generateAliceMessage({ type: 'error' });
    const { container } = await renderMessageText({
      customProps: { message },
    });
    expect(
      container.querySelector('.str-chat__message-error-indicator'),
    ).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should inform that retry is possible when message has status "failed"', async () => {
    const message = generateAliceMessage({ status: 'failed' });
    const { container } = await renderMessageText({
      customProps: { message },
    });
    expect(container.querySelector('.str-chat__message--failed')).toBeInTheDocument();
    expect(
      container.querySelector('.str-chat__message-send-can-be-retried'),
    ).toBeInTheDocument();
    expect(
      container.querySelector('.str-chat__message-error-indicator'),
    ).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('render message html when unsafe html property is enabled', async () => {
    const message = generateAliceMessage({
      html: '<span data-testid="custom-html" />',
    });
    const { container, getByTestId } = await renderMessageText({
      customProps: {
        message,
        unsafeHTML: true,
      },
    });
    expect(getByTestId('custom-html')).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('lets the message text set its own direction', async () => {
    const message = generateAliceMessage({ text: 'مرحبا بالعالم' });
    const { getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(
      getByTestId(messageTextTestId).querySelector(':scope > [dir="auto"]'),
    ).toHaveTextContent('مرحبا بالعالم');
  });

  it('keeps a mention from setting the direction of the message', async () => {
    const message = generateAliceMessage({
      mentioned_users: [bob],
      text: `@${bob.name} شكرا لك`,
    });
    const { container, getByTestId } = await renderMessageText({
      customProps: { message },
    });
    expect(container.querySelector('.str-chat__message-mention')).toHaveAttribute(
      'dir',
      'auto',
    );
    expect(
      getByTestId(messageTextTestId).querySelector(':scope > [dir="auto"]'),
    ).toHaveTextContent('شكرا لك');
  });

  it.each(['123', '👍', '+1 555 12-34'])(
    'leaves the direction of %s to the app, as it has no letters',
    async (text) => {
      const { getByText } = await renderMessageText({
        customProps: { message: generateAliceMessage({ text }) },
      });
      expect(getByText(text).closest('[dir]')).toBeNull();
    },
  );

  it('lets message html set its own direction', async () => {
    const message = generateAliceMessage({
      html: '<span data-testid="custom-html">مرحبا</span>',
    });
    const { getByTestId } = await renderMessageText({
      customProps: { message, unsafeHTML: true },
    });
    expect(getByTestId('custom-html').parentElement).toHaveAttribute('dir', 'auto');
  });

  it('render message text', async () => {
    const text = 'Hello, world!';
    const message = generateAliceMessage({ text });
    const { container, getByText } = await renderMessageText({
      customProps: { message },
    });
    expect(getByText(text)).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('renders built-in, role, and user-group mentions with mention styling', async () => {
    const text = 'Hello @channel @here @admin @Backend Team';
    const message = generateAliceMessage({
      mentioned_channel: true,
      mentioned_groups: [
        fromPartial({
          created_at: convertDateToTimestamp('2026-05-28T00:00:00.000Z'),
          id: 'backend-team',
          name: 'Backend Team',
          updated_at: convertDateToTimestamp('2026-05-28T00:00:00.000Z'),
        }),
      ],
      mentioned_here: true,
      mentioned_roles: ['admin'],
      text,
    });
    const { container, getByTestId, getByText } = await renderMessageText({
      customProps: { message },
    });

    expect(getByText('@channel')).toHaveAttribute('data-mention-type', 'channel');
    expect(getByText('@here')).toHaveAttribute('data-mention-type', 'here');
    expect(getByText('@admin')).toHaveAttribute('data-mention-type', 'role');
    expect(getByText('@Backend Team')).toHaveAttribute('data-mention-type', 'user_group');
    expect(container.querySelectorAll('.str-chat__message-mention')).toHaveLength(4);
    expect(getByTestId(messageTextTestId)).toHaveAttribute('tabindex', '0');

    expect(onMentionsClickMock).not.toHaveBeenCalled();
    fireEvent.keyDown(getByTestId(messageTextTestId), { key: 'Enter' });
    expect(onMentionsClickMock).toHaveBeenCalledWith(expect.anything(), message);

    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should display text in users set language', async () => {
    const text = 'bonjour';
    const message = generateAliceMessage({
      i18n: { en_text: 'hello', fr_text: 'bonjour', language: 'fr' },
      text,
    });

    const { container, getByText } = await renderMessageText({
      customProps: { message },
    });

    expect(getByText('hello')).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('shows the original text after the translation view is toggled', async () => {
    const message = generateAliceMessage({
      i18n: { en_text: 'hello', fr_text: 'bonjour', language: 'fr' },
      text: 'bonjour',
    });
    const {
      channels: [channel],
      client,
    } = await initClientWithChannels({ customUser: alice });
    const ShowOriginal = () => {
      const { setTranslationView } = useMessageTranslationViewContext();
      return (
        <button onClick={() => setTranslationView(message.id, 'original')} type='button'>
          Show original
        </button>
      );
    };

    const { getByRole, getByText } = render(
      <Chat client={client}>
        <Channel channel={channel}>
          <TranslationProvider
            value={mockTranslationContextValue({
              t: mockT as TranslationContextValue['t'],
              userLanguage: 'en',
            })}
          >
            <ComponentProvider
              value={mockComponentContext({ MessageUI: () => <MessageUI /> })}
            >
              <DialogManagerProvider id='message-dialog-manager-provider'>
                <MessageTranslationViewProvider>
                  <ShowOriginal />
                  <Message {...(defaultProps as MessageProps)} message={message} />
                </MessageTranslationViewProvider>
              </DialogManagerProvider>
            </ComponentProvider>
          </TranslationProvider>
        </Channel>
      </Chat>,
    );

    expect(getByText('hello')).toBeInTheDocument();
    // The memoized message UI does not compare `translationView`; the bubble must still follow it.
    fireEvent.click(getByRole('button', { name: 'Show original' }));
    await waitFor(() => expect(getByText('bonjour')).toBeInTheDocument());
  });

  it('should show reaction list if message has reactions and detailed reactions are not displayed', async () => {
    const reactions = [generateReaction({ user: bob })];
    const message = generateAliceMessage({
      latest_reactions: reactions,
      reaction_counts: countReactions(reactions),
      reaction_groups: groupReactions(reactions),
    });

    let container: HTMLElement;
    await act(async () => {
      const result = await renderMessageText({ customProps: { message } });
      container = result.container;
    });

    await waitFor(() =>
      expect(container.querySelector('.str-chat__message-reactions')).toBeInTheDocument(),
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  // FIXME: test relying on deprecated channel config parameter
  it('should show reaction list even though sending reactions is disabled in channelConfig', async () => {
    const reactions = [generateReaction({ user: bob })];
    const message = generateAliceMessage({
      latest_reactions: reactions,
      reaction_counts: countReactions(reactions),
      reaction_groups: groupReactions(reactions),
    });
    const { container } = await renderMessageText({
      customProps: { message },
    });

    expect(container.querySelector('.str-chat__message-reactions')).toBeInTheDocument();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should render message actions', async () => {
    const { container, getByTestId } = await renderMessageText();
    await waitFor(() =>
      expect(getByTestId('mocked-message-actions')).toBeInTheDocument(),
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('should render with a custom wrapper class when one is set', async () => {
    const customWrapperClass = 'custom-wrapper';
    const message = generateMessage({ text: 'hello world' });
    const { getByText } = await renderMessageText({
      customProps: {
        customWrapperClass,
        message,
      },
    });

    expect(getByText('hello world').closest(`.${customWrapperClass}`)).toHaveClass(
      customWrapperClass,
    );
  });

  it('should render with a custom inner class when one is set', async () => {
    const customInnerClass = 'custom-inner';
    const message = generateMessage({ text: 'hi mate' });
    const { getByTestId } = await renderMessageText({
      customProps: {
        customInnerClass,
        message,
      },
    });

    expect(getByTestId(messageTextTestId)).toHaveClass(customInnerClass);
  });

  it('should render with the default wrapper class when no custom wrapper class is set', async () => {
    const message = generateMessage({ text: 'whatup?!' });
    const { getByText } = await renderMessageText({
      customProps: { message },
    });

    expect(getByText('whatup?!').closest('.str-chat__message-text')).toHaveClass(
      'str-chat__message-text',
    );
  });
});
