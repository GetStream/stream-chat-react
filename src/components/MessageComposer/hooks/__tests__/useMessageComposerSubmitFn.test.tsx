import React from 'react';
import type { PropsWithChildren } from 'react';
import { act, renderHook } from '@testing-library/react';

import { useMessageComposerSubmitFn } from '../useMessageComposerSubmitFn';
import { Chat } from '../../../Chat';
import { Channel as ChannelComponent } from '../../../Channel';
import {
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../../mock-builders';

const WINDOW_SECONDS = 60;
const EDIT_EXPIRED_TEXT = 'You can no longer edit this message';
const me = generateUser({ id: 'me', name: 'me' });
const otherUser = generateUser({ id: 'other', name: 'other' });

const setup = async ({
  capabilities = ['update-own-message'],
  editWindow = WINDOW_SECONDS,
  secondsAgo = 3600,
  user = me,
}: {
  capabilities?: string[];
  editWindow?: number;
  secondsAgo?: number;
  user?: ReturnType<typeof generateUser>;
} = {}) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: {
          config: { message_edit_window: editWindow },
          own_capabilities: capabilities,
        },
      },
    ],
    customUser: me,
  });
  const message = generateMessage({
    text: 'Original text',
    timestamp: new Date(Date.now() - secondsAgo * 1000),
    user,
  });
  const { messageComposer } = channel;
  const update = vi.spyOn(messageComposer, 'update').mockResolvedValue('sent');
  const send = vi.spyOn(messageComposer, 'send').mockResolvedValue('sent');
  const addNotification = vi.spyOn(client.notifications, 'add');

  const wrapper = ({ children }: PropsWithChildren) => (
    <Chat client={client}>
      <ChannelComponent channel={channel}>{children}</ChannelComponent>
    </Chat>
  );
  const { result } = renderHook(() => useMessageComposerSubmitFn(), { wrapper });

  const startEditing = () =>
    act(() => {
      messageComposer.initState({ composition: message });
    });
  const submit = async () => {
    let submitResult: unknown;
    await act(async () => {
      submitResult = await result.current();
    });
    return submitResult;
  };

  return {
    addNotification,
    message,
    messageComposer,
    send,
    startEditing,
    submit,
    update,
  };
};

const expectWindowNotification = (addNotification: ReturnType<typeof vi.spyOn>) =>
  expect(addNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      message: EDIT_EXPIRED_TEXT,
      options: expect.objectContaining({
        severity: 'info',
        type: 'validation:message:edit:window-expired',
      }),
    }),
  );

describe('useMessageComposerSubmitFn: message edit window', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not send an edit of the own message past the window and says so', async () => {
    const { addNotification, message, messageComposer, startEditing, submit, update } =
      await setup();
    startEditing();
    messageComposer.textComposer.setText('Changed text');

    expect(await submit()).toBe('nothing-to-send');
    expect(update).not.toHaveBeenCalled();
    expectWindowNotification(addNotification);
    expect(messageComposer.editedMessage?.id).toBe(message.id);
    expect(messageComposer.textComposer.text).toBe('Changed text');
  });

  it('refuses an edit opened inside the window and submitted after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { addNotification, startEditing, submit, update } = await setup({
      secondsAgo: WINDOW_SECONDS - 10,
    });
    startEditing();
    vi.setSystemTime(Date.now() + 20 * 1000);

    expect(await submit()).toBe('nothing-to-send');
    expect(update).not.toHaveBeenCalled();
    expectWindowNotification(addNotification);
  });

  it.each([
    ['inside the window', { secondsAgo: 10 }],
    ['without a window', { editWindow: 0 }],
    [
      'for a user who can edit any message',
      { capabilities: ['update-own-message', 'update-any-message'] },
    ],
    ['for another user’s message', { user: otherUser }],
  ])('sends the edit %s', async (_, options) => {
    const { addNotification, startEditing, submit, update } = await setup(options);
    startEditing();

    expect(await submit()).toBe('sent');
    expect(update).toHaveBeenCalledTimes(1);
    expect(addNotification).not.toHaveBeenCalled();
  });

  it('sends a new message whatever the window', async () => {
    const { addNotification, send, submit, update } = await setup();

    expect(await submit()).toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    expect(addNotification).not.toHaveBeenCalled();
  });
});
