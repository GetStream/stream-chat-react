import React from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import {
  SCHEDULED_MESSAGE_FAILURE_REASON,
  SCHEDULED_MESSAGE_STATUS,
  StreamAPIError,
} from 'stream-chat';
import type { ChannelConfig, ScheduledMessageResponse, StreamChat } from 'stream-chat';

import { axe } from '../../../../axe-helper';
import {
  ChatProvider,
  DialogManagerProvider,
  TranslationProvider,
  useChatContext,
} from '../../../context';
import { WithComponents } from '../../../context/WithComponents';
import { Streami18n } from '../../../i18n';
import {
  convertDateToTimestamp,
  generateMember,
  generateScheduledMessage,
  generateScheduledMessageChannel,
  generateUser,
  getTestClientWithUser,
  hydrateScheduledMessages,
  mockChatContext,
} from '../../../mock-builders';
import { SCHEDULED_MESSAGE_NOTIFICATION_TYPE } from '../constants';
import { getChannelByCid } from '../utils';
import { ScheduledMessageList } from '../ScheduledMessageList';
import { ScheduledMessageItem } from '../ScheduledMessageItem';
import type { ScheduledMessageItemProps } from '../ScheduledMessageItem';
import { defaultScheduledMessageActionSet } from '../ScheduledMessageActions';
import type { ScheduledMessageActionSetItem } from '../ScheduledMessageActions';
import type { ScheduledMessageDeleteAlertProps } from '../ScheduledMessageDeleteAlert';
import { enterDate, enterTime, getDateField, getTimeField } from './scheduleTimeFields';

type OpenInComposer = NonNullable<ScheduledMessageItemProps['openInComposer']>;

const cid = 'messaging:general';

const ChannelScheduledMessageList = ({
  openInComposer,
}: {
  openInComposer?: OpenInComposer;
}) => {
  const { client } = useChatContext();
  return (
    <ScheduledMessageList
      openInComposer={openInComposer}
      scheduledMessages={getChannelByCid(client, cid).scheduledMessages}
    />
  );
};

const getChannel = (client: StreamChat) => client.channel('messaging', 'general');

type ScheduledMessageRequestHandlers = NonNullable<ChannelConfig['requestHandlers']>;

const setRequestHandlers = (
  client: StreamChat,
  requestHandlers: ScheduledMessageRequestHandlers,
) => getChannel(client).configState.partialNext({ requestHandlers });

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
};

const getRowByText = (text: string) =>
  screen.getByText(text).closest<HTMLElement>('[data-testid="scheduled-message-item"]');

const WEDNESDAY_MORNING = new Date(2026, 9, 28, 10, 30);

const notFoundError = new StreamAPIError('not found', {
  code: 16,
  response: fromPartial<NonNullable<StreamAPIError['response']>>({
    data: { code: 16 },
    status: 404,
  }),
  status: 404,
});

type RenderActionsOptions = {
  components?: Parameters<typeof WithComponents>[0]['overrides'];
  isChannelLoaded?: boolean;
  openInComposer?: OpenInComposer;
  scheduledMessage?: ScheduledMessageResponse;
};

const renderActions = async ({
  components = {},
  isChannelLoaded = true,
  openInComposer,
  scheduledMessage = generateScheduledMessage({
    cid,
    message: { custom: {}, text: 'Launch moved to Monday' },
    scheduled_at: convertDateToTimestamp(new Date(2026, 9, 29, 9, 0)),
  }),
}: RenderActionsOptions = {}) => {
  const client = await getTestClientWithUser({ id: 'user-id' });
  hydrateScheduledMessages(client, cid, [scheduledMessage]);
  if (isChannelLoaded) {
    const channel = getChannel(client);
    channel.data = {
      ...channel.data,
      own_capabilities: ['send-message', 'schedule-message'],
    };
  }

  const { t, tDateTimeParser } = await new Streami18n({ language: 'en' }).init();

  const view = render(
    <WithComponents overrides={components}>
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={{ t, tDateTimeParser, userLanguage: 'en' }}>
          <DialogManagerProvider id='scheduled-message-actions-test-dialog-manager'>
            <ChannelScheduledMessageList openInComposer={openInComposer} />
          </DialogManagerProvider>
        </TranslationProvider>
      </ChatProvider>
    </WithComponents>,
  );

  return { ...view, client, scheduledMessage };
};

const openActionsMenu = async () => {
  await act(() =>
    fireEvent.click(screen.getByTestId('scheduled-message-actions-button')),
  );

  return screen.findByTestId('scheduled-message-actions-menu');
};

const selectAction = async (action: string) => {
  await openActionsMenu();
  await act(() =>
    fireEvent.click(screen.getByTestId(`scheduled-message-action-${action}`)),
  );
};

const getNotificationTypes = (client: StreamChat) =>
  client.notifications.store.getLatestValue().notifications.map(({ type }) => type);

const getMenuLabels = () =>
  screen.getAllByRole('menuitem').map(({ textContent }) => textContent?.trim());

describe('ScheduledMessageActions', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(WEDNESDAY_MORNING);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('offers an Edit button and Reschedule, Send now and Delete for a scheduled message', async () => {
    await renderActions({ openInComposer: vi.fn() });

    await openActionsMenu();

    expect(screen.getByTestId('scheduled-message-edit-button')).toBeInTheDocument();
    expect(getMenuLabels()).toEqual(['Reschedule', 'Send now', 'Delete']);
    expect(screen.getAllByRole('separator')).toHaveLength(1);
  });

  it('opens the actions menu when the row itself is clicked', async () => {
    await renderActions({ openInComposer: vi.fn() });

    await act(() =>
      fireEvent.click(screen.getByText('Send Thu, Oct 29 at 09:00', { exact: false })),
    );

    expect(
      await screen.findByTestId('scheduled-message-actions-menu'),
    ).toBeInTheDocument();
  });

  it('says a sending message is still sending when its row is clicked, opening no menu', async () => {
    const { client } = await renderActions({
      scheduledMessage: generateScheduledMessage({
        cid,
        message: { custom: {}, text: 'Launch moved to Monday' },
        scheduled_at: convertDateToTimestamp(new Date(2026, 9, 29, 9, 0)),
        status: 'sending',
      }),
    });

    await act(() => fireEvent.click(screen.getByText('Sending...')));

    expect(getNotificationTypes(client)).toEqual([
      SCHEDULED_MESSAGE_NOTIFICATION_TYPE.stillSending,
    ]);
    expect(
      screen.queryByTestId('scheduled-message-actions-menu'),
    ).not.toBeInTheDocument();
  });

  it('marks a thread reply in its row', async () => {
    const client = await getTestClientWithUser({ id: 'user-id' });
    const { t, tDateTimeParser } = await new Streami18n({ language: 'en' }).init();
    const threadReply = generateScheduledMessage({
      cid,
      message: { custom: {}, parent_id: 'parent-id', text: 'Launch moved to Monday' },
      scheduled_at: convertDateToTimestamp(new Date(2026, 9, 29, 9, 0)),
    });

    render(
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={{ t, tDateTimeParser, userLanguage: 'en' }}>
          <DialogManagerProvider id='scheduled-message-thread-reply-test-dialog-manager'>
            <ScheduledMessageItem scheduledMessage={threadReply} />
          </DialogManagerProvider>
        </TranslationProvider>
      </ChatProvider>,
    );

    expect(screen.getByText('Thread reply:')).toBeInTheDocument();
  });

  it('leaves out Edit when the list has no edit handler', async () => {
    await renderActions();

    await openActionsMenu();

    expect(screen.queryByTestId('scheduled-message-edit-button')).not.toBeInTheDocument();
    expect(getMenuLabels()).toEqual(['Reschedule', 'Send now', 'Delete']);
  });

  describe('in a channel that allows neither sending nor scheduling', () => {
    // as a frozen channel does
    const removeComposeCapabilities = (client: StreamChat) =>
      act(() => {
        const channel = getChannel(client);
        channel.data = { ...channel.data, own_capabilities: [] };
      });

    it('disables Edit, keeping it focusable and saying why', async () => {
      const openInComposer = vi.fn();
      const { client } = await renderActions({ openInComposer });
      removeComposeCapabilities(client);

      const edit = screen.getByTestId('scheduled-message-edit-button');
      fireEvent.click(edit);

      expect(edit).toHaveAttribute('aria-disabled', 'true');
      expect(edit).not.toBeDisabled();
      expect(edit).toHaveAccessibleDescription(
        "Unavailable: you can't send messages in this channel",
      );
      expect(openInComposer).not.toHaveBeenCalled();
    });

    it('disables Reschedule, Send now and Delete, keeping them focusable and saying why', async () => {
      const { client } = await renderActions();
      removeComposeCapabilities(client);
      const sendScheduledMessageNow = vi.spyOn(
        getChannel(client).messageOperations,
        'sendScheduledMessageNow',
      );

      await openActionsMenu();

      for (const action of ['reschedule', 'sendNow', 'delete']) {
        const menuItem = screen.getByTestId(`scheduled-message-action-${action}`);
        expect(menuItem).toHaveAttribute('aria-disabled', 'true');
        expect(menuItem).not.toBeDisabled();
        expect(menuItem).toHaveAccessibleDescription(
          "Unavailable: you can't send messages in this channel",
        );
        await act(() => fireEvent.click(menuItem));
      }

      expect(screen.getByTestId('scheduled-message-actions-menu')).toBeInTheDocument();
      expect(
        screen.queryByTestId('delete-scheduled-message-alert'),
      ).not.toBeInTheDocument();
      expect(
        document.querySelector('.str-chat__reschedule-message-modal'),
      ).not.toBeInTheDocument();
      expect(sendScheduledMessageNow).not.toHaveBeenCalled();
    });

    it('disables Edit of a failed message, keeping it focusable and saying why', async () => {
      const openInComposer = vi.fn();
      const { client } = await renderActions({
        openInComposer,
        scheduledMessage: generateScheduledMessage({
          cid,
          failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.ChannelFrozen,
          status: SCHEDULED_MESSAGE_STATUS.Failed,
        }),
      });
      removeComposeCapabilities(client);

      const edit = screen.getByTestId('scheduled-message-edit-button');
      fireEvent.click(edit);

      expect(edit).toHaveAttribute('aria-disabled', 'true');
      expect(edit).toHaveAccessibleDescription(
        "Unavailable: you can't send messages in this channel",
      );
      expect(openInComposer).not.toHaveBeenCalled();
    });
  });

  describe('a failed message', () => {
    const failedMessage = () =>
      generateScheduledMessage({
        cid,
        failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.InternalError,
        message: { custom: {}, text: 'Launch moved to Monday' },
        scheduled_at: convertDateToTimestamp(new Date(2026, 9, 27, 9, 0)),
        status: SCHEDULED_MESSAGE_STATUS.Failed,
      });

    it('offers an Edit button and Reschedule and Delete', async () => {
      await renderActions({ openInComposer: vi.fn(), scheduledMessage: failedMessage() });

      await openActionsMenu();

      expect(screen.getByTestId('scheduled-message-edit-button')).toBeInTheDocument();
      expect(getMenuLabels()).toEqual(['Reschedule', 'Delete']);
    });

    it('opens it in the composer from the Edit button', async () => {
      const openInComposer = vi.fn();
      const { scheduledMessage } = await renderActions({
        openInComposer,
        scheduledMessage: failedMessage(),
      });

      fireEvent.click(screen.getByTestId('scheduled-message-edit-button'));

      expect(openInComposer).toHaveBeenCalledWith(scheduledMessage);
    });

    it('reschedules it through stream-chat', async () => {
      const { client, scheduledMessage } = await renderActions({
        scheduledMessage: failedMessage(),
      });
      const rescheduleScheduledMessage = vi
        .spyOn(getChannel(client).messageOperations, 'rescheduleScheduledMessage')
        .mockResolvedValue(scheduledMessage);

      await selectAction('reschedule');
      const dialog = await screen.findByTestId('schedule-message-dialog');
      expect(dialog).toHaveTextContent('Reschedule message');

      enterDate('2026-10-29');
      enterTime('14:30');
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(rescheduleScheduledMessage).toHaveBeenCalledWith(
        expect.objectContaining({ id: scheduledMessage.id, status: 'failed' }),
        new Date(2026, 9, 29, 14, 30),
      );
      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
      );
    });
  });

  it('offers no actions while the message is being sent', async () => {
    await renderActions({
      scheduledMessage: generateScheduledMessage({
        cid,
        status: SCHEDULED_MESSAGE_STATUS.Sending,
      }),
    });

    expect(
      screen.queryByTestId('scheduled-message-actions-button'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('scheduled-message-edit-button')).not.toBeInTheDocument();
  });

  it('offers Copy and Delete for a message in a deleted channel', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn() },
    });
    await renderActions({
      openInComposer: vi.fn(),
      scheduledMessage: generateScheduledMessage({
        cid,
        failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.ChannelDeleted,
        message: { custom: {}, text: 'Launch moved to Monday' },
        status: SCHEDULED_MESSAGE_STATUS.Failed,
      }),
    });

    await openActionsMenu();

    expect(getMenuLabels()).toEqual(['Copy text', 'Delete']);
    // Delete stands apart in a two-item menu too
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('hands the scheduled message to the edit handler', async () => {
    const openInComposer = vi.fn();
    const { scheduledMessage } = await renderActions({ openInComposer });

    await act(() => fireEvent.click(screen.getByTestId('scheduled-message-edit-button')));

    expect(openInComposer).toHaveBeenCalledWith(scheduledMessage);
  });

  it('sends the message now and confirms it', async () => {
    const { client, scheduledMessage } = await renderActions();
    const sendNow = vi
      .spyOn(getChannel(client).messageOperations, 'sendScheduledMessageNow')
      .mockResolvedValue(scheduledMessage);

    await selectAction('sendNow');

    expect(sendNow).toHaveBeenCalledWith(scheduledMessage.id);
    await waitFor(() =>
      expect(getNotificationTypes(client)).toContain(
        SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sendNowSucceeded,
      ),
    );
  });

  it('reports a send-now failure with its error', async () => {
    const { client } = await renderActions();
    vi.spyOn(
      getChannel(client).messageOperations,
      'sendScheduledMessageNow',
    ).mockRejectedValue(notFoundError);

    await selectAction('sendNow');

    await waitFor(() =>
      expect(client.notifications.store.getLatestValue().notifications).toEqual([
        expect.objectContaining({
          // the error's own copy, given where the notification is made
          message: 'Already sent',
          originalError: notFoundError,
          type: SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sendNowFailed,
        }),
      ]),
    );
  });

  it('deletes only after the deletion is confirmed', async () => {
    const { client, scheduledMessage } = await renderActions();
    const deleteScheduledMessage = vi
      .spyOn(getChannel(client).messageOperations, 'deleteScheduledMessage')
      .mockResolvedValue(scheduledMessage);

    await selectAction('delete');
    const alert = await screen.findByTestId('delete-scheduled-message-alert');

    expect(alert).toHaveTextContent('Delete scheduled message?');
    expect(alert).toHaveTextContent("This message won't be sent. This can't be undone.");
    expect(deleteScheduledMessage).not.toHaveBeenCalled();

    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));

    expect(deleteScheduledMessage).toHaveBeenCalledWith(scheduledMessage.id);
  });

  it('keeps the actions focusable but inactive while a request runs', async () => {
    const { client } = await renderActions();
    vi.spyOn(
      getChannel(client).messageOperations,
      'deleteScheduledMessage',
    ).mockReturnValue(new Promise(() => undefined));

    await selectAction('delete');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));
    const toggle = screen.getByTestId('scheduled-message-actions-button');
    act(() => toggle.focus());
    await act(() => fireEvent.click(toggle));

    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    expect(toggle).not.toBeDisabled();
    expect(toggle).toHaveFocus();
    expect(
      screen.queryByTestId('scheduled-message-actions-menu'),
    ).not.toBeInTheDocument();
  });

  describe('while a request changing the message is in flight', () => {
    it('locks its actions until the server answers', async () => {
      const openInComposer = vi.fn();
      const { client, scheduledMessage } = await renderActions({ openInComposer });
      const response = deferred<{ scheduled_message: ScheduledMessageResponse }>();
      setRequestHandlers(client, {
        updateScheduledMessageRequest: () => response.promise as never,
      });

      let update: Promise<unknown> = Promise.resolve();
      act(() => {
        update = getChannel(client).messageOperations.updateScheduledMessage(
          scheduledMessage.id,
          { request: { scheduled_at: new Date(2026, 9, 30, 9, 0) } },
        );
      });

      const toggle = await screen.findByTestId('scheduled-message-actions-button');
      await waitFor(() => expect(toggle).toHaveAttribute('aria-disabled', 'true'));
      expect(screen.getByTestId('scheduled-message-edit-button')).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      await act(() =>
        fireEvent.click(screen.getByTestId('scheduled-message-edit-button')),
      );
      await act(() => fireEvent.click(screen.getByTestId('scheduled-message-item')));
      expect(openInComposer).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId('scheduled-message-actions-menu'),
      ).not.toBeInTheDocument();

      await act(async () => {
        response.resolve({
          scheduled_message: {
            ...scheduledMessage,
            scheduled_at: convertDateToTimestamp(new Date(2026, 9, 30, 9, 0)),
            updated_at: convertDateToTimestamp(new Date(2026, 9, 28, 10, 31)),
          },
        });
        await update;
      });

      expect(screen.getByTestId('scheduled-message-actions-button')).not.toHaveAttribute(
        'aria-disabled',
      );
    });

    it('lists a message being scheduled at once, locked until the server has it', async () => {
      const { client } = await renderActions();
      const response = deferred<{ scheduled_message: ScheduledMessageResponse }>();
      setRequestHandlers(client, {
        scheduleMessageRequest: () => response.promise as never,
      });
      const scheduledAt = new Date(2026, 9, 30, 9, 0);

      let schedule: Promise<unknown> = Promise.resolve();
      act(() => {
        schedule = getChannel(client).messageOperations.scheduleMessage({
          message: { id: 'new-message-id', text: 'Agenda for Friday' },
          options: { scheduled_at: scheduledAt },
        });
      });

      await waitFor(() => expect(getRowByText('Agenda for Friday')).not.toBeNull());
      const pendingRow = getRowByText('Agenda for Friday') as HTMLElement;
      expect(
        within(pendingRow).getByTestId('scheduled-message-actions-button'),
      ).toHaveAttribute('aria-disabled', 'true');

      await act(async () => {
        response.resolve({
          scheduled_message: generateScheduledMessage({
            cid,
            id: 'new-message-id',
            message: { custom: {}, text: 'Agenda for Friday' },
            scheduled_at: convertDateToTimestamp(scheduledAt),
          }),
        });
        await schedule;
      });

      const scheduledRow = getRowByText('Agenda for Friday') as HTMLElement;
      expect(
        within(scheduledRow).getByTestId('scheduled-message-actions-button'),
      ).not.toHaveAttribute('aria-disabled');
    });

    it('removes a message once its deletion is confirmed and brings it back when it fails', async () => {
      const { client } = await renderActions();
      const response = deferred<never>();
      setRequestHandlers(client, {
        deleteScheduledMessageRequest: () => response.promise,
      });

      await selectAction('delete');
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Delete' })));

      expect(screen.queryByTestId('scheduled-message-item')).not.toBeInTheDocument();

      await act(async () => {
        response.reject(new Error('network down'));
        await Promise.resolve();
      });

      expect(await screen.findByTestId('scheduled-message-item')).toBeInTheDocument();
      await waitFor(() =>
        expect(getNotificationTypes(client)).toContain(
          SCHEDULED_MESSAGE_NOTIFICATION_TYPE.deleteFailed,
        ),
      );
    });

    it('shows a message as sending once send now starts', async () => {
      const { client, scheduledMessage } = await renderActions();
      const response = deferred<{ scheduled_message: ScheduledMessageResponse }>();
      setRequestHandlers(client, {
        sendScheduledMessageNowRequest: () => response.promise as never,
      });

      await selectAction('sendNow');

      expect(await screen.findByText('Sending...')).toBeInTheDocument();

      await act(async () => {
        response.resolve({
          scheduled_message: {
            ...scheduledMessage,
            status: SCHEDULED_MESSAGE_STATUS.Sending,
            updated_at: convertDateToTimestamp(new Date(2026, 9, 28, 10, 31)),
          },
        });
        await Promise.resolve();
      });

      await waitFor(() =>
        expect(getNotificationTypes(client)).toContain(
          SCHEDULED_MESSAGE_NOTIFICATION_TYPE.sendNowSucceeded,
        ),
      );
    });

    it('has no accessibility violations with a locked row', async () => {
      const { client, container, scheduledMessage } = await renderActions();
      setRequestHandlers(client, {
        updateScheduledMessageRequest: () => new Promise(() => undefined),
      });

      act(() => {
        void getChannel(client).messageOperations.updateScheduledMessage(
          scheduledMessage.id,
          { request: { scheduled_at: new Date(2026, 9, 30, 9, 0) } },
        );
      });
      await waitFor(() =>
        expect(screen.getByTestId('scheduled-message-actions-button')).toHaveAttribute(
          'aria-disabled',
          'true',
        ),
      );

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  it('asks with the ScheduledMessageDeleteAlert slot', async () => {
    const CustomDeleteAlert = ({
      channelName,
      onDelete,
    }: ScheduledMessageDeleteAlertProps) => (
      <button onClick={onDelete} type='button'>
        Remove from {channelName ?? 'channel'}
      </button>
    );
    const { client, scheduledMessage } = await renderActions({
      components: { ScheduledMessageDeleteAlert: CustomDeleteAlert },
    });
    const deleteScheduledMessage = vi
      .spyOn(getChannel(client).messageOperations, 'deleteScheduledMessage')
      .mockResolvedValue(scheduledMessage);

    await selectAction('delete');
    await act(() => fireEvent.click(screen.getByRole('button', { name: /Remove from/ })));

    expect(
      screen.queryByTestId('delete-scheduled-message-alert'),
    ).not.toBeInTheDocument();
    expect(deleteScheduledMessage).toHaveBeenCalledWith(scheduledMessage.id);
  });

  it('keeps the message when the deletion is cancelled', async () => {
    const { client } = await renderActions();
    const deleteScheduledMessage = vi.spyOn(
      getChannel(client).messageOperations,
      'deleteScheduledMessage',
    );

    await selectAction('delete');
    await screen.findByTestId('delete-scheduled-message-alert');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));

    expect(deleteScheduledMessage).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId('delete-scheduled-message-alert'),
    ).not.toBeInTheDocument();
  });

  it('reschedules from the dialog pre-filled with the current time', async () => {
    const { client, scheduledMessage } = await renderActions();
    const updateScheduledMessage = vi
      .spyOn(getChannel(client).messageOperations, 'updateScheduledMessage')
      .mockResolvedValue(scheduledMessage);

    await selectAction('reschedule');
    const dialog = await screen.findByTestId('schedule-message-dialog');

    expect(dialog).toHaveTextContent('Reschedule message');
    expect(dialog).toHaveTextContent('Scheduled for Thu, Oct 29 at 09:00');
    expect(getDateField()).toHaveValue('2026-10-29');
    expect(getTimeField()).toHaveValue('09:00');

    enterTime('14:30');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(updateScheduledMessage).toHaveBeenCalledWith(scheduledMessage.id, {
      request: { scheduled_at: new Date(2026, 9, 29, 14, 30) },
    });
    await waitFor(() =>
      expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
    );
  });

  it('keeps the reschedule dialog open and reports a failure', async () => {
    const { client } = await renderActions();
    vi.spyOn(
      getChannel(client).messageOperations,
      'updateScheduledMessage',
    ).mockRejectedValue(notFoundError);

    await selectAction('reschedule');
    await screen.findByTestId('schedule-message-dialog');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    // the error's own copy: the message was sent meanwhile
    expect(await screen.findByText('Already sent')).toBeInTheDocument();
    // the dialog reports it, so it is not repeated as a notification
    expect(getNotificationTypes(client)).toEqual([]);
  });

  it('clears a reschedule failure once another time is picked', async () => {
    const { client } = await renderActions();
    vi.spyOn(
      getChannel(client).messageOperations,
      'updateScheduledMessage',
    ).mockRejectedValue(notFoundError);

    await selectAction('reschedule');
    await screen.findByTestId('schedule-message-dialog');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Save' })));
    expect(await screen.findByText('Already sent')).toBeInTheDocument();

    enterTime('14:30');

    expect(screen.queryByText('Already sent')).not.toBeInTheDocument();
  });

  it('saves the exact send time when neither field changes', async () => {
    const sendTime = new Date(2026, 9, 29, 9, 0, 45, 500);
    const scheduledMessage = generateScheduledMessage({
      cid,
      scheduled_at: convertDateToTimestamp(sendTime),
    });
    const { client } = await renderActions({ scheduledMessage });
    const updateScheduledMessage = vi
      .spyOn(getChannel(client).messageOperations, 'updateScheduledMessage')
      .mockResolvedValue(scheduledMessage);

    await selectAction('reschedule');
    await screen.findByTestId('schedule-message-dialog');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(updateScheduledMessage).toHaveBeenCalledWith(scheduledMessage.id, {
      request: { scheduled_at: sendTime },
    });
  });

  it('reports a reschedule failure without a specific reason generically', async () => {
    const { client } = await renderActions();
    vi.spyOn(
      getChannel(client).messageOperations,
      'updateScheduledMessage',
    ).mockRejectedValue(new Error('Network Error'));

    await selectAction('reschedule');
    await screen.findByTestId('schedule-message-dialog');
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Save' })));

    expect(
      await screen.findByText("Couldn't reschedule the message. Try again"),
    ).toBeInTheDocument();
  });

  it('explains in place of the time zone why a reschedule is too soon', async () => {
    await renderActions();

    await selectAction('reschedule');
    const dialog = await screen.findByTestId('schedule-message-dialog');
    enterDate('2026-10-28');
    enterTime('00:00');

    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      "Pick a later time. Editing can't send a message right away.",
    );
    expect(dialog).not.toHaveTextContent('Sent in your time zone');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('copies the text of a message from a deleted channel', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    await renderActions({
      scheduledMessage: generateScheduledMessage({
        cid,
        failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.ChannelDeleted,
        message: { custom: {}, text: 'Launch moved to Monday' },
        status: SCHEDULED_MESSAGE_STATUS.Failed,
      }),
    });

    await selectAction('copyMessageText');

    expect(writeText).toHaveBeenCalledWith('Launch moved to Monday');
  });

  it('reports a copy that fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const { client } = await renderActions({
      scheduledMessage: generateScheduledMessage({
        cid,
        failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.ChannelDeleted,
        message: { custom: {}, text: 'Launch moved to Monday' },
        status: SCHEDULED_MESSAGE_STATUS.Failed,
      }),
    });

    await selectAction('copyMessageText');

    await waitFor(() =>
      expect(getNotificationTypes(client)).toEqual([
        SCHEDULED_MESSAGE_NOTIFICATION_TYPE.copyFailed,
      ]),
    );
  });

  it('takes its actions from scheduledMessageActionSet', async () => {
    const copyLink = vi.fn();
    const CopyLink = () => (
      <button onClick={copyLink} role='menuitem' type='button'>
        Copy link
      </button>
    );
    const scheduledMessageActionSet: ScheduledMessageActionSetItem[] = [
      ...defaultScheduledMessageActionSet.filter(
        (action) =>
          action.placement === 'quick-dropdown-toggle' || action.type !== 'sendNow',
      ),
      { Component: CopyLink, placement: 'dropdown', type: 'copyLink' },
    ];
    await renderActions({
      components: {
        ScheduledMessageItem: (props: ScheduledMessageItemProps) => (
          <ScheduledMessageItem
            {...props}
            scheduledMessageActionSet={scheduledMessageActionSet}
          />
        ),
      },
    });

    await openActionsMenu();

    expect(getMenuLabels()).toEqual(['Reschedule', 'Delete', 'Copy link']);
  });

  describe('for a channel the client has not loaded', () => {
    const sara = generateUser({ id: 'sara', name: 'Sara Lee' });

    const toSara = (data: Partial<ScheduledMessageResponse> = {}) =>
      generateScheduledMessage({
        channel: generateScheduledMessageChannel({
          members: [
            generateMember({ user: sara }),
            generateMember({ user: generateUser({ id: 'user-id' }) }),
          ],
        }),
        cid,
        message: { custom: {}, text: 'Happy birthday Sara!' },
        scheduled_at: convertDateToTimestamp(new Date(2026, 9, 29, 9, 0)),
        ...data,
      });

    it('keeps every action available while its instance holds no capabilities yet', async () => {
      const { client } = await renderActions({
        isChannelLoaded: false,
        openInComposer: vi.fn(),
      });
      act(() => {
        getChannel(client);
      });

      await openActionsMenu();

      expect(screen.getByTestId('scheduled-message-edit-button')).not.toHaveAttribute(
        'aria-disabled',
      );
      for (const action of ['reschedule', 'sendNow', 'delete']) {
        expect(
          screen.getByTestId(`scheduled-message-action-${action}`),
        ).not.toHaveAttribute('aria-disabled');
      }
    });

    it('names the member the server sent in the delete confirmation', async () => {
      await renderActions({ isChannelLoaded: false, scheduledMessage: toSara() });

      await selectAction('delete');
      const alert = await screen.findByTestId('delete-scheduled-message-alert');

      expect(alert).toHaveTextContent(
        "This message to Sara Lee won't be sent. This can't be undone.",
      );
    });

    it('names the member the server sent when rescheduling a failed message', async () => {
      await renderActions({
        isChannelLoaded: false,
        scheduledMessage: toSara({
          failure_reason: SCHEDULED_MESSAGE_FAILURE_REASON.InternalError,
          scheduled_at: convertDateToTimestamp(new Date(2026, 9, 27, 9, 0)),
          status: SCHEDULED_MESSAGE_STATUS.Failed,
        }),
      });

      await selectAction('reschedule');
      const dialog = await screen.findByTestId('schedule-message-dialog');

      expect(dialog).toHaveTextContent('Message to Sara Lee');
    });
  });

  it('has no accessibility violations with the menu open', async () => {
    const { container } = await renderActions({ openInComposer: vi.fn() });

    await openActionsMenu();

    expect(await axe(container)).toHaveNoViolations();
  });
});
