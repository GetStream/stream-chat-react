import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import {
  MessageActions,
  type MessageActionSetItem,
  type MessageActionVisibilityFilterParams,
} from '../MessageActions';
import { defaultMessageActionSet } from '../MessageActions.defaults';
import {
  isOwnMessageWindowExpired,
  type OwnMessageWindowAction,
} from '../../Message/utils';
import { DialogManagerProvider, MessageProvider } from '../../../context';
import {
  generateMessage,
  generateUser,
  initClientWithChannels,
  mockMessageContext,
} from '../../../mock-builders';
import { ResizeObserverMock } from '../../../mock-builders/browser';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';

(window as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverMock;

const TOGGLE_ACTIONS_BUTTON_TEST_ID = 'message-actions-toggle-button';
const EDIT_TEXT = 'Edit Message';
const DELETE_TEXT = 'Delete message';
const EDIT_EXPIRED_TEXT = 'You can no longer edit this message';
const DELETE_EXPIRED_TEXT = 'You can no longer delete this message';

const WINDOW_SECONDS = 60;
const me = generateUser({ id: 'me', name: 'me' });
const sentAt = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000);

const setup = async ({
  capabilities = ['update-own-message', 'delete-own-message'],
  deleteWindow = WINDOW_SECONDS,
  editWindow = WINDOW_SECONDS,
  handleDelete = vi.fn(),
  messageActionsProps = {},
  messageOverrides = {},
  secondsAgo = 3600,
}: {
  capabilities?: string[];
  deleteWindow?: number;
  editWindow?: number;
  handleDelete?: ReturnType<typeof vi.fn>;
  messageActionsProps?: React.ComponentProps<typeof MessageActions>;
  messageOverrides?: Parameters<typeof generateMessage>[0];
  secondsAgo?: number;
} = {}) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: {
          config: {
            message_delete_window: deleteWindow,
            message_edit_window: editWindow,
          },
          own_capabilities: capabilities,
        },
      },
    ],
    customUser: me,
  });
  const message = generateMessage({
    timestamp: sentAt(secondsAgo),
    user: me,
    ...messageOverrides,
  });
  const addNotification = vi.spyOn(client.notifications, 'add');

  await act(async () => {
    await render(
      <Chat client={client}>
        <Channel channel={channel}>
          <DialogManagerProvider id='message-actions-dialog-provider'>
            <MessageProvider
              value={mockMessageContext({
                handleDelete,
                isMyMessage: () => true,
                message,
              })}
            >
              <MessageActions {...messageActionsProps} />
            </MessageProvider>
          </DialogManagerProvider>
        </Channel>
      </Chat>,
    );
  });

  return { addNotification, channel, client, handleDelete, message };
};

const openMenu = async () => {
  await act(async () => {
    await fireEvent.click(screen.getByTestId(TOGGLE_ACTIONS_BUTTON_TEST_ID));
  });
};

const clickMenuItem = async (text: string) => {
  await act(async () => {
    await fireEvent.click(screen.getByText(text));
  });
};

const expectWindowNotification = (
  addNotification: ReturnType<typeof vi.spyOn>,
  action: 'delete' | 'edit',
) =>
  expect(addNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      message: action === 'edit' ? EDIT_EXPIRED_TEXT : DELETE_EXPIRED_TEXT,
      options: expect.objectContaining({
        severity: 'info',
        type: `validation:message:${action}:window-expired`,
      }),
    }),
  );

describe('MessageActions: message edit and delete windows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('past the window', () => {
    it('shows a notification on Edit instead of opening the composer', async () => {
      const { addNotification, channel } = await setup();
      await openMenu();
      await clickMenuItem(EDIT_TEXT);

      expectWindowNotification(addNotification, 'edit');
      expect(channel.messageComposer.editedMessage).toBeFalsy();
    });

    it('shows a notification on Delete instead of opening the delete alert', async () => {
      const { addNotification, handleDelete } = await setup();
      await openMenu();
      await clickMenuItem(DELETE_TEXT);

      expectWindowNotification(addNotification, 'delete');
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
      expect(handleDelete).not.toHaveBeenCalled();
    });

    it.each([
      ['Edit', EDIT_TEXT, DELETE_TEXT],
      ['Delete', DELETE_TEXT, EDIT_TEXT],
    ])(
      'closes the menu when %s shows the notification',
      async (_, clickedText, otherText) => {
        await setup();
        await openMenu();
        await clickMenuItem(clickedText);

        expect(screen.queryByText(otherText)).not.toBeInTheDocument();
      },
    );

    it('applies the edit and delete windows independently', async () => {
      const { addNotification, channel } = await setup({ deleteWindow: 0 });
      await openMenu();
      await clickMenuItem(EDIT_TEXT);
      expectWindowNotification(addNotification, 'edit');
      expect(channel.messageComposer.editedMessage).toBeFalsy();

      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });
  });

  describe('works as before', () => {
    it('opens the composer and the delete alert inside the window', async () => {
      const { addNotification, channel, message } = await setup({ secondsAgo: 10 });
      await openMenu();
      await clickMenuItem(EDIT_TEXT);
      expect(channel.messageComposer.editedMessage?.id).toBe(message.id);

      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(addNotification).not.toHaveBeenCalled();
    });

    it('opens the composer and the delete alert when the channel type sets no window', async () => {
      const { addNotification, channel, message } = await setup({
        deleteWindow: 0,
        editWindow: 0,
      });
      await openMenu();
      await clickMenuItem(EDIT_TEXT);
      expect(channel.messageComposer.editedMessage?.id).toBe(message.id);

      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(addNotification).not.toHaveBeenCalled();
    });

    it('opens the composer and the delete alert for a user who may edit and delete any message', async () => {
      const { addNotification, channel, message } = await setup({
        capabilities: [
          'update-own-message',
          'delete-own-message',
          'update-any-message',
          'delete-any-message',
        ],
      });
      await openMenu();
      await clickMenuItem(EDIT_TEXT);
      expect(channel.messageComposer.editedMessage?.id).toBe(message.id);

      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(addNotification).not.toHaveBeenCalled();
    });
  });

  describe('when the server rejects the delete for the window', () => {
    it('shows the window notification instead of the generic error', async () => {
      const handleDelete = vi
        .fn()
        .mockRejectedValue(Object.assign(new Error('window passed'), { code: 142 }));
      const { addNotification } = await setup({ handleDelete, secondsAgo: 10 });
      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      await act(async () => {
        await fireEvent.click(screen.getByTestId('delete-message-alert-delete-button'));
      });

      expect(handleDelete).toHaveBeenCalledTimes(1);
      expectWindowNotification(addNotification, 'delete');
      expect(addNotification).not.toHaveBeenCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({ severity: 'error' }),
        }),
      );
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('keeps the generic error for any other failure', async () => {
      const handleDelete = vi.fn().mockRejectedValue(new Error('boom'));
      const { addNotification } = await setup({ handleDelete, secondsAgo: 10 });
      await openMenu();
      await clickMenuItem(DELETE_TEXT);
      await act(async () => {
        await fireEvent.click(screen.getByTestId('delete-message-alert-delete-button'));
      });

      expect(addNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Error deleting message',
          options: expect.objectContaining({
            originalError: expect.objectContaining({ message: 'boom' }),
            severity: 'error',
            type: 'api:message:delete:failed',
          }),
        }),
      );
    });
  });

  describe('hiding through isVisible', () => {
    // The "Hiding example" of REACT-1715: an app hides Edit and Delete once their windows have passed
    // by extending the default actions' own `isVisible` rules with the channel the filter passes in.
    const hideOnceWindowExpired = (actionSet: MessageActionSetItem[]) =>
      actionSet.map((action) => {
        if (action.placement === 'quick-dropdown-toggle') return action;
        const type: OwnMessageWindowAction | undefined =
          action.type === 'edit'
            ? 'edit'
            : action.type === 'delete'
              ? 'delete'
              : undefined;
        if (!type) return action;
        return {
          ...action,
          isVisible: (params: MessageActionVisibilityFilterParams) =>
            (action.isVisible?.(params) ?? true) &&
            !isOwnMessageWindowExpired(params.channel, params.message, type),
        };
      });

    const messageActionSet = hideOnceWindowExpired(defaultMessageActionSet);

    it('passes the message channel to isVisible', async () => {
      const isVisible = vi.fn(() => true);
      const { channel } = await setup({
        messageActionsProps: {
          messageActionSet: defaultMessageActionSet.map((action) =>
            action.placement !== 'quick-dropdown-toggle' && action.type === 'edit'
              ? { ...action, isVisible }
              : action,
          ),
        },
      });

      expect(isVisible).toHaveBeenCalledWith(expect.objectContaining({ channel }));
    });

    it('removes Edit and Delete once their windows have passed', async () => {
      await setup({ messageActionsProps: { messageActionSet } });
      await openMenu();

      expect(screen.queryByText(EDIT_TEXT)).not.toBeInTheDocument();
      expect(screen.queryByText(DELETE_TEXT)).not.toBeInTheDocument();
    });

    it('removes only the action whose window has passed', async () => {
      await setup({ deleteWindow: 0, messageActionsProps: { messageActionSet } });
      await openMenu();

      expect(screen.queryByText(EDIT_TEXT)).not.toBeInTheDocument();
      expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument();
    });

    it('keeps Edit and Delete inside the window', async () => {
      await setup({ messageActionsProps: { messageActionSet }, secondsAgo: 10 });
      await openMenu();

      expect(screen.getByText(EDIT_TEXT)).toBeInTheDocument();
      expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument();
    });

    it('keeps Edit and Delete for a user who may edit and delete any message', async () => {
      await setup({
        capabilities: [
          'update-own-message',
          'delete-own-message',
          'update-any-message',
          'delete-any-message',
        ],
        messageActionsProps: { messageActionSet },
      });
      await openMenu();

      expect(screen.getByText(EDIT_TEXT)).toBeInTheDocument();
      expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument();
    });

    it('keeps the default rules of the actions it extends', async () => {
      await setup({
        messageActionsProps: { messageActionSet },
        messageOverrides: { poll_id: 'poll' },
        secondsAgo: 10,
      });
      await openMenu();

      // A poll has no content the composer can edit.
      expect(screen.queryByText(EDIT_TEXT)).not.toBeInTheDocument();
      expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument();
    });

    it('re-checks isVisible when the menu opens', async () => {
      vi.useFakeTimers({ now: new Date(), toFake: ['Date'] });
      try {
        await setup({
          deleteWindow: 0,
          messageActionsProps: { messageActionSet },
          secondsAgo: WINDOW_SECONDS - 5,
        });
        vi.setSystemTime(Date.now() + 10_000);
        await openMenu();

        expect(screen.queryByText(EDIT_TEXT)).not.toBeInTheDocument();
        expect(screen.getByText(DELETE_TEXT)).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
