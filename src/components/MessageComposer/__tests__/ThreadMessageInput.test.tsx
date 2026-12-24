// Import the package barrel first so it evaluates in order (components, then context): a deep
// component import first causes a partial circular re-entry that leaves `useChannel` undefined
// under Vitest.
import '../../..';
import {
  generateChannel,
  generateMember,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';
import { fromPartial } from '@total-typescript/shoehorn';
import type { GenerateChannelOptions } from '../../../mock-builders/generator/channel';
import {
  act,
  fireEvent,
  render,
  type RenderResult,
  screen,
  waitFor,
} from '@testing-library/react';
import { Chat } from '../../Chat';
import { Channel } from '../../Channel';
import React from 'react';
import { MessageComposer } from '../MessageComposer';
import { Thread } from 'stream-chat';
import { ThreadProvider } from '../../Threads';

const sendMessageMock = vi.fn();

// Calls the spy on every send and falls back to the real send when it returns no message, so tests
// that only assert that a send was intercepted need no stubbed response.
const registerSendInterceptor = (client, channel) =>
  client.config.set({
    channel: {
      requestHandlers: {
        sendMessageRequest: async (params) => {
          const response = await sendMessageMock(channel, params.message, params.options);
          if (response?.message) return { message: response.message };
          const fallback = await channel.sendMessage({
            message: params.message,
            ...params.options,
          });
          return { message: fallback.message };
        },
      },
    },
  });
const fileUploadUrl = 'http://www.getstream.io';
const cid = 'messaging:general';
const userId = 'userId';
const username = 'username';
const mentionId = 'mention-id';
const mentionName = 'mention-name';
const user = generateUser({ id: userId, name: username });
const mentionUser = generateUser({
  id: mentionId,
  name: mentionName,
});
const mainListMessage = generateMessage({ cid, user });
const threadMessage = generateMessage({
  parent_id: mainListMessage.id,
  type: 'reply',
  user,
});

const mockedChannelData = generateChannel(
  fromPartial<GenerateChannelOptions>({
    channel: {
      id: 'general',
      own_capabilities: ['send-poll', 'upload-file'],
      type: 'messaging',
    },
    members: [generateMember({ user }), generateMember({ user: mentionUser })],
    messages: [mainListMessage],
    threads: [threadMessage],
  }),
);

const setup = async ({ channelData }: any = {}) => {
  const {
    channels: [customChannel],
    client: customClient,
  } = await initClientWithChannels({
    channelsData: [channelData ?? mockedChannelData],
    customUser: user,
  });
  const uploadImageSpy = vi
    .spyOn(customChannel, 'uploadImage')
    .mockResolvedValueOnce(fromPartial({ file: fileUploadUrl }));
  const uploadFileSpy = vi
    .spyOn(customChannel, 'uploadFile')
    .mockResolvedValueOnce(fromPartial({ file: fileUploadUrl }));
  const getDraftSpy = vi
    .spyOn(customChannel, 'getDraft')
    .mockResolvedValue(fromPartial({ draft: { message: { id: 'x', text: '' } } }));
  vi.spyOn(customChannel, 'deleteDraft').mockResolvedValue(fromPartial({}));
  customChannel.initialized = true;
  return { customChannel, customClient, getDraftSpy, uploadFileSpy, uploadImageSpy };
};

const renderComponent = async ({
  channelData = {},
  channelProps = {},
  customChannel,
  customClient,
  customUser,
  messageInputProps = {},
  thread,
}: any = {}) => {
  let channel = customChannel;
  let client = customClient;
  if (!(channel || client)) {
    const result = await initClientWithChannels({
      channelsData: [{ ...mockedChannelData, ...channelData }],
      customUser: customUser || user,
    });
    channel = result.channels[0];
    client = result.client;
    vi.spyOn(channel, 'deleteDraft').mockResolvedValue({});
  }
  registerSendInterceptor(client, channel);

  let renderResult: RenderResult;

  await act(() => {
    renderResult = render(
      <Chat client={client}>
        <Channel channel={channel} {...channelProps}>
          <ThreadProvider
            // A real Thread: `MessageComposer.threadId` is resolved with `instanceof Thread`, so a
            // partial object would compose against the channel (no thread draft, no "also send in
            // channel").
            thread={
              new Thread({ channel, client, parentMessage: thread ?? mainListMessage })
            }
          >
            <MessageComposer {...messageInputProps} />
          </ThreadProvider>
        </Channel>
      </Chat>,
    );
  });

  const submit = async () => {
    const submitButton =
      renderResult.findByText('Send') || renderResult.findByTitle('Send');
    fireEvent.click(await submitButton);
  };

  return { channel, client, submit, ...renderResult };
};

describe('MessageInput in Thread', () => {
  describe('draft', () => {
    it('is queried when drafts are enabled', async () => {
      const { customChannel, customClient, getDraftSpy } = await setup();
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: true } });
        });
      });
      await renderComponent({
        customChannel,
        customClient,
      });
      expect(getDraftSpy).toHaveBeenCalledTimes(1);
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: false } });
        });
      });
    });
    it('does not replace text typed while the draft loads', async () => {
      const { customChannel, customClient, getDraftSpy } = await setup();
      let resolveDraft: (response: Awaited<ReturnType<typeof getDraftSpy>>) => void;
      getDraftSpy.mockReturnValue(
        new Promise((resolve) => {
          resolveDraft = resolve;
        }),
      );
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: true } });
        });
      });
      await renderComponent({ customChannel, customClient });
      const textarea = await screen.findByRole('textbox');

      await act(() => {
        fireEvent.change(textarea, { target: { value: 'Typed while loading' } });
      });
      await act(() =>
        resolveDraft!(
          fromPartial({ draft: { message: { id: 'x', text: 'Saved draft' } } }),
        ),
      );

      expect(textarea).toHaveValue('Typed while loading');
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: false } });
        });
      });
    });
    it('prevents querying if composition is not empty', async () => {
      const { customChannel, customClient, getDraftSpy } = await setup();
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: true } });
          composer.textComposer.setText('abc');
        });
      });
      await renderComponent({
        customChannel,
        customClient,
      });
      expect(getDraftSpy).not.toHaveBeenCalled();
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: false } });
        });
      });
    });
    it('prevents querying if not rendered inside a thread', async () => {
      const { customChannel, customClient, getDraftSpy } = await setup();
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: true } });
          (composer as any).compositionContext = customChannel;
        });
      });
      await renderComponent({
        customChannel,
        customClient,
      });
      expect(getDraftSpy).not.toHaveBeenCalled();
      await act(() => {
        customClient.config.setSetupFunction('messageComposer', ({ composer }) => {
          composer.updateConfig({ drafts: { enabled: false } });
        });
      });
    });
    it('prevents querying if drafts are disabled (default)', async () => {
      const { customChannel, customClient, getDraftSpy } = await setup();
      await renderComponent({
        customChannel,
        customClient,
      });
      expect(getDraftSpy).not.toHaveBeenCalled();
    });
  });

  it('renders in the thread context for direct messaging channel', async () => {
    const { customChannel, customClient } = await setup();
    await renderComponent({
      customChannel,
      customClient,
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Also send as a direct message')).toBeInTheDocument();
    });
  });
  it('renders in the thread context for non-direct messaging channel', async () => {
    const mainListMessage = generateMessage({ cid, user });
    const threadMessage = generateMessage({
      parent_id: mainListMessage.id,
      type: 'reply',
      user,
    });

    const channelData = generateChannel(
      fromPartial<GenerateChannelOptions>({
        channel: {
          id: 'general',
          own_capabilities: ['send-poll', 'upload-file'],
          type: 'messaging',
        },
        members: [
          generateMember({ user }),
          generateMember({ user: mentionUser }),
          generateMember({ user: generateUser() }),
        ],
        // A new parent message ID is required, otherwise the previous test's composer is reused.
        messages: [{ ...mainListMessage, id: 'x' }],
        threads: [{ ...threadMessage, parent_id: 'x' }],
      }),
    );
    const { customChannel, customClient } = await setup({ channelData });
    await renderComponent({
      customChannel,
      customClient,
      thread: channelData.messages[0],
    });
    expect(screen.getByLabelText('Also send in channel')).toBeInTheDocument();
  });
});
