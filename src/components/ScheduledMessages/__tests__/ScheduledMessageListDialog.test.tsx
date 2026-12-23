import '../../..';
import React from 'react';
import { act, cleanup, render, screen, within } from '@testing-library/react';

import { axe } from '../../../../axe-helper';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { WithComponents } from '../../../context';
import {
  generateUser,
  initClientWithChannels,
  STUB_MODAL_TEST_ID,
  StubModal,
} from '../../../mock-builders';
import { ScheduledMessageListDialog } from '../ScheduledMessageListDialog';

const DIALOG_TEST_ID = 'scheduled-message-list-dialog';

describe('ScheduledMessageListDialog', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders a non-portalling Modal inside the second of two Channels', async () => {
    const {
      channels: [first, second],
      client,
    } = await initClientWithChannels({
      channelsData: ['first', 'second'].map((id) => ({
        channel: { id, type: 'messaging' },
      })),
      customUser: generateUser({ id: 'user-id' }),
    });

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
    expect(screen.getByTestId(STUB_MODAL_TEST_ID).parentElement).toBe(secondChannelRoot);
    expect(await axe(container)).toHaveNoViolations();
  });
});
