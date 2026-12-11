import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ScheduledMessageResponse } from 'stream-chat';

import { axe } from '../../../../../../axe-helper';
import {
  ChatProvider,
  DialogManagerProvider,
  ModalContextProvider,
  TranslationProvider,
} from '../../../../../context';
import { WithComponents } from '../../../../../context/WithComponents';
import { Streami18n } from '../../../../../i18n';
import {
  generateChannel,
  generateScheduledMessage,
  generateUser,
  hydrateScheduledMessages,
  initClientWithChannels,
  mockChatContext,
} from '../../../../../mock-builders';
import type { GenerateChannelOptions } from '../../../../../mock-builders/generator/channel';
import { defaultChannelDetailSections } from '../../../ChannelDetail';
import { ChannelDetailProvider } from '../../../ChannelDetailContext';
import { ScheduledMessagesView } from '../ScheduledMessagesView';
import type { ScheduledMessageListProps } from '../../../../../components/ScheduledMessages';

const cid = 'messaging:general';

const isInChannel =
  (channelCid: string) =>
  ({ cid: scheduledMessageCid }: ScheduledMessageResponse) =>
    scheduledMessageCid === channelCid;

type RenderViewOptions = {
  channelData?: GenerateChannelOptions['channel'];
  hasChannelQueryList?: boolean;
};

const renderView = async (
  scheduledMessages: ScheduledMessageResponse[] = [],
  components: Parameters<typeof WithComponents>[0]['overrides'] = {},
  { channelData, hasChannelQueryList = true }: RenderViewOptions = {},
) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      generateChannel({ channel: { id: 'general', type: 'messaging', ...channelData } }),
    ],
    customUser: generateUser({ id: 'user-id' }),
  });
  const scheduledMessageCids = new Set([cid, ...scheduledMessages.map(({ cid }) => cid)]);
  if (hasChannelQueryList) {
    scheduledMessageCids.forEach((scheduledMessageCid) =>
      hydrateScheduledMessages(
        client,
        scheduledMessageCid,
        scheduledMessages.filter(isInChannel(scheduledMessageCid)),
      ),
    );
  }

  const close = vi.fn();
  const translators = await new Streami18n({ language: 'en' }).init();

  const view = render(
    <WithComponents overrides={components}>
      <ChatProvider value={mockChatContext({ client })}>
        <TranslationProvider value={{ ...translators, userLanguage: 'en' }}>
          <ModalContextProvider value={{ close }}>
            <DialogManagerProvider id='scheduled-messages-view-test-dialog-manager'>
              <ChannelDetailProvider channel={channel}>
                <ScheduledMessagesView />
              </ChannelDetailProvider>
            </DialogManagerProvider>
          </ModalContextProvider>
        </TranslationProvider>
      </ChatProvider>
    </WithComponents>,
  );

  return { ...view, channel, close };
};

describe('ScheduledMessagesView', () => {
  afterEach(() => {
    cleanup();
  });

  it('is one of the default channel detail sections', () => {
    const sectionIds = defaultChannelDetailSections.map(({ id }) => id);

    expect(sectionIds).toContain('scheduled-messages');
    expect(sectionIds.indexOf('scheduled-messages')).toBe(
      sectionIds.indexOf('pinned-messages') + 1,
    );
  });

  it('lists the scheduled messages of the channel', async () => {
    await renderView([
      generateScheduledMessage({
        cid,
        message: { custom: {}, text: 'Launch moved to Monday' },
      }),
      generateScheduledMessage({
        cid: 'messaging:random',
        message: { custom: {}, text: 'Elsewhere' },
      }),
    ]);

    expect(screen.getByText('Scheduled messages')).toBeInTheDocument();
    expect(screen.getByText('Launch moved to Monday')).toBeInTheDocument();
    expect(screen.queryByText('Elsewhere')).not.toBeInTheDocument();
  });

  it('shows the empty state when nothing is scheduled', async () => {
    await renderView();

    expect(screen.getByText('No scheduled messages')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Search' })).not.toBeInTheDocument();
  });

  it('shows the empty state, not the loading state, when the app has scheduling off', async () => {
    const { channel } = await renderView(
      [],
      {},
      {
        channelData: {
          config: {
            scheduled_messages_max_lead_time_seconds: undefined,
            scheduled_messages_max_per_channel: undefined,
            scheduled_messages_max_per_user: undefined,
            scheduled_messages_min_lead_time_seconds: undefined,
          },
        },
        hasChannelQueryList: false,
      },
    );

    expect(await screen.findByText('No scheduled messages')).toBeInTheDocument();
    expect(
      channel.scheduledMessagesPaginator.state.getLatestValue().items,
    ).toBeUndefined();
  });

  it('shows the empty state, not the loading state, when the user cannot schedule and the channel query left the list out', async () => {
    const { channel } = await renderView(
      [],
      {},
      {
        channelData: { own_capabilities: ['send-message'] },
        hasChannelQueryList: false,
      },
    );

    expect(await screen.findByText('No scheduled messages')).toBeInTheDocument();
    expect(
      channel.scheduledMessagesPaginator.state.getLatestValue().items,
    ).toBeUndefined();
  });

  it('filters the list by the search field', async () => {
    await renderView([
      generateScheduledMessage({
        cid,
        message: { custom: {}, text: 'Launch moved to Monday' },
      }),
      generateScheduledMessage({ cid, message: { custom: {}, text: 'Lunch at noon' } }),
    ]);

    const search = screen.getByRole('searchbox', { name: 'Search' });
    fireEvent.change(search, { target: { value: 'lunch' } });

    expect(screen.getByText('Lunch at noon')).toBeInTheDocument();
    expect(screen.queryByText('Launch moved to Monday')).not.toBeInTheDocument();

    // a button, so the keyboard reaches it
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    // kept in place so the field keeps its height, hidden from pointer and keyboard
    expect(screen.getByRole('button', { name: 'Clear search' })).toHaveClass(
      'str-chat__form-text-input__clear-button--hidden',
    );
    expect(screen.getByText('Launch moved to Monday')).toBeInTheDocument();
  });

  it('renders the list through the ScheduledMessageList slot', async () => {
    const CustomList = ({ scheduledMessages }: ScheduledMessageListProps) => (
      <div data-testid='custom-scheduled-message-list'>
        {scheduledMessages.scope.type}:{scheduledMessages.paginator.cid}
      </div>
    );

    await renderView([], { ScheduledMessageList: CustomList });

    expect(screen.getByTestId('custom-scheduled-message-list')).toHaveTextContent(
      `all:${cid}`,
    );
  });

  it('closes the channel detail modal from the header', async () => {
    const { close } = await renderView();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(close).toHaveBeenCalledTimes(1);
  });

  it('has no accessibility violations', async () => {
    const { container } = await renderView([generateScheduledMessage({ cid })]);

    expect(await axe(container)).toHaveNoViolations();
  });
});
