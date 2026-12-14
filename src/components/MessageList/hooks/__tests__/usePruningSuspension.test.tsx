import type React from 'react';
import { act } from 'react';
import { renderHook } from '@testing-library/react';
import type { Channel, StreamChat } from 'stream-chat';
import { usePruningSuspension } from '../usePruningSuspension';
import { Chat } from '../../../Chat';
import { Channel as ChannelComponent } from '../../../Channel';
import {
  convertDateToTimestamp,
  dispatchMessageNewEvent,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../../mock-builders';

const LOADED_MESSAGE_COUNT = 5;
const MAX_LOADED_ITEMS = 3;

const setupChannel = async () => {
  const user = generateUser();
  const messages = Array.from({ length: LOADED_MESSAGE_COUNT }, (_, index) =>
    generateMessage({
      created_at: convertDateToTimestamp(new Date(index + 1)),
      id: `loaded-${index}`,
      user,
    }),
  );
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({ channelsData: [{ messages }], customUser: user });
  channel.messagePaginator.updateConfig({
    maxLoadedItems: MAX_LOADED_ITEMS,
    pageSize: MAX_LOADED_ITEMS,
  });
  return { channel, client };
};

const renderPruningSuspension = (
  channel: Channel,
  client: StreamChat,
  isMessageListScrolledToBottom: boolean,
) => {
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <Chat client={client}>
      <ChannelComponent channel={channel}>{children}</ChannelComponent>
    </Chat>
  );
  return renderHook(
    (props: { isMessageListScrolledToBottom: boolean }) => usePruningSuspension(props),
    { initialProps: { isMessageListScrolledToBottom }, wrapper },
  );
};

const receiveMessage = (channel: Channel, client: StreamChat, id: string) =>
  act(() => {
    dispatchMessageNewEvent(
      client,
      generateMessage({
        created_at: convertDateToTimestamp(new Date(LOADED_MESSAGE_COUNT + 1)),
        id,
        user: generateUser(),
      }),
      channel,
    );
  });

const loadedMessageIds = (channel: Channel) =>
  (channel.messagePaginator.items ?? []).map(({ id }) => id);

describe('usePruningSuspension', () => {
  afterEach(vi.restoreAllMocks);

  it('keeps the oldest loaded messages while the list is scrolled up', async () => {
    const { channel, client } = await setupChannel();
    renderPruningSuspension(channel, client, false);

    receiveMessage(channel, client, 'incoming');

    expect(loadedMessageIds(channel)).toEqual([
      'loaded-0',
      'loaded-1',
      'loaded-2',
      'loaded-3',
      'loaded-4',
      'incoming',
    ]);
  });

  it('prunes the oldest loaded messages again once the list is back at the bottom', async () => {
    const { channel, client } = await setupChannel();
    const { rerender } = renderPruningSuspension(channel, client, false);

    rerender({ isMessageListScrolledToBottom: true });
    receiveMessage(channel, client, 'incoming');

    expect(loadedMessageIds(channel)).toEqual(['loaded-3', 'loaded-4', 'incoming']);
  });

  it('prunes while the list is at the bottom', async () => {
    const { channel, client } = await setupChannel();
    renderPruningSuspension(channel, client, true);

    receiveMessage(channel, client, 'incoming');

    expect(loadedMessageIds(channel)).toEqual(['loaded-3', 'loaded-4', 'incoming']);
  });

  it('resumes pruning when a scrolled-up list unmounts', async () => {
    const { channel, client } = await setupChannel();
    const setPruningSuspended = vi.spyOn(channel.messagePaginator, 'setPruningSuspended');
    const { unmount } = renderPruningSuspension(channel, client, false);

    unmount();

    expect(setPruningSuspended).toHaveBeenLastCalledWith(false);
  });

  it('keeps pruning suspended while another list of the same messages is scrolled up', async () => {
    const { channel, client } = await setupChannel();
    renderPruningSuspension(channel, client, false);
    const otherList = renderPruningSuspension(channel, client, false);

    otherList.rerender({ isMessageListScrolledToBottom: true });
    receiveMessage(channel, client, 'incoming');

    expect(loadedMessageIds(channel)).toHaveLength(LOADED_MESSAGE_COUNT + 1);
  });

  it('resumes pruning once every list of the same messages is back at the bottom', async () => {
    const { channel, client } = await setupChannel();
    const firstList = renderPruningSuspension(channel, client, false);
    const secondList = renderPruningSuspension(channel, client, false);

    firstList.rerender({ isMessageListScrolledToBottom: true });
    secondList.unmount();
    receiveMessage(channel, client, 'incoming');

    expect(loadedMessageIds(channel)).toEqual(['loaded-3', 'loaded-4', 'incoming']);
  });
});
