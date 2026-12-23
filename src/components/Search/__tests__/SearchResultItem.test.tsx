import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { Channel, ChannelWatchStatus } from 'stream-chat';
import type { StreamChat } from 'stream-chat';
import type { MockInstance } from 'vitest';

import {
  ChannelSearchResultItem,
  MessageSearchResultItem,
  UserSearchResultItem,
} from '../SearchResults';
import { SearchContextProvider } from '../SearchContext';
import type { SearchContextValue } from '../SearchContext';
import {
  ChatProvider,
  DialogManagerProvider,
  TranslationProvider,
  WithComponents,
} from '../../../context';
import {
  generateChannel,
  generateMessage,
  generateUser,
  initChannelFromData,
  initClientWithChannels,
  mockTranslationContextValue,
} from '../../../mock-builders';
import { convertDateToTimestamp } from '../../../mock-builders/generator/time';
import { mockT } from '../../../mock-builders/translator';

const CHANNEL_PREVIEW_BUTTON_TEST_ID = 'channel-list-item-button';

const mockOpenChannel = vi.fn();
// the real channel manager of the rendered client, with its ingestion observed
let mockIngestChannel: MockInstance<StreamChat['channelManager']['ingestChannel']>;
const directMessagingChannelType = 'X';

// Selection opens the channel in the workspace; the item's "active" highlight comes from
// isChannelActive (stubbed inactive here).
// The leaf module, not the `context` barrel: the barrel is in an import cycle with the components
// barrel, so a module first loaded inside that cycle would keep the unmocked hook.
vi.mock('../../../context/WorkspaceNavigationContext', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  useWorkspaceNavigation: () => ({
    isChannelActive: () => false,
    openChannel: mockOpenChannel,
  }),
}));

const mockTranslation = mockT;

const renderComponent = async ({
  activeChannel,
  beforeRender,
  channelSearchData,
  chatContext,
  customClient,
  itemProps,
  messageResponseData,
  SearchResultItemComponent,
  userData,
}: any) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels();
  let item: any;
  if (channelSearchData) {
    item = await initChannelFromData(
      fromPartial<Parameters<typeof initChannelFromData>[0]>({
        channelData: channelSearchData,
        client,
      }),
    );
  } else if (messageResponseData) {
    item = messageResponseData;
    await initChannelFromData(
      fromPartial<Parameters<typeof initChannelFromData>[0]>({
        channelData: messageResponseData,
        client,
      }),
    );
  } else if (userData) {
    item = userData;
  }
  beforeRender?.(client);
  const renderedClient = customClient ?? client;
  mockIngestChannel = vi.spyOn(renderedClient.channelManager, 'ingestChannel');

  render(
    <TranslationProvider value={mockTranslationContextValue({ t: mockTranslation })}>
      <ChatProvider
        value={{
          channel: activeChannel ?? channel,
          channelManager: renderedClient.channelManager,
          client: renderedClient,
          ...chatContext,
        }}
      >
        <DialogManagerProvider>
          <SearchContextProvider
            value={fromPartial<SearchContextValue>({ directMessagingChannelType })}
          >
            <SearchResultItemComponent item={item} {...itemProps} />
          </SearchContextProvider>
        </DialogManagerProvider>
      </ChatProvider>
    </TranslationProvider>,
  );

  return { client };
};

describe('SearchResultItem Components', () => {
  describe('ChannelSearchResultItem', () => {
    const SearchResultItemComponent = ChannelSearchResultItem;

    afterEach(vi.clearAllMocks);

    it('renders channel preview', async () => {
      await renderComponent({
        channelSearchData: generateChannel(),
        SearchResultItemComponent,
      });

      expect(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID)).toBeInTheDocument();
    });

    it('handles channel selection', async () => {
      const channelSearchData = generateChannel();
      await renderComponent({ channelSearchData, SearchResultItemComponent });

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      expect(mockOpenChannel).toHaveBeenCalledTimes(1);
      expect(mockOpenChannel.mock.calls[0][0].id).toBe(channelSearchData.channel.id);
      // The click event is forwarded so overrides can honor ⌘/ctrl-click.
      expect(mockOpenChannel.mock.calls[0][1]).toEqual(
        expect.objectContaining({ event: expect.anything() }),
      );
      expect(mockIngestChannel).toHaveBeenCalledTimes(1);
    });

    it('watches the opened channel when the search did not', async () => {
      const channelSearchData = generateChannel();
      const { client } = await renderComponent({
        channelSearchData,
        SearchResultItemComponent,
      });
      const channel = client.channelManager.get(channelSearchData.channel.cid);
      if (!channel) throw new Error('the result channel is not stored');
      channel.watchStatus = ChannelWatchStatus.NotWatching;
      const watch = vi.spyOn(channel, 'watch').mockResolvedValue(undefined as never);

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      expect(watch).toHaveBeenCalledTimes(1);
    });

    it('reports that the opened channel failed to load when its watch fails', async () => {
      const channelSearchData = generateChannel();
      const { client } = await renderComponent({
        channelSearchData,
        SearchResultItemComponent,
      });
      const channel = client.channelManager.get(channelSearchData.channel.cid);
      if (!channel) throw new Error('the result channel is not stored');
      channel.watchStatus = ChannelWatchStatus.NotWatching;
      const error = new Error('watch failed');
      vi.spyOn(channel, 'watch').mockRejectedValue(error);
      const addError = vi.spyOn(client.notifications, 'addError');

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      await vi.waitFor(() =>
        expect(addError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to load the channel',
            options: expect.objectContaining({
              originalError: error,
              type: 'api:channel:watch:failed',
            }),
            origin: expect.objectContaining({ emitter: 'ChannelSearchResultItem' }),
          }),
        ),
      );
      expect(client.notifications.notifications.map(({ message }) => message)).toEqual([
        'Failed to load the channel',
      ]);
    });

    it('shows no "Opening…" while a slow watch runs', async () => {
      const channelSearchData = generateChannel();
      const { client } = await renderComponent({
        channelSearchData,
        SearchResultItemComponent,
      });
      const channel = client.channelManager.get(channelSearchData.channel.cid);
      if (!channel) throw new Error('the result channel is not stored');
      channel.watchStatus = ChannelWatchStatus.NotWatching;
      const watch = vi.spyOn(channel, 'watch').mockReturnValue(new Promise(() => null));
      vi.useFakeTimers();
      try {
        fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000);
        });
      } finally {
        vi.useRealTimers();
      }

      expect(watch).toHaveBeenCalledTimes(1);
      expect(client.notifications.notifications).toEqual([]);
    });

    it('sends no watch query for an opened channel already watched and loaded', async () => {
      const channelSearchData = generateChannel();
      const { client } = await renderComponent({
        channelSearchData,
        SearchResultItemComponent,
      });
      const channel = client.channelManager.get(channelSearchData.channel.cid);
      if (!channel) throw new Error('the result channel is not stored');
      // watched, with its state and messages loaded: `watch()` has nothing to send
      channel.watchStatus = ChannelWatchStatus.Watching;
      channel.initialized = true;
      channel.messagePaginator.placeExternalQueryPage([], 25);
      const getOrCreate = vi.spyOn(channel, 'getOrCreate');

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      await act(() => Promise.resolve());
      expect(getOrCreate).not.toHaveBeenCalled();
    });

    it('runs a custom onSelect instead of the default open', async () => {
      const channelSearchData = generateChannel();
      const onSelect = vi.fn();
      await renderComponent({
        channelSearchData,
        itemProps: { onSelect },
        SearchResultItemComponent,
      });

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(mockOpenChannel).not.toHaveBeenCalled();
    });
  });

  describe('MessageSearchResultItem', () => {
    const SearchResultItemComponent = MessageSearchResultItem;

    afterEach(vi.clearAllMocks);

    it('renders message preview', async () => {
      await renderComponent({
        messageResponseData: generateChannel(),
        SearchResultItemComponent,
      });

      expect(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID)).toBeInTheDocument();
    });

    it('handles message selection', async () => {
      const message = generateMessage();
      // A message search hit is the message itself, carrying the channel it was found in.
      const messageResponseData = {
        id: message.id,
        ...generateChannel({ messages: [message] }),
      };
      const { client } = await renderComponent({
        messageResponseData,
        SearchResultItemComponent,
      });
      const { id, type } = messageResponseData.channel;
      const jumpToMessage = vi
        .spyOn(client.channel(type, id).messagePaginator, 'jumpToMessage')
        .mockResolvedValue(true);

      await act(() => {
        fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));
      });

      // Selecting a result jumps its channel's paginator and watches the channel if it is not yet.
      expect(jumpToMessage).toHaveBeenCalledWith(message.id, { watchChannel: true });
      expect(mockOpenChannel.mock.calls[0][0].id).toBe(messageResponseData.channel.id);
      expect(mockIngestChannel).toHaveBeenCalledTimes(1);
    });

    it('loads a channel that was never loaded with the jump to the message alone', async () => {
      const message = generateMessage();
      const messageResponseData = {
        id: message.id,
        ...generateChannel({ messages: [message] }),
      };
      const { client } = await renderComponent({
        messageResponseData,
        SearchResultItemComponent,
      });
      const { id, type } = messageResponseData.channel;
      const channel = client.channel(type, id);
      channel.state.partialNext({ initialized: false });
      const calls: string[] = [];
      vi.spyOn(channel, 'watch').mockImplementation(() => {
        calls.push('watch');
        return Promise.resolve(channel);
      });
      const jumpToMessage = vi
        .spyOn(channel.messagePaginator, 'jumpToMessage')
        .mockImplementation(() => {
          calls.push('jumpToMessage');
          return Promise.resolve(true);
        });

      await act(async () => {
        fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));
        await Promise.resolve();
      });

      expect(calls).toEqual(['jumpToMessage']);
      expect(jumpToMessage).toHaveBeenCalledWith(message.id, { watchChannel: true });
    });

    it('renders its stored channel without a connected user', async () => {
      const message = generateMessage();
      const messageResponseData = {
        id: message.id,
        ...generateChannel({ messages: [message] }),
      };
      await renderComponent({
        // creating a channel needs a connected user; looking a stored one up doesn't
        beforeRender: (client: StreamChat) =>
          vi.spyOn(client, 'userId', 'get').mockReturnValue(undefined),
        messageResponseData,
        SearchResultItemComponent,
      });

      expect(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID)).toBeInTheDocument();
    });

    it('renders nothing for a message whose channel is not stored', async () => {
      const { client } = await renderComponent({
        messageResponseData: { id: 'orphan', text: 'orphan' },
        SearchResultItemComponent,
      });
      const ensure = vi.spyOn(client.channelManager, 'ensure');

      expect(
        screen.queryByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID),
      ).not.toBeInTheDocument();
      expect(ensure).not.toHaveBeenCalled();
      expect(client.channelManager.get('unknown:unknown')).toBeUndefined();
    });

    it('stops showing a result whose channel ends', async () => {
      const message = generateMessage();
      const messageResponseData = {
        id: message.id,
        ...generateChannel({ messages: [message] }),
      };
      const { client } = await renderComponent({
        messageResponseData,
        SearchResultItemComponent,
      });
      const { cid } = messageResponseData.channel;
      expect(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID)).toBeInTheDocument();

      act(() => {
        client.dispatchEvent({ cid, type: 'channel.deleted' } as never);
      });

      expect(client.channelManager.get(cid)).toBeUndefined();
      expect(
        screen.queryByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID),
      ).not.toBeInTheDocument();
    });

    it('does nothing when its channel is gone by the time it is clicked', async () => {
      const message = generateMessage();
      const messageResponseData = {
        id: message.id,
        ...generateChannel({ messages: [message] }),
      };
      const { client } = await renderComponent({
        messageResponseData,
        SearchResultItemComponent,
      });
      const channel = client.channelManager.get(messageResponseData.channel.cid);
      if (!channel) throw new Error('the result channel is not stored');
      const jumpToMessage = vi.spyOn(channel.messagePaginator, 'jumpToMessage');
      // removed from the store without a render of this row in between
      vi.spyOn(client.channelManager, 'get').mockReturnValue(undefined);

      fireEvent.click(screen.getByTestId(CHANNEL_PREVIEW_BUTTON_TEST_ID));

      expect(mockOpenChannel).not.toHaveBeenCalled();
      expect(mockIngestChannel).not.toHaveBeenCalled();
      expect(jumpToMessage).not.toHaveBeenCalled();
    });

    it('displays message text in preview', async () => {
      const message = generateMessage();
      const messageResponseData = {
        text: message.text,
        ...generateChannel({ messages: [message] }),
      };
      await renderComponent({
        messageResponseData,
        SearchResultItemComponent,
      });

      expect(screen.getByText(message.text)).toBeInTheDocument();
    });
  });

  describe('UserSearchResultItem', () => {
    const SearchResultItemComponent = UserSearchResultItem;
    const user = generateUser();

    afterEach(vi.clearAllMocks);

    it('renders user avatar and name', async () => {
      await renderComponent({ SearchResultItemComponent, userData: user });

      expect(screen.getByTestId('avatar')).toBeInTheDocument();
      // `generateUser` always sets a name, but `UserResponse.name` is optional
      expect(screen.getByText(String(user.name))).toBeInTheDocument();
    });

    it("does not use the user's id as the avatar's DOM id", async () => {
      await renderComponent({ SearchResultItemComponent, userData: user });

      expect(screen.getByTestId('avatar')).not.toHaveAttribute('id');
    });

    it('passes the extra fields of a custom extractDisplayInfo to the avatar', async () => {
      const UserSearchResultItemWithDisplayInfo = (
        props: React.ComponentProps<typeof UserSearchResultItem>,
      ) => (
        <WithComponents
          overrides={{
            extractDisplayInfo: ({ user }) => ({
              id: user?.id,
              initials: 'QZ',
              userName: user?.name,
            }),
          }}
        >
          <UserSearchResultItem {...props} />
        </WithComponents>
      );

      await renderComponent({
        SearchResultItemComponent: UserSearchResultItemWithDisplayInfo,
        userData: user,
      });

      expect(screen.getByTestId('avatar-fallback')).toHaveTextContent('QZ');
    });

    it('renders the Timestamp from ComponentContext with the last active date', async () => {
      const lastActive = new Date('2026-01-02T03:04:05.000Z');
      const CustomTimestamp = vi.fn(() => <span data-testid='custom-timestamp' />);
      const UserSearchResultItemWithTimestamp = (
        props: React.ComponentProps<typeof UserSearchResultItem>,
      ) => (
        <WithComponents overrides={{ Timestamp: CustomTimestamp }}>
          <UserSearchResultItem {...props} />
        </WithComponents>
      );

      await renderComponent({
        SearchResultItemComponent: UserSearchResultItemWithTimestamp,
        userData: { ...user, last_active: convertDateToTimestamp(lastActive) },
      });

      expect(screen.getByTestId('custom-timestamp')).toBeInTheDocument();
      expect(CustomTimestamp).toHaveBeenCalledWith(
        expect.objectContaining({
          customClass: 'str-chat__search-result__last-active-timestamp',
          timestamp: lastActive,
        }),
        undefined,
      );
    });

    it('handles user selection', async () => {
      await renderComponent({ SearchResultItemComponent, userData: user });

      await act(() => {
        fireEvent.click(screen.getByRole('option'));
      });
      expect(mockOpenChannel).toHaveBeenCalledTimes(1);
      expect(mockIngestChannel).toHaveBeenCalledTimes(1);
    });

    it('reports that the direct-message channel failed to load when its watch fails', async () => {
      const { client } = await renderComponent({
        SearchResultItemComponent,
        userData: user,
      });
      const error = new Error('watch failed');
      const watch = vi.spyOn(Channel.prototype, 'watch').mockRejectedValue(error);
      const addError = vi.spyOn(client.notifications, 'addError');

      await act(() => {
        fireEvent.click(screen.getByRole('option'));
      });

      await vi.waitFor(() =>
        expect(addError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: 'Failed to load the channel',
            options: expect.objectContaining({
              originalError: error,
              type: 'api:channel:watch:failed',
            }),
            origin: expect.objectContaining({ emitter: 'UserSearchResultItem' }),
          }),
        ),
      );
      expect(client.notifications.notifications.map(({ message }) => message)).toEqual([
        'Failed to load the channel',
      ]);
      watch.mockRestore();
    });

    it('shows no "Opening…" while a slow watch runs', async () => {
      const { client } = await renderComponent({
        SearchResultItemComponent,
        userData: user,
      });
      const watch = vi
        .spyOn(Channel.prototype, 'watch')
        .mockReturnValue(new Promise(() => null));
      vi.useFakeTimers();
      try {
        fireEvent.click(screen.getByRole('option'));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000);
        });
      } finally {
        vi.useRealTimers();
      }

      expect(watch).toHaveBeenCalledTimes(1);
      expect(client.notifications.notifications).toEqual([]);
      watch.mockRestore();
    });

    it('adds the direct-message channel to the lists only once its watch resolves', async () => {
      await renderComponent({ SearchResultItemComponent, userData: user });
      let resolveWatch: () => void = () => undefined;
      const watch = vi.spyOn(Channel.prototype, 'watch').mockImplementation(function (
        this: Channel,
      ) {
        return new Promise<Channel>((resolve) => (resolveWatch = () => resolve(this)));
      });

      await act(() => {
        fireEvent.click(screen.getByRole('option'));
      });
      expect(mockOpenChannel).toHaveBeenCalledTimes(1);
      expect(mockIngestChannel).not.toHaveBeenCalled();

      await act(async () => {
        resolveWatch();
        await Promise.resolve();
      });

      expect(mockIngestChannel).toHaveBeenCalledWith(watch.mock.contexts[0]);
      watch.mockRestore();
    });

    it('adds the stored instance when the direct message was superseded during its watch', async () => {
      const { client } = await renderComponent({
        SearchResultItemComponent,
        userData: user,
      });
      const stored = client.channel('messaging', 'stored-dm');
      const watch = vi.spyOn(Channel.prototype, 'watch').mockResolvedValue(stored);

      await act(() => {
        fireEvent.click(screen.getByRole('option'));
      });

      await vi.waitFor(() => expect(mockIngestChannel).toHaveBeenCalledWith(stored));
      watch.mockRestore();
    });

    it('runs a custom onSelect instead of the default DM open', async () => {
      const onSelect = vi.fn();
      await renderComponent({
        itemProps: { onSelect },
        SearchResultItemComponent,
        userData: user,
      });

      await act(() => {
        fireEvent.click(screen.getByRole('option'));
      });
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(mockOpenChannel).not.toHaveBeenCalled();
    });

    it('uses user id when name is not available', async () => {
      const userWithoutName = {
        id: 'user-123',
        image: 'user-image.jpg',
      };

      await renderComponent({ SearchResultItemComponent, userData: userWithoutName });

      expect(screen.getByText(userWithoutName.id)).toBeInTheDocument();
    });

    it('has correct accessibility attributes', async () => {
      await renderComponent({ SearchResultItemComponent, userData: user });

      const button = screen.getByRole('option');
      expect(button).toHaveAttribute('aria-label', `Select User Channel: ${user.name}`);
    });
  });
});
