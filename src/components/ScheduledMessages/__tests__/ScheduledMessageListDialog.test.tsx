import '../../..';
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { formatMessage, Thread } from 'stream-chat';

import { axe } from '../../../../axe-helper';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { ThreadProvider } from '../../Threads';
import { WithComponents } from '../../../context';
import {
  generateMessage,
  generateUser,
  initClientWithChannels,
  STUB_MODAL_TEST_ID,
  StubModal,
} from '../../../mock-builders';
import { ScheduledMessageListDialog } from '../ScheduledMessageListDialog';

const DIALOG_TEST_ID = 'scheduled-message-list-dialog';

const setup = async () => {
  const {
    channels: [first, second],
    client,
  } = await initClientWithChannels({
    channelsData: [
      { channel: { id: 'first', type: 'messaging' } },
      { channel: { id: 'second', type: 'messaging' } },
    ],
    customUser: generateUser({ id: 'user-id' }),
  });

  return { client, first, second };
};

describe('ScheduledMessageListDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens with no Channel on the page, as for a thread in the threads view', async () => {
    const { client, first } = await setup();
    const thread = new Thread({
      channel: first,
      client,
      parentMessage: formatMessage(generateMessage({ cid: first.cid })),
    });

    await act(() => {
      render(
        <Chat client={client}>
          <ThreadProvider thread={thread}>
            <ScheduledMessageListDialog
              close={vi.fn()}
              open
              openInComposer={vi.fn()}
              scheduledMessages={thread.scheduledMessages}
            />
          </ThreadProvider>
        </Chat>,
      );
    });

    expect(await screen.findByTestId(DIALOG_TEST_ID)).toHaveTextContent(
      'Scheduled replies',
    );
  });

  it('renders a non-portalling Modal inside the second of two Channels', async () => {
    const { client, first, second } = await setup();

    const { container } = await act(() =>
      render(
        <Chat client={client}>
          <WithComponents overrides={{ Modal: StubModal }}>
            <Channel channel={first}>
              <div />
            </Channel>
            <Channel channel={second}>
              <ScheduledMessageListDialog
                close={vi.fn()}
                open
                openInComposer={vi.fn()}
                scheduledMessages={second.scheduledMessages}
              />
            </Channel>
          </WithComponents>
        </Chat>,
      ),
    );

    const dialog = await screen.findByTestId(DIALOG_TEST_ID);
    const [, secondChannelRoot] = container.querySelectorAll('.str-chat__channel');
    expect(within(dialog).getByText('Scheduled messages')).toBeInTheDocument();
    expect(screen.getByTestId(STUB_MODAL_TEST_ID).closest('.str-chat__channel')).toBe(
      secondChannelRoot,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
