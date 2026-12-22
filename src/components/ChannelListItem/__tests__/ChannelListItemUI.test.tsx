import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { axe } from '../../../../axe-helper';
import {
  generateChannel,
  generateUser,
  getOrCreateChannelApi,
  getTestClientWithUser,
  mockChatContext,
  mockTranslationContextValue,
  useMockedApis,
} from 'mock-builders';

import type { Channel, StreamChat } from 'stream-chat';
import { ChannelListItemUI } from '../ChannelListItemUI';
import type { ChannelListItemUIProps } from '../ChannelListItem';
import {
  ChatProvider,
  type ComponentContextValue,
  ComponentProvider,
  DialogManagerProvider,
  TranslationProvider,
} from '../../../context';
import { mockT } from '../../../mock-builders/translator';

// Clicking the item opens the channel in the workspace through the navigation.
const mockOpenChannel = vi.fn();
vi.mock('../../../context', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  useWorkspaceNavigation: () => ({ openChannel: mockOpenChannel }),
}));

const PREVIEW_TEST_ID = 'channel-list-item-button';

// Stub out ChannelListItemActionButtons to avoid needing ChannelListItemContext and DialogManager
const NoopActionButtons = () => null;
NoopActionButtons.getDialogId = () => '';
NoopActionButtons.displayName = 'ChannelListItemActionButtons';

const FocusableActionButtons = () => (
  <div data-testid='channel-list-item-action-buttons'>
    <button data-testid='channel-options-button' type='button'>
      Channel actions
    </button>
  </div>
);
FocusableActionButtons.getDialogId = () => '';
FocusableActionButtons.displayName = 'ChannelListItemActionButtons';

const mockTranslation = mockT;

describe('ChannelPreviewMessenger', () => {
  const clientUser = generateUser();

  let chatClient: StreamChat;
  let channel: Channel;
  const renderComponent = (
    props?: Partial<ChannelListItemUIProps>,
    componentOverrides: Partial<ComponentContextValue> = {},
  ) => (
    <TranslationProvider value={mockTranslationContextValue({ t: mockTranslation })}>
      <ChatProvider value={mockChatContext({ client: chatClient })}>
        <DialogManagerProvider>
          <ComponentProvider
            value={{
              ChannelListItemActionButtons: NoopActionButtons,
              ...componentOverrides,
            }}
          >
            <div aria-label='Select Channel' role='listbox'>
              <ChannelListItemUI
                channel={channel}
                displayImage='https://randomimage.com/src.jpg'
                displayTitle='Channel name'
                latestMessagePreview='Latest message!'
                unread={10}
                {...props}
              />
            </div>
          </ComponentProvider>
        </DialogManagerProvider>
      </ChatProvider>
    </TranslationProvider>
  );

  const initializeChannel = async (c) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useMockedApis(chatClient, [getOrCreateChannelApi(c)]);

    channel = chatClient.channel('messaging');

    await channel.watch();
  };

  beforeEach(async () => {
    chatClient = await getTestClientWithUser(clientUser);
    await initializeChannel(generateChannel());
  });

  it('should render correctly', () => {
    const { container } = render(renderComponent());
    expect(container).toMatchSnapshot();
  });

  it('names the avatar after displayTitle when avatarName is left out', () => {
    const { getByTestId } = render(renderComponent({ displayImage: undefined }));
    expect(getByTestId('avatar')).toHaveAttribute('title', 'Channel name');
    expect(getByTestId('avatar-fallback')).toHaveTextContent('Cn');
  });

  it('shows the person icon when avatarName is null', () => {
    const { container, getByTestId } = render(
      renderComponent({
        avatarName: null,
        displayImage: undefined,
        displayTitle: 'Direct message',
      }),
    );
    expect(getByTestId('avatar')).not.toHaveAttribute('title');
    expect(
      container.querySelector('.str-chat__avatar .str-chat__icon--user'),
    ).not.toBeNull();
  });

  it('shows the people icon for a group without a name', () => {
    const { container } = render(
      renderComponent({
        avatarName: null,
        displayImage: undefined,
        displayTitle: 'Unnamed channel',
        isGroupChannel: true,
      }),
    );
    expect(
      container.querySelector('.str-chat__avatar .str-chat__icon--users'),
    ).not.toBeNull();
    expect(
      container.querySelector('.str-chat__channel-list-item-data__title'),
    ).toHaveTextContent('Unnamed channel');
    // The accessible name contains the visible title (WCAG 2.5.3).
    expect(
      container
        .querySelector(`[data-testid="${PREVIEW_TEST_ID}"]`)
        ?.getAttribute('aria-label'),
    ).toContain('Unnamed channel');
  });

  it('should open the channel in the workspace on click', async () => {
    mockOpenChannel.mockClear();
    const { container, getByTestId } = render(renderComponent({}));

    await waitFor(() => {
      expect(getByTestId(PREVIEW_TEST_ID)).toBeInTheDocument();
    });

    fireEvent.click(getByTestId(PREVIEW_TEST_ID));

    await waitFor(() => {
      expect(mockOpenChannel).toHaveBeenCalledTimes(1);
      // The triggering event is forwarded so overrides can honor ⌘/ctrl-click.
      expect(mockOpenChannel).toHaveBeenCalledWith(
        channel,
        expect.objectContaining({ event: expect.anything() }),
      );
    });

    const results = await axe(container.firstChild!.firstChild as Element);

    expect(results).toHaveNoViolations();
  });

  it('should render custom class name', () => {
    const className = 'custom-xxx';
    const { container } = render(renderComponent({ className }));
    expect(container.querySelector(`.${className}`)).toBeInTheDocument();
  });

  it('should call custom onSelect function', () => {
    const onSelect = vi.fn();
    render(renderComponent({ onSelect }));
    const previewButton = screen.queryByTestId(PREVIEW_TEST_ID);
    fireEvent.click(previewButton);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('renders channel actions after the channel item so keyboard users can tab into them', () => {
    render(
      renderComponent(undefined, {
        ChannelListItemActionButtons: FocusableActionButtons,
      }),
    );

    const previewButton = screen.getByTestId(PREVIEW_TEST_ID);
    const actionButton = screen.getByTestId('channel-options-button');
    expect(
      previewButton.compareDocumentPosition(actionButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  describe('soft unread', () => {
    const getDot = (container: HTMLElement) =>
      container.querySelector('.str-chat__channel-list-item__soft-unread-dot');

    it('draws the dot instead of the badge on a row marked unread without a count', async () => {
      const { container } = render(renderComponent({ softUnread: true, unread: 0 }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);

      const dot = getDot(container);
      expect(dot).toBeInTheDocument();
      expect(dot).toHaveAttribute('aria-hidden', 'true');
      expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
      expect(button).toHaveClass('str-chat__channel-list-item--unread');
      expect(button.getAttribute('aria-label')).toContain('Marked as unread');

      const results = await axe(container.firstChild!.firstChild as Element);
      expect(results).toHaveNoViolations();
    });

    it('shows only the count when the row also has a count', () => {
      const { container } = render(renderComponent({ softUnread: true, unread: 3 }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);

      expect(getDot(container)).not.toBeInTheDocument();
      expect(screen.getByTestId('unread-badge')).toHaveTextContent('3');
      expect(button.getAttribute('aria-label')).not.toContain('Marked as unread');
      expect(button.getAttribute('aria-label')).toContain('3 unread messages');
    });

    it('draws neither dot nor badge on a read row', () => {
      const { container } = render(renderComponent({ softUnread: false, unread: 0 }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);

      expect(getDot(container)).not.toBeInTheDocument();
      expect(screen.queryByTestId('unread-badge')).not.toBeInTheDocument();
      expect(button).not.toHaveClass('str-chat__channel-list-item--unread');
      expect(button.getAttribute('aria-label')).not.toContain('Marked as unread');
    });

    it('updates the label when the flag changes', () => {
      const { rerender } = render(renderComponent({ softUnread: false, unread: 0 }));
      expect(
        screen.getByTestId(PREVIEW_TEST_ID).getAttribute('aria-label'),
      ).not.toContain('Marked as unread');

      rerender(renderComponent({ softUnread: true, unread: 0 }));
      expect(screen.getByTestId(PREVIEW_TEST_ID).getAttribute('aria-label')).toContain(
        'Marked as unread',
      );
    });

    it('says "Marked as unread" right after the unread count part', () => {
      render(renderComponent({ active: true, softUnread: true, unread: 0 }, undefined));
      const label = screen.getByTestId(PREVIEW_TEST_ID).getAttribute('aria-label') ?? '';
      expect(label.startsWith('Channel name. Active. Marked as unread. ')).toBe(true);
    });
  });

  describe('pinned', () => {
    it('should not add pinned class or render pin icon when not pinned', () => {
      const { container } = render(renderComponent({ pinned: false }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);
      expect(button).not.toHaveClass('str-chat__channel-list-item--pinned');
      expect(container.querySelector('.str-chat__icon--pin')).not.toBeInTheDocument();
    });

    it('should add pinned class and render pin icon when pinned', () => {
      const { container } = render(renderComponent({ pinned: true }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);
      expect(button).toHaveClass('str-chat__channel-list-item--pinned');
      expect(container.querySelector('.str-chat__icon--pin')).toBeInTheDocument();
    });

    it('should render both pin and mute icons when pinned and muted', () => {
      const { container } = render(renderComponent({ muted: true, pinned: true }));
      const button = screen.getByTestId(PREVIEW_TEST_ID);
      expect(button).toHaveClass('str-chat__channel-list-item--pinned');
      expect(button).toHaveClass('str-chat__channel-list-item--muted');
      expect(container.querySelector('.str-chat__icon--pin')).toBeInTheDocument();
      expect(container.querySelector('.str-chat__icon--mute')).toBeInTheDocument();
    });
  });
});
