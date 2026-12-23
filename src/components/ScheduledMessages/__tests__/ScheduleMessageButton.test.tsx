import '../../..';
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
import type { PropsWithChildren } from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import {
  CORE_NOTIFICATION_TYPE,
  formatMessage,
  isQueuedRequestError,
  ScheduledMessageErrorReason,
  Thread,
} from 'stream-chat';
import type {
  Channel as ChannelType,
  ScheduledMessageResponse,
  ScheduledMessageSubmitResult,
  StreamChat,
} from 'stream-chat';

import { axe } from '../../../../axe-helper';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { WithComponents } from '../../../context/WithComponents';
import type { ModalProps } from '../../Modal';
import { MessageComposer } from '../../MessageComposer';
import { ThreadProvider } from '../../Threads';
import { enterDate, enterTime, getDateField, getTimeField } from './scheduleTimeFields';
import type {
  ScheduleDateInputProps,
  ScheduleTimeInputProps,
} from '../ScheduleTimeDialog';
import {
  convertDateToTimestamp,
  erroredScheduledMessageApi,
  generateMessage,
  generateScheduledMessage,
  generateUser,
  hydrateScheduledMessages,
  initClientWithChannels,
  sendScheduledMessageApi,
  setWSConnectionStatus,
  STUB_MODAL_TEST_ID,
  StubModal,
  useMockedApis,
} from '../../../mock-builders';
import { MediaRecorderMock } from '../../../mock-builders/browser';

const user = generateUser({ id: 'user-id' });

const WEDNESDAY_MORNING = new Date(2026, 9, 28, 10, 30);
const MONDAY_MORNING = new Date(2026, 10, 2, 13, 0);
const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

const KeptMountedModal = ({ children, open }: PropsWithChildren<ModalProps>) => (
  <div hidden={!open}>{children}</div>
);

const channelDataWith = (ownCapabilities: string[]) => ({
  channel: {
    id: 'general',
    own_capabilities: ownCapabilities,
    type: 'messaging',
  },
});

type SetupOptions = {
  audioRecordingEnabled?: boolean;
  canSchedule?: boolean;
  components?: Parameters<typeof WithComponents>[0]['overrides'];
  text?: string;
};

const renderComposer = async ({
  audioRecordingEnabled = false,
  canSchedule = true,
  components = {},
  text = 'Launch moved to Monday',
}: SetupOptions = {}) => {
  const ownCapabilities = canSchedule
    ? ['send-message', 'schedule-message', 'upload-file']
    : ['send-message', 'upload-file'];
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [channelDataWith(ownCapabilities)],
    customUser: user,
  });

  await act(() => {
    render(
      <Chat client={client}>
        <WithComponents overrides={components}>
          <Channel channel={channel}>
            <MessageComposer audioRecordingEnabled={audioRecordingEnabled} />
          </Channel>
        </WithComponents>
      </Chat>,
    );
  });

  if (text) {
    await act(() => channel.messageComposer.textComposer.setText(text));
  }

  return { channel, client };
};

const openMenu = async () => {
  await act(() => fireEvent.click(screen.getByTestId('schedule-message-button')));

  return screen.findByTestId('schedule-message-menu');
};

const openDialog = async () => {
  await openMenu();
  await act(() => fireEvent.click(screen.getByText('Custom time')));

  return screen.findByTestId('schedule-message-dialog');
};

vi.mock('stream-chat', async (importOriginal) => {
  const streamChat = await importOriginal<typeof import('stream-chat')>();
  return { ...streamChat, isQueuedRequestError: vi.fn(streamChat.isQueuedRequestError) };
});

const getNotifications = (client: StreamChat) =>
  client.notifications.store.getLatestValue().notifications;

const mockSchedule = (channel: ChannelType) =>
  vi.spyOn(channel.messageComposer, 'scheduleMessage');

const scheduledResult = (
  scheduledMessage: ScheduledMessageResponse,
): ScheduledMessageSubmitResult => ({ scheduledMessage, status: 'scheduled' });

describe('ScheduleMessageButton', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
    vi.setSystemTime(WEDNESDAY_MORNING);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('split send button', () => {
    it('renders the chevron next to the send button with the capability', async () => {
      await renderComposer();

      const chevron = screen.getByTestId('schedule-message-button');

      expect(screen.getByTestId('send-button')).toBeInTheDocument();
      expect(chevron).toHaveAttribute('aria-haspopup', 'menu');
      expect(chevron).toHaveAttribute('aria-expanded', 'false');
      expect(chevron.closest('.str-chat__split-send-button')).not.toBeNull();
    });

    it('keeps the single send button without the capability', async () => {
      await renderComposer({ canSchedule: false });

      expect(screen.getByTestId('send-button')).toBeInTheDocument();
      expect(screen.queryByTestId('schedule-message-button')).not.toBeInTheDocument();
      expect(document.querySelector('.str-chat__split-send-button')).toBeNull();
    });

    it('hides the chevron for a slash command', async () => {
      await renderComposer({ text: '/giphy hello' });

      expect(screen.queryByTestId('schedule-message-button')).not.toBeInTheDocument();
    });

    it('comes back when the command that blocked scheduling is removed', async () => {
      const { channel } = await renderComposer({ text: '/giphy hello' });
      const { messageComposer } = channel;

      expect(screen.queryByTestId('schedule-message-button')).not.toBeInTheDocument();
      // a change in another store the rule reads, while the command still blocks
      await act(() => messageComposer.state.partialNext({ showReplyInChannel: true }));
      await act(() => messageComposer.textComposer.setText('hello'));

      expect(screen.getByTestId('schedule-message-button')).toBeInTheDocument();
    });

    it('stays with a shared location', async () => {
      const { channel } = await renderComposer();

      await act(() =>
        channel.messageComposer.locationComposer.setData({ latitude: 50, longitude: 14 }),
      );

      expect(screen.getByTestId('schedule-message-button')).toBeInTheDocument();
    });

    it('can be removed through ComponentContext', async () => {
      await renderComposer({ components: { ScheduleMessageButton: null } });

      expect(screen.getByTestId('send-button')).toBeInTheDocument();
      expect(screen.queryByTestId('schedule-message-button')).not.toBeInTheDocument();
    });

    it('still sends immediately from the send button', async () => {
      const { channel } = await renderComposer();
      const schedule = mockSchedule(channel);
      const sendMessage = vi
        .spyOn(channel, 'sendMessage')
        .mockResolvedValue(fromPartial({ message: { id: 'sent' } }));

      await act(() => fireEvent.click(screen.getByTestId('send-button')));

      await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
      expect(sendMessage.mock.calls[0][0].scheduled_at).toBeUndefined();
      expect(schedule).not.toHaveBeenCalled();
    });
  });

  describe('menu', () => {
    it('shows the heading, the presets and Custom time', async () => {
      await renderComposer();

      const menu = await openMenu();

      expect(menu).toHaveTextContent('Schedule message');
      expect(screen.getByText('Tomorrow at 09:00')).toBeInTheDocument();
      expect(screen.getByText('Tomorrow at 13:00')).toBeInTheDocument();
      expect(screen.getByText('Monday at 09:00')).toBeInTheDocument();
      expect(screen.getByText('Custom time')).toBeInTheDocument();
      expect(screen.getByTestId('schedule-message-button')).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });

    it('labels the next-Monday preset with the weekday on a Monday', async () => {
      vi.setSystemTime(MONDAY_MORNING);
      await renderComposer();

      await openMenu();

      expect(screen.getByText('Tomorrow at 09:00')).toBeInTheDocument();
      expect(screen.getByText('Monday at 09:00')).toBeInTheDocument();
    });

    // the banner confirms it
    it('schedules at the picked preset without a notification', async () => {
      const { channel, client } = await renderComposer();
      const serverScheduledAt = new Date(2026, 9, 29, 9, 0);
      const scheduledMessage = generateScheduledMessage({
        cid: channel.cid,
        scheduled_at: convertDateToTimestamp(serverScheduledAt),
      });
      const schedule = mockSchedule(channel).mockResolvedValue(
        scheduledResult(scheduledMessage),
      );

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      expect(schedule).toHaveBeenCalledWith(new Date(2026, 9, 29, 9, 0));
      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-menu')).not.toBeInTheDocument(),
      );
      expect(getNotifications(client)).toEqual([]);
    });

    it('says so when the server sent the message at once, its time having passed', async () => {
      const { channel, client } = await renderComposer();
      mockSchedule(channel).mockResolvedValue({ status: 'sent' });

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() =>
        expect(getNotifications(client)).toEqual([
          expect.objectContaining({
            message: 'Scheduled message sent',
            severity: 'success',
            type: 'api:scheduled-message:create:sent-now',
          }),
        ]),
      );
    });

    it('jumps to the sent message from the notification', async () => {
      const { channel, client } = await renderComposer();
      const messageId = channel.messageComposer.id;
      mockSchedule(channel).mockResolvedValue({ status: 'sent' });
      const jumpToMessage = vi
        .spyOn(channel.messagePaginator, 'jumpToMessage')
        .mockResolvedValue(true);

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));
      await waitFor(() => expect(getNotifications(client)).toHaveLength(1));

      const [viewAction] = getNotifications(client)[0].actions ?? [];
      expect(viewAction.label).toBe('View');
      await act(() => {
        viewAction.handler();
      });

      expect(jumpToMessage).toHaveBeenCalledWith(messageId);
    });

    it('sends the composition with scheduled_at to the API', async () => {
      const { channel, client } = await renderComposer();
      const scheduledMessage = generateScheduledMessage({ cid: channel.cid });
      useMockedApis(client, [sendScheduledMessageApi(scheduledMessage)]);
      const sendMessage = vi.spyOn(channel, 'sendMessage');

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 13:00')));

      await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
      expect(sendMessage.mock.calls[0][0].message.text).toBe('Launch moved to Monday');
      expect(sendMessage.mock.calls[0][0].scheduled_at).toEqual(
        new Date(2026, 9, 29, 13, 0),
      );
      await waitFor(() => expect(channel.messageComposer.textComposer.text).toBe(''));
    });

    it('sends the scheduled message once an attachment still uploading has finished', async () => {
      const { channel, client } = await renderComposer();
      const { attachmentManager } = channel.messageComposer;
      let finishUpload: (value: { file: string }) => void = () => undefined;
      channel.messageComposer.updateConfig({
        attachments: { pendingUploadsEnabled: true },
      });
      vi.spyOn(attachmentManager, 'isUploadEnabled', 'get').mockReturnValue(true);
      attachmentManager.setCustomUploadFn(
        () =>
          new Promise((resolve) => {
            finishUpload = resolve;
          }),
      );
      useMockedApis(client, [
        sendScheduledMessageApi(generateScheduledMessage({ cid: channel.cid })),
      ]);
      const sendMessage = vi.spyOn(channel, 'sendMessage');

      act(() => {
        void attachmentManager.uploadFiles([
          new File(['launch plan'], 'launch-plan.pdf', { type: 'application/pdf' }),
        ]);
      });
      await waitFor(() => expect(attachmentManager.uploadsInProgressCount).toBe(1));
      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 13:00')));

      expect(sendMessage).not.toHaveBeenCalled();
      await act(() => finishUpload({ file: 'https://cdn.example.com/launch-plan.pdf' }));
      await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
      expect(sendMessage.mock.calls[0][0].message.attachments).toEqual([
        expect.objectContaining({ asset_url: 'https://cdn.example.com/launch-plan.pdf' }),
      ]);
    });

    it('reports a preset that fails to schedule once, from the composer', async () => {
      const { client } = await renderComposer();
      useMockedApis(client, [
        erroredScheduledMessageApi(4, ScheduledMessageErrorReason.ChannelLimit),
      ]);

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() => expect(getNotifications(client)).toHaveLength(1));
      expect(getNotifications(client)).toEqual([
        expect.objectContaining({
          origin: expect.objectContaining({ emitter: 'MessageComposer' }),
          severity: 'error',
          type: CORE_NOTIFICATION_TYPE.scheduledMessageCreateFailed,
        }),
      ]);
    });

    it('adds no warning of its own when the picked preset cannot be scheduled', async () => {
      const { channel, client } = await renderComposer();
      const schedule = mockSchedule(channel).mockResolvedValue({ status: 'blocked' });

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() => expect(schedule).toHaveBeenCalled());
      expect(getNotifications(client)).toEqual([]);
    });

    it('adds no notification of its own when the picked preset fails', async () => {
      const { channel, client } = await renderComposer();
      const schedule = mockSchedule(channel).mockResolvedValue({
        error: new Error('failed'),
        status: 'failed',
      });

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() => expect(schedule).toHaveBeenCalled());
      expect(getNotifications(client)).toEqual([]);
    });

    it('adds no notification when the preset had nothing to send', async () => {
      const { channel, client } = await renderComposer();
      const schedule = mockSchedule(channel).mockResolvedValue({
        status: 'nothing-to-send',
      });

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() => expect(schedule).toHaveBeenCalled());
      expect(getNotifications(client)).toEqual([]);
    });

    it('refreshes the composer id when the server reports the id as taken', async () => {
      const { channel, client } = await renderComposer();
      useMockedApis(client, [
        erroredScheduledMessageApi(119, ScheduledMessageErrorReason.IdTaken),
      ]);
      const idBefore = channel.messageComposer.id;

      await openMenu();
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));

      await waitFor(() => expect(channel.messageComposer.id).not.toBe(idBefore));
      expect(channel.messageComposer.textComposer.text).toBe('Launch moved to Monday');
    });

    it('disables every time once the channel holds as many as it allows', async () => {
      const { channel, client } = await renderComposer();
      const schedule = mockSchedule(channel);
      await act(() =>
        hydrateScheduledMessages(
          client,
          channel.cid,
          Array.from({ length: 10 }, () =>
            generateScheduledMessage({ cid: channel.cid }),
          ),
        ),
      );

      const menu = await openMenu();

      expect(menu).toHaveTextContent('Limit reached (10 max)');
      const items = within(menu).getAllByRole('menuitem');
      expect(items).toHaveLength(4);
      items.forEach((item) => expect(item).toHaveAttribute('aria-disabled', 'true'));
      await act(() => fireEvent.click(screen.getByText('Tomorrow at 09:00')));
      await act(() => fireEvent.click(screen.getByText('Custom time')));

      expect(schedule).not.toHaveBeenCalled();
      expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument();
    });

    it('does not count failed messages towards the limit', async () => {
      const { channel, client } = await renderComposer();
      await act(() =>
        hydrateScheduledMessages(client, channel.cid, [
          ...Array.from({ length: 9 }, () =>
            generateScheduledMessage({ cid: channel.cid }),
          ),
          generateScheduledMessage({ cid: channel.cid, status: 'failed' }),
        ]),
      );

      const menu = await openMenu();

      expect(menu).toHaveTextContent('Schedule message');
      within(menu)
        .getAllByRole('menuitem')
        .forEach((item) => expect(item).not.toHaveAttribute('aria-disabled'));
    });

    it('has no axe violations', async () => {
      await renderComposer();

      const menu = await openMenu();

      expect(await axe(menu)).toHaveNoViolations();
    });
  });

  describe('custom time dialog', () => {
    it('opens with the message preview, the default time and the time zone', async () => {
      await renderComposer();

      const dialog = await openDialog();

      expect(dialog).toHaveTextContent('Schedule message');
      expect(dialog).toHaveTextContent('Launch moved to Monday');
      expect(getDateField()).toHaveValue('2026-10-28');
      expect(getTimeField()).toHaveValue('11:00');
      expect(dialog).toHaveTextContent(/Sent in your time zone \(GMT(\+0)?\)/);
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();
    });

    it('shows the picked date in the design format', async () => {
      await renderComposer();

      const dialog = await openDialog();
      enterDate('2026-11-03');

      expect(
        dialog.querySelector('.str-chat__schedule-message-dialog__date-value'),
      ).toHaveTextContent('Tue, Nov 3, 2026');
    });

    it('schedules at the picked date and time and closes', async () => {
      const { channel } = await renderComposer();
      const schedule = mockSchedule(channel).mockResolvedValue(
        scheduledResult(generateScheduledMessage({ cid: channel.cid })),
      );

      await openDialog();
      enterDate('2026-11-03');
      enterTime('16:45');
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(schedule).toHaveBeenCalledWith(new Date(2026, 10, 3, 16, 45));
      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
      );
    });

    it('blocks a time before the minimum lead time', async () => {
      await renderComposer();

      await openDialog();
      enterTime('10:31');

      expect(screen.getByText('Choose a later time')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeDisabled();
    });

    it('blocks a time beyond the maximum lead time', async () => {
      await renderComposer();

      await openDialog();
      enterDate('2027-06-01');

      expect(screen.getByText('Choose an earlier time')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeDisabled();
    });

    it('opens the picker from anywhere in the field, its icons included', async () => {
      await renderComposer();

      const dialog = await openDialog();
      const time = getTimeField() as HTMLInputElement;
      const showPicker = vi.fn();
      time.showPicker = showPicker;
      const caret = time
        .closest('.str-chat__form-text-input__wrapper')
        ?.querySelector('.str-chat__form-text-input__trailing');
      fireEvent.click(caret ?? dialog);

      expect(showPicker).toHaveBeenCalledTimes(1);
    });

    it('keeps the dialog open and shows the error when scheduling fails', async () => {
      const { channel } = await renderComposer();
      const schedule = mockSchedule(channel).mockResolvedValue({
        error: new Error('failed'),
        status: 'failed',
      });

      const dialog = await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        "Couldn't schedule message. Try again",
      );
      expect(screen.getByTestId('schedule-message-dialog')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();

      schedule.mockResolvedValue(
        scheduledResult(generateScheduledMessage({ cid: channel.cid })),
      );
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(schedule).toHaveBeenCalledTimes(2);
      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
      );
    });

    it('closes without an error when the request waits in the offline queue', async () => {
      const { channel, client } = await renderComposer();
      const queuedError = new Error('queued');
      vi.mocked(isQueuedRequestError).mockImplementationOnce(
        (error) => error === queuedError,
      );
      mockSchedule(channel).mockResolvedValue({ error: queuedError, status: 'failed' });

      await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
      );
      expect(getNotifications(client)).toEqual([]);
    });

    it('reports a failure only in the dialog, not also as a notification', async () => {
      const { channel, client } = await renderComposer();
      mockSchedule(channel).mockResolvedValue({
        error: new Error('failed'),
        status: 'failed',
      });

      const dialog = await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        "Couldn't schedule message. Try again",
      );
      expect(getNotifications(client)).toEqual([]);
    });

    it("keeps the composer's other notifications raised meanwhile", async () => {
      const { channel, client } = await renderComposer();
      const { messageComposer } = channel;
      mockSchedule(channel).mockImplementation(() => {
        client.notifications.addError({
          message: 'Failed to upload the file',
          options: { type: CORE_NOTIFICATION_TYPE.attachmentUploadFailed },
          origin: { context: { composer: messageComposer }, emitter: 'MessageComposer' },
        });
        return Promise.resolve({ error: new Error('failed'), status: 'failed' });
      });

      const dialog = await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      await within(dialog).findByRole('alert');
      expect(getNotifications(client)).toEqual([
        expect.objectContaining({ message: 'Failed to upload the file' }),
      ]);
    });

    it.each(['blocked', 'nothing-to-send'] as const)(
      'keeps the dialog open when the message is %s',
      async (status) => {
        const { channel } = await renderComposer();
        mockSchedule(channel).mockResolvedValue({ status });

        const dialog = await openDialog();
        await act(() =>
          fireEvent.click(screen.getByRole('button', { name: 'Schedule' })),
        );

        expect(await within(dialog).findByRole('alert')).toHaveTextContent(
          "Couldn't schedule message. Try again",
        );
        expect(screen.getByTestId('schedule-message-dialog')).toBeInTheDocument();
      },
    );

    it('disables Schedule while offline and enables it again on reconnect', async () => {
      const { client } = await renderComposer();

      await openDialog();
      await act(() => setWSConnectionStatus(client, false));

      expect(screen.getByRole('button', { name: 'Schedule' })).toBeDisabled();

      await act(() => setWSConnectionStatus(client, true));

      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();
    });

    it('checks the time again on submit, against the limits as of then', async () => {
      const { channel } = await renderComposer();
      const schedule = mockSchedule(channel);

      await openDialog();
      enterTime('10:35');
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();
      // the dialog stayed open: 10:35 is now in the past and would be sent at once
      vi.setSystemTime(new Date(2026, 9, 28, 10, 40));
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(schedule).not.toHaveBeenCalled();
      expect(screen.getByText('Choose a later time')).toBeInTheDocument();
      expect(screen.getByTestId('schedule-message-dialog')).toBeInTheDocument();
    });

    it('takes date and time fields from their slots', async () => {
      const DateInput = ({ onChange, value }: ScheduleDateInputProps) => (
        <input
          aria-label='Custom date'
          onChange={({ target }) => onChange(target.value)}
          value={value}
        />
      );
      const TimeInput = ({ onChange, value }: ScheduleTimeInputProps) => (
        <input
          aria-label='Custom time'
          onChange={({ target }) => onChange(target.value)}
          value={value}
        />
      );
      const { channel } = await renderComposer({
        components: { ScheduleDateInput: DateInput, ScheduleTimeInput: TimeInput },
      });
      const schedule = mockSchedule(channel).mockResolvedValue(
        scheduledResult(generateScheduledMessage({ cid: channel.cid })),
      );

      await openDialog();
      expect(screen.queryByLabelText('Date')).not.toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Custom date'), {
        target: { value: '2026-11-03' },
      });
      fireEvent.change(screen.getByLabelText('Custom time'), {
        target: { value: '16:45' },
      });
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(schedule).toHaveBeenCalledWith(new Date(2026, 10, 3, 16, 45));
    });

    it('closes without scheduling on Cancel', async () => {
      const { channel } = await renderComposer();
      const schedule = mockSchedule(channel);

      await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));

      expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument();
      expect(schedule).not.toHaveBeenCalled();
    });

    it('renders a non-portalling Modal inside the Channel of the composer it schedules from', async () => {
      const ownCapabilities = ['send-message', 'schedule-message'];
      const {
        channels: [first, second],
        client,
      } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              id: 'first',
              own_capabilities: ownCapabilities,
              type: 'messaging',
            },
          },
          {
            channel: {
              id: 'second',
              own_capabilities: ownCapabilities,
              type: 'messaging',
            },
          },
        ],
        customUser: user,
      });

      const { container } = await act(() =>
        render(
          <Chat client={client}>
            <WithComponents overrides={{ Modal: StubModal }}>
              <Channel channel={first}>
                <MessageComposer />
              </Channel>
              <Channel channel={second}>
                <MessageComposer />
              </Channel>
            </WithComponents>
          </Chat>,
        ),
      );
      await act(() => second.messageComposer.textComposer.setText('Reply on Monday'));
      const [, secondChannelRoot] =
        container.querySelectorAll<HTMLElement>('.str-chat__channel');
      await act(() =>
        fireEvent.click(within(secondChannelRoot).getByTestId('schedule-message-button')),
      );
      await act(() => fireEvent.click(screen.getByText('Custom time')));

      const dialog = await screen.findByTestId('schedule-message-dialog');

      expect(dialog).toHaveTextContent('Reply on Monday');
      expect(screen.getByTestId(STUB_MODAL_TEST_ID).parentElement).toBe(
        secondChannelRoot,
      );
    });

    it('starts from the current time on every opening, with a Modal that keeps its children mounted', async () => {
      vi.useFakeTimers({
        now: WEDNESDAY_MORNING,
        shouldAdvanceTime: true,
        toFake: ['Date', 'setInterval', 'clearInterval'],
      });
      await renderComposer({ components: { Modal: KeptMountedModal } });
      expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument();

      await openDialog();
      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Cancel' })));
      await waitFor(() =>
        expect(screen.getByTestId('schedule-message-button')).toHaveFocus(),
      );
      await act(() => vi.advanceTimersByTime(FOUR_HOURS_MS));
      const reopenedDialog = await openDialog();

      expect(screen.getByRole('button', { name: 'Schedule' })).toBeEnabled();
      expect(reopenedDialog).not.toHaveTextContent('Choose a later time');
    });

    it('has no axe violations', async () => {
      await renderComposer();

      const dialog = await openDialog();

      expect(await axe(dialog)).toHaveNoViolations();
    });
  });

  describe('custom time dialog with audio recording enabled', () => {
    beforeEach(() => {
      window.MediaRecorder = MediaRecorderMock as unknown as typeof MediaRecorder;
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: vi.fn().mockResolvedValue({}) },
      });
    });

    afterEach(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: undefined,
      });
    });

    it('stays open and shows the error when the composer empties during a failed request', async () => {
      const { channel, client } = await renderComposer({ audioRecordingEnabled: true });
      useMockedApis(client, [
        erroredScheduledMessageApi(116, ScheduledMessageErrorReason.TooFar),
      ]);

      const dialog = await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Choose an earlier time',
      );
      expect(screen.getByTestId('schedule-message-dialog')).toBe(dialog);
      expect(channel.messageComposer.textComposer.text).toBe('Launch moved to Monday');
    });

    it('closes and shows the recording button once the request succeeds', async () => {
      const { channel, client } = await renderComposer({ audioRecordingEnabled: true });
      useMockedApis(client, [
        sendScheduledMessageApi(generateScheduledMessage({ cid: channel.cid })),
      ]);

      await openDialog();
      await act(() => fireEvent.click(screen.getByRole('button', { name: 'Schedule' })));

      await waitFor(() =>
        expect(screen.queryByTestId('schedule-message-dialog')).not.toBeInTheDocument(),
      );
      expect(screen.getByTestId('start-recording-audio-button')).toBeInTheDocument();
    });
  });

  describe('custom time dialog of a thread composer with no Channel mounted', () => {
    it('opens', async () => {
      const {
        channels: [channel],
        client,
      } = await initClientWithChannels({
        channelsData: [channelDataWith(['send-message', 'schedule-message'])],
        customUser: user,
      });
      const thread = new Thread({
        channel,
        client,
        parentMessage: formatMessage(generateMessage({ cid: channel.cid })),
      });

      await act(() => {
        render(
          <Chat client={client}>
            <ThreadProvider thread={thread}>
              <MessageComposer />
            </ThreadProvider>
          </Chat>,
        );
      });
      await act(() => thread.messageComposer.textComposer.setText('Reply on Monday'));

      const dialog = await openDialog();

      expect(dialog).toHaveTextContent('Reply on Monday');
    });
  });
});
