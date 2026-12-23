// Import the package barrel first so it evaluates in its natural order (components, then
// context). MessageComposer's send/update hooks import `useChannel` from this root barrel, and
// a deep component import first would re-enter it and leave `useChannel` undefined under Vitest.
import '../../..';
import React from 'react';
import {
  act,
  fireEvent,
  render,
  type RenderResult,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { Thread } from 'stream-chat';
import type { Command, Channel as StreamChannel, StreamChat } from 'stream-chat';
import { MessageComposer } from '../MessageComposer';
import { Chat } from '../../Chat';
import { Channel } from '../../Channel';
import { Search } from '../../Search';
import {
  ChannelInstanceProvider,
  MessageProvider,
  WithComponents,
} from '../../../context';
import {
  generateMessage,
  initClientWithChannels,
  mockMessageContext,
  STUB_MODAL_TEST_ID,
  StubModal,
} from '../../../mock-builders';
import {
  AttachmentSelector,
  type AttachmentSelectorAction,
  type AttachmentSelectorStandaloneButtonProps,
  defaultAttachmentSelectorActionSet,
  DefaultAttachmentSelectorComponents,
  FileUploadButton,
} from '../AttachmentSelector/AttachmentSelector';
import { ThreadProvider } from '../../Threads';

const ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID = 'attachment-selector-actions-menu';
const POLL_CREATION_DIALOG_TEST_ID = 'poll-creation-dialog';

const UPLOAD_FILE_BUTTON_CLASS =
  'str-chat__attachment-selector-actions-menu__upload-file-button';
const CREATE_POLL_BUTTON_CLASS =
  'str-chat__attachment-selector-actions-menu__create-poll-button';
const COMMANDS_BUTTON_CLASS =
  'str-chat__attachment-selector-actions-menu__commands-button';
const SHARE_LOCATION_BUTTON_CLASS =
  'str-chat__attachment-selector-actions-menu__add-location-button';
const SIMPLE_ATTACHMENT_SELECTOR_TEST_ID = 'invoke-attachment-selector-button';
const UPLOAD_INPUT_TEST_ID = 'file-input';

// Capabilities and config live on the channel (`own_capabilities` and
// `client.channelServerConfigsStore`). These defaults grant every attachment option so the full
// AttachmentSelector menu renders.
const DEFAULT_OWN_CAPABILITIES = ['upload-file', 'send-poll'];
const DEFAULT_CONFIG = { polls: true, shared_locations: true, uploads: true };

// The menu trigger and the plain button share a test id; only the menu trigger has a popup.
const expectPlainFileButton = () => {
  expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).not.toHaveAttribute(
    'aria-haspopup',
  );
  expect(screen.getByTestId(UPLOAD_INPUT_TEST_ID)).toBeInTheDocument();
};

const invokeMenu = async () => {
  await act(async () => {
    await fireEvent.click(screen.getByTestId('invoke-attachment-selector-button'));
  });
};

const renderComponent = async ({
  componentContext,
  config = DEFAULT_CONFIG,
  customChannel,
  customClient,
  message,
  messageInputProps,
  ownCapabilities = DEFAULT_OWN_CAPABILITIES,
  thread,
}: any = {}) => {
  let channel, client;
  if (customChannel && customClient) {
    channel = customChannel;
    client = customClient;
  } else {
    const res = await initClientWithChannels({
      channelsData: [{ channel: { config, own_capabilities: ownCapabilities } }],
    });
    channel = res.channels[0];
    client = res.client;
  }
  vi.spyOn(channel, 'getDraft').mockImplementation(() => {});

  // A real Thread, not a stand-in: `MessageComposer.threadId` is resolved with
  // `compositionContext instanceof Thread`, so a partial object composes against the channel.
  const Composer = () =>
    thread ? (
      <ThreadProvider thread={new Thread({ channel, client, parentMessage: thread })}>
        <MessageComposer {...messageInputProps} />
      </ThreadProvider>
    ) : (
      <MessageComposer {...messageInputProps} />
    );

  let result: RenderResult = undefined as unknown as RenderResult;
  await act(() => {
    result = render(
      <Chat client={client}>
        <WithComponents overrides={{ ...componentContext }}>
          <Channel channel={channel}>
            {message ? (
              <MessageProvider value={mockMessageContext({ message })}>
                <Composer />
              </MessageProvider>
            ) : (
              <Composer />
            )}
          </Channel>
        </WithComponents>
      </Chat>,
    );
  });
  return { ...result, channel, client };
};

describe('AttachmentSelector', () => {
  it('applies rotate classes to icon content and not to the invoke button', async () => {
    await renderComponent();

    const invokeButton = screen.getByTestId('invoke-attachment-selector-button');

    expect(invokeButton).not.toHaveClass('str-chat__prepare-rotate45');
    expect(invokeButton).not.toHaveClass('str-chat__rotate45');

    const icon = invokeButton.querySelector(
      '.str-chat__attachment-selector__menu-button__icon',
    );
    expect(icon).toHaveClass('str-chat__prepare-rotate45');
    expect(icon).not.toHaveClass('str-chat__rotate45');

    await invokeMenu();

    expect(invokeButton).not.toHaveClass('str-chat__prepare-rotate45');
    expect(invokeButton).not.toHaveClass('str-chat__rotate45');
    expect(icon).toHaveClass('str-chat__prepare-rotate45');
    expect(icon).toHaveClass('str-chat__rotate45');
  });

  it('allows configuring trigger button props', async () => {
    const CustomAttachmentSelector = () => (
      <AttachmentSelector buttonProps={{ tabIndex: -1 }} />
    );

    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });

  it('renders with all the buttons if all the permissions are granted', async () => {
    await renderComponent();
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).toHaveAttribute('aria-label', 'Attachment Actions');
    expect(menu).toHaveTextContent('File');
    expect(menu).toHaveTextContent('Poll');
    expect(menu).toHaveTextContent('Location');
  });

  it('keeps Commands visible and disables it when all commands are unavailable', async () => {
    const disabledCommand = fromPartial<Command>({
      args: '[@username] [text]',
      description: 'Ban a user',
      name: 'ban',
      set: 'moderation_set',
    });
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [disabledCommand],
              polls: false,
              shared_locations: false,
              uploads: false,
            },
            id: 'id',
            own_capabilities: [],
            type: 'type',
          },
        },
      ],
    });

    customChannel.messageComposer.initState({
      composition: generateMessage({ text: 'editing' }),
    });

    await renderComponent({
      customChannel,
      customClient,
    });

    await invokeMenu();

    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const commandsButton = menu.querySelector(`.${COMMANDS_BUTTON_CLASS}`);

    expect(commandsButton).toBeDisabled();
  });

  it('renders with poll only if only polls are enabled', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              polls: true,
              shared_locations: false,
              uploads: false,
            },
            id: 'id',
            own_capabilities: ['send-poll'],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
    });

    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).not.toHaveTextContent('File');
    expect(menu).toHaveTextContent('Poll');
    expect(menu).not.toHaveTextContent('Location');
  });

  it('does not render with poll only if polls are not enabled and send-poll permission is granted', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: false,
            },
            id: 'id',
            own_capabilities: ['send-poll'],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
    });

    expect(
      screen.queryByTestId('invoke-attachment-selector-button'),
    ).not.toBeInTheDocument();
  });

  it('renders with location only if only shared_locations are enabled', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              polls: false,
              shared_locations: true,
              uploads: false,
            },
            id: 'id',
            own_capabilities: [],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
    });

    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).not.toHaveTextContent('File');
    expect(menu).not.toHaveTextContent('Poll');
    expect(menu).toHaveTextContent('Location');
  });

  it('hides location when the client disables it, even though the server allows it', async () => {
    // The composer resolves `location.enabled` by ANDing the integrator's configuration with the
    // channel type's `shared_locations`, so either side can switch the feature off. The menu reads
    // the composer's resolved config, so it never offers an action the composer would refuse.
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: { polls: false, shared_locations: true, uploads: false },
            id: 'id',
            own_capabilities: [],
            type: 'type',
          },
        },
      ],
    });

    customClient.config.set({ messageComposer: { location: { enabled: false } } });

    await renderComponent({ customChannel, customClient });

    // The two halves of the answer diverge: the client disables it, the server allows it.
    expect(customChannel.messageComposer.config.location.enabled).toBe(false);
    expect(customChannel.serverConfig?.shared_locations).toBe(true);

    await invokeMenu();
    expect(
      screen.queryByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).not.toHaveTextContent('Location');
  });

  it.each([
    {
      change: (client) => {
        client.config.set({ messageComposer: { attachments: { enabled: false } } });
      },
      name: 'the composer configuration changes',
    },
  ])('drops the File action while the menu is open when $name', async ({ change }) => {
    // The File rule reads the composer configuration and the capability store; the selector
    // subscribes to both, so a change to either reaches the screen.
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: DEFAULT_CONFIG,
            id: 'id',
            own_capabilities: DEFAULT_OWN_CAPABILITIES,
            type: 'type',
          },
        },
      ],
    });

    await renderComponent({ customChannel, customClient });
    await invokeMenu();
    expect(
      screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).toHaveTextContent('File');

    // No re-open and no unrelated state change: the open menu updates by itself.
    act(() => {
      change(customClient);
    });

    expect(
      screen.queryByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).not.toHaveTextContent('File');
  });

  it('offers File without the upload-file capability when files go to storage outside Stream', async () => {
    // `attachments.customCdn` declares that bytes never reach Stream, so Stream's `upload-file`
    // capability has nothing to permit or refuse. The menu asks the composer, not the capability.
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: DEFAULT_CONFIG,
            id: 'id',
            own_capabilities: [],
            type: 'type',
          },
        },
      ],
    });

    customClient.config.set({
      messageComposer: { attachments: { customCdn: true } },
    });

    await renderComponent({ customChannel, customClient });

    expect(customChannel.messageComposer.attachmentManager.hasUploadPermission).toBe(
      false,
    );
    expect(customChannel.messageComposer.attachmentManager.isUploadEnabled).toBe(true);

    await invokeMenu();
    expect(
      screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).toHaveTextContent('File');
  });

  it.each([
    { action: 'File', path: 'attachments' },
    { action: 'Poll', path: 'polls' },
  ])(
    'hides $action when the client disables $path, even though the server allows it',
    async ({ action, path }) => {
      // Same as location: the composer ANDs `attachments.enabled` with the channel type's
      // `uploads`, and `polls.enabled` with `polls`. The menu reads the composer's answer.
      const {
        channels: [customChannel],
        client: customClient,
      } = await initClientWithChannels({
        channelsData: [
          {
            channel: {
              cid: 'type:id',
              config: DEFAULT_CONFIG,
              id: 'id',
              own_capabilities: DEFAULT_OWN_CAPABILITIES,
              type: 'type',
            },
          },
        ],
      });

      customClient.config.set({ messageComposer: { [path]: { enabled: false } } });

      await renderComponent({ customChannel, customClient });

      await invokeMenu();
      expect(
        screen.queryByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
      ).not.toHaveTextContent(action);
    },
  );

  it('falls back to SimpleAttachmentSelector if only file uploads are enabled', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: true,
            },
            id: 'id',
            own_capabilities: ['upload-file'],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
    });
    // With only file uploads enabled, only the simple button renders, not the full context menu.
    expect(
      screen.queryByTestId('attachment-selector-actions-menu'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it('renders the single file button without the upload-file capability when files go to storage outside Stream', async () => {
    // With File as the only action, the selector renders a plain button instead of a menu. The
    // button follows the same rule as the menu's File action, so `customCdn` makes it appear.
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: true,
            },
            id: 'id',
            own_capabilities: [],
            type: 'type',
          },
        },
      ],
    });
    customClient.config.set({ messageComposer: { attachments: { customCdn: true } } });

    await renderComponent({ customChannel, customClient });

    expectPlainFileButton();
  });

  it('always offers an action of a type of its own, even one that reuses the File button', async () => {
    // Only the built-in types are filtered. A custom type is how an app offers an action the
    // built-in rules would hide; the upload itself is still subject to `isUploadEnabled`.
    const CustomAttachmentSelector = () => (
      <AttachmentSelector
        attachmentSelectorActionSet={[
          {
            ActionButton: DefaultAttachmentSelectorComponents.File,
            type: 'customUpload',
          },
          ...defaultAttachmentSelectorActionSet,
        ]}
      />
    );

    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
      config: { ...DEFAULT_CONFIG, uploads: false },
    });

    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu.querySelectorAll(`.${UPLOAD_FILE_BUTTON_CLASS}`)).toHaveLength(1);
    expect(menu).toHaveTextContent('Poll');
  });

  describe('StandaloneButton of a lone action', () => {
    // Only File is offered by the built-in rules, so the action set decides what renders alone.
    const ONLY_UPLOADS_CONFIG = {
      commands: [],
      polls: false,
      shared_locations: false,
      uploads: true,
    };
    const renderWithActionSet = (actionSet: AttachmentSelectorAction[]) =>
      renderComponent({
        componentContext: {
          AttachmentSelector: () => (
            <AttachmentSelector
              attachmentSelectorActionSet={actionSet}
              buttonProps={{ className: 'custom-trigger' }}
            />
          ),
        },
        config: ONLY_UPLOADS_CONFIG,
      });

    it('renders the StandaloneButton of a lone action of a type of its own instead of the menu', async () => {
      await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton: FileUploadButton,
          type: 'customUpload',
        },
      ]);

      expectPlainFileButton();
      expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toHaveClass(
        'custom-trigger',
      );
    });

    it("renders a custom StandaloneButton in the selector's root element with the buttonProps", async () => {
      const StandaloneButton = ({
        buttonProps,
      }: AttachmentSelectorStandaloneButtonProps) => (
        <button className={buttonProps?.className} data-testid='custom-standalone' />
      );
      await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton,
          type: 'customUpload',
        },
      ]);

      const button = screen.getByTestId('custom-standalone');
      expect(button).toHaveClass('custom-trigger');
      expect(button.parentElement).toHaveClass('str-chat__attachment-selector');
      expect(
        screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
      ).not.toBeInTheDocument();
    });

    it('hides a custom StandaloneButton from the a11y tree while a command is active', async () => {
      const { channel } = await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton: () => <button data-testid='custom-standalone' />,
          type: 'customUpload',
        },
      ]);

      await act(() => {
        channel.messageComposer.textComposer.setCommand(
          fromPartial<Command>({ args: '[text]', name: 'giphy' }),
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId('custom-standalone').parentElement).toHaveAttribute(
          'inert',
        );
      });
    });

    it('disables a custom StandaloneButton during the send cooldown', async () => {
      const StandaloneButton = ({
        buttonProps,
      }: AttachmentSelectorStandaloneButtonProps) => (
        <button data-testid='custom-standalone' disabled={buttonProps?.disabled} />
      );
      const { channel } = await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton,
          type: 'customUpload',
        },
      ]);
      expect(screen.getByTestId('custom-standalone')).toBeEnabled();

      await act(() => {
        channel.cooldownTimer.state.next(fromPartial({ cooldownRemaining: 5 }));
      });

      expect(screen.getByTestId('custom-standalone')).toBeDisabled();
    });

    it('keeps the StandaloneButton an uploadFile action brings', async () => {
      await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton: () => <button data-testid='custom-standalone' />,
          type: 'uploadFile',
        },
      ]);

      expect(screen.getByTestId('custom-standalone')).toBeInTheDocument();
      expect(
        screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
      ).not.toBeInTheDocument();
    });

    it('gives an uploadFile action FileUploadButton when it has no StandaloneButton', async () => {
      const ActionButton = () => <button>Custom file</button>;
      await renderWithActionSet([{ ActionButton, type: 'uploadFile' }]);

      expectPlainFileButton();
    });

    it('shows a lone action without a StandaloneButton as the only item of the menu', async () => {
      await renderWithActionSet([
        { ActionButton: DefaultAttachmentSelectorComponents.File, type: 'customUpload' },
      ]);

      expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toHaveAttribute(
        'aria-haspopup',
      );
      await invokeMenu();
      const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
      expect(menu.querySelectorAll(`.${UPLOAD_FILE_BUTTON_CLASS}`)).toHaveLength(1);
    });

    it('ignores the StandaloneButton while other actions are offered', async () => {
      await renderWithActionSet([
        {
          ActionButton: DefaultAttachmentSelectorComponents.File,
          StandaloneButton: () => <button data-testid='custom-standalone' />,
          type: 'customUpload',
        },
        ...defaultAttachmentSelectorActionSet,
      ]);

      expect(screen.queryByTestId('custom-standalone')).not.toBeInTheDocument();
      await invokeMenu();
      const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
      expect(menu.querySelectorAll(`.${UPLOAD_FILE_BUTTON_CLASS}`)).toHaveLength(2);
    });
  });

  it('does not render SimpleAttachmentSelector neither AttachmentSelector menu if upload permission is granted but file upload disabled', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: false,
            },
            id: 'id',
            own_capabilities: ['upload-file'],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
    });

    expect(
      screen.queryByTestId('invoke-attachment-selector-button'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
    ).not.toBeInTheDocument();
  });

  it('renders SimpleAttachmentSelector if rendered in a thread', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            cid: 'type:id',
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: true,
            },
            id: 'id',
            own_capabilities: ['upload-file'],
            type: 'type',
          },
        },
      ],
    });
    await renderComponent({
      customChannel,
      customClient,
      thread: generateMessage({ cid: customChannel.cid }),
    });
    // In a thread, only the simple button renders, not the full context menu.
    expect(
      screen.queryByTestId('attachment-selector-actions-menu'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it('renders AttachmentSelector if upload-file permission is not granted', async () => {
    await renderComponent({
      ownCapabilities: ['send-poll'],
    });
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).not.toHaveTextContent('File');
    expect(menu).toHaveTextContent('Poll');
    expect(menu).toHaveTextContent('Location');
  });

  it('renders AttachmentSelector if only location sharing is enabled', async () => {
    await renderComponent({
      config: { shared_locations: true },
      ownCapabilities: [],
    });
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).not.toHaveTextContent('File');
    expect(menu).not.toHaveTextContent('Poll');
    expect(menu).toHaveTextContent('Location');
  });

  it('does not render the invoke button if no permissions are not granted', async () => {
    await renderComponent({
      config: {},
      ownCapabilities: [],
    });
    expect(
      screen.queryByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).not.toBeInTheDocument();
  });

  describe('at the file limit', () => {
    const fillFileLimit = (channel: StreamChannel, client: StreamChat) =>
      act(() => {
        client.config.set({
          messageComposer: { attachments: { maxNumberOfFilesPerMessage: 1 } },
        });
        channel.messageComposer.attachmentManager.upsertAttachments([
          {
            asset_url: 'https://example.com/file.pdf',
            localMetadata: { id: 'uploaded-file', uploadState: 'finished' },
            type: 'file',
          },
        ]);
      });

    it('keeps File in the menu, disabled', async () => {
      const { channel, client } = await renderComponent();
      fillFileLimit(channel, client);

      await invokeMenu();
      const fileButton = screen
        .getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID)
        .querySelector(`.${UPLOAD_FILE_BUTTON_CLASS}`);
      expect(fileButton).toBeDisabled();
    });

    it('keeps the plain button of a lone File action, disabled', async () => {
      const { channel, client } = await renderComponent({
        config: { commands: [], polls: false, shared_locations: false, uploads: true },
      });
      fillFileLimit(channel, client);

      expectPlainFileButton();
      expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeDisabled();
    });
  });

  it('closes the open modal once its action is no longer offered, so it does not reappear', async () => {
    const { client } = await renderComponent({
      config: { commands: [], polls: true, shared_locations: false, uploads: true },
    });
    await invokeMenu();
    fireEvent.click(
      screen
        .getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID)
        .querySelector(`.${CREATE_POLL_BUTTON_CLASS}`),
    );
    await waitFor(() => {
      expect(screen.getByTestId(POLL_CREATION_DIALOG_TEST_ID)).toBeInTheDocument();
    });

    // File is left alone, so the plain button replaces the menu and its modal.
    await act(() => {
      client.config.set({ messageComposer: { polls: { enabled: false } } });
    });
    expectPlainFileButton();
    expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).not.toBeInTheDocument();

    await act(() => {
      client.config.set({ messageComposer: { polls: { enabled: true } } });
    });
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toHaveAttribute(
      'aria-haspopup',
    );
    expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).not.toBeInTheDocument();
  });

  it('opens poll creation dialog if Poll option is selected and closes the attachment selector menu', async () => {
    await renderComponent();
    const invokeButton = screen.getByTestId('invoke-attachment-selector-button');
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);

    const createPollButton = menu.querySelector(`.${CREATE_POLL_BUTTON_CLASS}`);
    expect(createPollButton).toBeInTheDocument();
    fireEvent.click(createPollButton);
    await waitFor(() => {
      expect(menu).not.toBeInTheDocument();
      expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).toBeInTheDocument();
    });

    // Accessible name comes from the translated dialog title (en: "Create Poll").
    const dialog = screen.getByRole('dialog', { name: 'Create Poll' });
    const questionInput = screen.getByLabelText('Question');
    // The description ID is per instance (unique across stacked modals), so it is read rather than
    // hardcoded.
    const descriptionId = dialog.getAttribute('aria-describedby');
    expect(descriptionId).toMatch(/-description$/);
    expect(document.getElementById(descriptionId!)).toHaveTextContent(
      'Create a question, add options, and configure poll settings',
    );
    // Initial focus lands on the dialog surface, so the SR announces the dialog before a field's
    // focus could supersede it.
    await waitFor(() => {
      expect(dialog).toHaveFocus();
    });
    // Enter on the surface steps into the dialog's default field (data-autofocus).
    fireEvent.keyDown(dialog, { key: 'Enter' });
    expect(questionInput).toHaveFocus();
    expect(questionInput).not.toHaveAttribute(
      'aria-describedby',
      expect.stringContaining(descriptionId!),
    );
    expect(screen.getByRole('button', { name: 'Close' })).not.toHaveAttribute(
      'aria-describedby',
    );

    const invokeButtonFocusSpy = vi.spyOn(invokeButton, 'focus');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(invokeButtonFocusSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('on successful poll send, returns focus to the composer — not the attachment trigger', async () => {
    const {
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            config: DEFAULT_CONFIG,
            own_capabilities: DEFAULT_OWN_CAPABILITIES,
          },
        },
      ],
    });
    vi.spyOn(channel, 'getDraft').mockImplementation(() => {});
    vi.spyOn(client, 'createPoll').mockResolvedValue(
      fromPartial({ poll: { id: 'pid' } }),
    );

    await renderComponent({ customChannel: channel, customClient: client });
    const invokeButton = screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID);
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    fireEvent.click(menu.querySelector(`.${CREATE_POLL_BUTTON_CLASS}`));
    await waitFor(() =>
      expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).toBeInTheDocument(),
    );

    // Fill the form so Send is enabled.
    await act(async () => {
      await fireEvent.change(screen.getByLabelText('Question'), {
        target: { value: 'Q' },
      });
    });
    await act(async () => {
      await fireEvent.change(screen.getByPlaceholderText('Add an Option'), {
        target: { value: 'Opt' },
      });
    });
    const sendButton = screen.getByRole('button', { name: /send poll/i });
    await waitFor(() => expect(sendButton).toBeEnabled());

    await act(async () => {
      await fireEvent.click(sendButton);
    });

    await waitFor(() =>
      expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).not.toBeInTheDocument(),
    );
    // Focus lands on the composer textarea, and neither focus restorer (react-aria's FocusScope,
    // AttachmentSelector's own trigger restore) blips it back to the "+" trigger.
    await waitFor(() => {
      expect(document.activeElement?.tagName).toBe('TEXTAREA');
    });
    expect(invokeButton).not.toHaveFocus();
  });

  it('resets pollComposer state when the Poll dialog is opened', async () => {
    const { channel } = await renderComponent();
    const initStateSpy = vi
      .spyOn(channel.messageComposer.pollComposer, 'initState')
      .mockImplementation(() => {});
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const createPollButton = menu.querySelector(`.${CREATE_POLL_BUTTON_CLASS}`);
    expect(initStateSpy).not.toHaveBeenCalled();
    fireEvent.click(createPollButton);
    await waitFor(() => {
      expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).toBeInTheDocument();
    });
    expect(initStateSpy).toHaveBeenCalledTimes(1);
  });

  it('opens share location dialog and focuses the dialog surface for announcement', async () => {
    (navigator as any).geolocation = {
      clearWatch: vi.fn(),
      getCurrentPosition: vi.fn(),
      watchPosition: vi.fn(),
    };
    await renderComponent();
    const invokeButton = screen.getByTestId('invoke-attachment-selector-button');
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const locationButton = menu.querySelector(`.${SHARE_LOCATION_BUTTON_CLASS}`);

    expect(locationButton).toBeInTheDocument();
    fireEvent.click(locationButton);

    await waitFor(() => {
      expect(menu).not.toBeInTheDocument();
      expect(screen.getByTestId('share-location-dialog')).toBeInTheDocument();
    });

    const dialog = screen.getByRole('dialog', { name: /share location/i });
    const descriptionId = dialog.getAttribute('aria-describedby');
    expect(descriptionId).toMatch(/-description$/);
    expect(document.getElementById(descriptionId!)).toHaveTextContent(
      'Select your current location and optionally enable live location sharing',
    );
    await waitFor(() => {
      expect(dialog).toHaveFocus();
    });
    expect(screen.getByRole('button', { name: 'Close' })).not.toHaveAttribute(
      'aria-describedby',
    );

    const invokeButtonFocusSpy = vi.spyOn(invokeButton, 'focus');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('share-location-dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(invokeButtonFocusSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('is closed if File menu button is clicked', async () => {
    await renderComponent();
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const uploadFileMenuBtn = menu.querySelector(`.${UPLOAD_FILE_BUTTON_CLASS}`);
    expect(uploadFileMenuBtn).toBeInTheDocument();
    await act(async () => {
      await fireEvent.click(uploadFileMenuBtn);
    });
    await waitFor(() => {
      expect(menu).not.toBeInTheDocument();
    });
  });

  it('renders custom menu actions if provided', async () => {
    const customText = 'Custom text';
    const ActionButton = () => <div>{customText}</div>;
    const CustomAttachmentSelector = () => (
      <AttachmentSelector
        attachmentSelectorActionSet={[{ ActionButton, type: 'custom' }]}
      />
    );
    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
    });
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    expect(menu).toBeInTheDocument();
    expect(menu).toHaveTextContent(customText);
    expect(menu).not.toHaveTextContent('File');
    expect(menu).not.toHaveTextContent('Poll');
    expect(menu).not.toHaveTextContent('Location');
  });

  it('renders custom modal content if provided', async () => {
    const buttonText = 'Custom text';
    const modalText = 'Modal text';
    const ActionButton = ({ openModalForAction }: any) => (
      <div
        onClick={() => {
          openModalForAction('custom');
        }}
      >
        {buttonText}
      </div>
    );
    const ModalContent = ({ close }: any) => <div onClick={close}>{modalText}</div>;
    const CustomAttachmentSelector = () => (
      <AttachmentSelector
        attachmentSelectorActionSet={[{ ActionButton, ModalContent, type: 'custom' }]}
      />
    );
    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
    });
    await invokeMenu();
    act(() => {
      fireEvent.click(screen.getByText(buttonText));
    });
    await waitFor(() => {
      expect(screen.getByText(modalText)).toBeInTheDocument();
    });

    act(() => {
      fireEvent.click(screen.getByText(modalText));
    });

    await waitFor(() => {
      expect(screen.queryByText(modalText)).not.toBeInTheDocument();
    });
  });

  it('allows to customize the portal destination', async () => {
    const getModalPortalDestination = vi.fn();
    const CustomAttachmentSelector = () => (
      <AttachmentSelector getModalPortalDestination={getModalPortalDestination} />
    );
    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
    });
    await invokeMenu();
    act(() => {
      fireEvent.click(screen.getByText('Poll'));
    });

    await waitFor(() => {
      expect(getModalPortalDestination).toHaveBeenCalledWith();
    });
  });

  it('renders the modal into the portal destination it is given', async () => {
    const destination = document.createElement('div');
    document.body.appendChild(destination);
    const CustomAttachmentSelector = () => (
      <AttachmentSelector getModalPortalDestination={() => destination} />
    );
    await renderComponent({
      componentContext: {
        AttachmentSelector: CustomAttachmentSelector,
        Modal: StubModal,
      },
    });
    await invokeMenu();
    act(() => {
      fireEvent.click(screen.getByText('Poll'));
    });

    await waitFor(() => {
      expect(within(destination).getByTestId(STUB_MODAL_TEST_ID)).toBeInTheDocument();
    });
    destination.remove();
  });

  it.each(['Poll', 'Location'])(
    'renders the %s dialog of a non-portalling Modal into the channel column of its composer',
    async (actionLabel) => {
      const { channels, client } = await initClientWithChannels({
        channelsData: ['first', 'second'].map((id) => ({
          channel: {
            config: DEFAULT_CONFIG,
            id,
            own_capabilities: DEFAULT_OWN_CAPABILITIES,
          },
        })),
      });
      const { container } = await act(() =>
        render(
          <Chat client={client}>
            <WithComponents overrides={{ Modal: StubModal }}>
              {channels.map((channel) => (
                <Channel channel={channel} key={channel.cid}>
                  <MessageComposer />
                </Channel>
              ))}
            </WithComponents>
          </Chat>,
        ),
      );
      const [, secondColumn] =
        container.querySelectorAll<HTMLElement>('.str-chat__channel');

      await act(() =>
        fireEvent.click(
          within(secondColumn).getByTestId('invoke-attachment-selector-button'),
        ),
      );
      await act(() => fireEvent.click(screen.getByText(actionLabel)));

      expect((await screen.findByTestId(STUB_MODAL_TEST_ID)).parentElement).toBe(
        secondColumn,
      );
    },
  );

  it('returns focus to the attachment button on Escape while channel search is on the page', async () => {
    const {
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: { config: DEFAULT_CONFIG, own_capabilities: DEFAULT_OWN_CAPABILITIES },
        },
      ],
    });
    await act(() => {
      render(
        <Chat client={client}>
          <Search />
          <Channel channel={channel}>
            <MessageComposer />
          </Channel>
        </Chat>,
      );
    });
    await invokeMenu();
    await act(() => fireEvent.click(screen.getByText('Poll')));
    const dialog = screen.getByRole('dialog', { name: 'Create Poll' });
    await waitFor(() => expect(dialog).toHaveFocus());

    fireEvent.keyDown(dialog, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.getByTestId('invoke-attachment-selector-button')).toHaveFocus(),
    );
    expect(screen.queryByTestId(POLL_CREATION_DIALOG_TEST_ID)).not.toBeInTheDocument();
  });

  it('opens the poll creation modal for a composer outside a Channel container', async () => {
    const {
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: { config: DEFAULT_CONFIG, own_capabilities: DEFAULT_OWN_CAPABILITIES },
        },
      ],
    });
    vi.spyOn(channel, 'getDraft').mockResolvedValue(fromPartial({}));

    await act(() => {
      render(
        <Chat client={client}>
          <ChannelInstanceProvider value={{ channel }}>
            <MessageComposer />
          </ChannelInstanceProvider>
        </Chat>,
      );
    });
    await invokeMenu();
    act(() => {
      fireEvent.click(screen.getByText('Poll'));
    });

    expect(await screen.findByTestId(POLL_CREATION_DIALOG_TEST_ID)).toBeInTheDocument();
  });

  it('allows to override PollCreationDialog', async () => {
    const testId = 'custom-poll-creation-dialog';
    const CustomPollCreationDialog = () => <div data-testid={testId} />;
    await renderComponent({
      componentContext: { PollCreationDialog: CustomPollCreationDialog },
    });
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const createPollButton = menu.querySelector(`.${CREATE_POLL_BUTTON_CLASS}`);
    act(() => {
      fireEvent.click(createPollButton);
    });
    await waitFor(() => {
      expect(screen.getByTestId(testId)).toBeInTheDocument();
    });
  });

  it('allows to override ShareLocationDialog', async () => {
    const SHARE_LOCATION_DIALOG_TEST_ID = 'custom-share-location-dialog';
    const CustomShareLocationDialog = () => (
      <div data-testid={SHARE_LOCATION_DIALOG_TEST_ID} />
    );
    await renderComponent({
      componentContext: {
        ShareLocationDialog: CustomShareLocationDialog,
      },
    });
    await invokeMenu();
    const menu = screen.getByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID);
    const locationButton = menu.querySelector(`.${SHARE_LOCATION_BUTTON_CLASS}`);
    act(() => {
      fireEvent.click(locationButton);
    });
    await waitFor(() => {
      expect(screen.getByTestId(SHARE_LOCATION_DIALOG_TEST_ID)).toBeInTheDocument();
    });
  });
});

const AttachmentSelectorInitiationButtonContents = () => (
  <div data-testid={'customAttachmentSelectorInitiationButtonContents'} />
);
const FileUploadIcon = () => <div data-testid={'customFileUploadIcon'} />;

const getSimpleAttachmentSelectorInvokeElement = () =>
  screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID);

describe('SimpleAttachmentSelector', () => {
  const message = generateMessage();
  // Only file uploads are enabled, so AttachmentSelector falls back to SimpleAttachmentSelector.
  const renderSimple = (overrides: Record<string, unknown> = {}) =>
    renderComponent({
      config: { uploads: true },
      message,
      ownCapabilities: ['upload-file'],
      ...overrides,
    });

  it('renders the button', async () => {
    await renderSimple();
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it('allows configuring trigger button props', async () => {
    const CustomAttachmentSelector = () => (
      <AttachmentSelector buttonProps={{ tabIndex: -1 }} />
    );

    await renderComponent({
      componentContext: { AttachmentSelector: CustomAttachmentSelector },
      message,
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toHaveAttribute(
      'tabindex',
      '-1',
    );
  });

  it('does not render if missing "upload-file" capability', async () => {
    await renderSimple({ ownCapabilities: ['send-poll'] });
    expect(
      screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('invoke-attachment-selector-button'),
    ).not.toBeInTheDocument();
  });

  it('renders without the "upload-file" capability when files go to storage outside Stream', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        { channel: { config: { uploads: true }, own_capabilities: ['send-poll'] } },
      ],
    });
    customClient.config.set({ messageComposer: { attachments: { customCdn: true } } });

    await renderComponent({ customChannel, customClient, message });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it("renders when files go to storage outside Stream although the channel type's uploads are off", async () => {
    // With `customCdn`, the channel type's `uploads` flag does not apply; `attachments.enabled`
    // decides alone.
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [{ channel: { config: { uploads: false }, own_capabilities: [] } }],
    });
    customClient.config.set({ messageComposer: { attachments: { customCdn: true } } });

    await renderComponent({ customChannel, customClient, message });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it('renders in a thread composer when files go to storage outside Stream', async () => {
    const {
      channels: [customChannel],
      client: customClient,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: {
            config: {
              commands: [],
              polls: false,
              shared_locations: false,
              uploads: true,
            },
            own_capabilities: [],
          },
        },
      ],
    });
    customClient.config.set({ messageComposer: { attachments: { customCdn: true } } });

    await renderComponent({
      customChannel,
      customClient,
      thread: generateMessage({ cid: customChannel.cid }),
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
    expect(
      screen.queryByTestId(ATTACHMENT_SELECTOR__ACTIONS_MENU_TEST_ID),
    ).not.toBeInTheDocument();
  });

  it('does not render when the client disables attachments, even with the "upload-file" capability', async () => {
    const { client } = await renderSimple();
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();

    act(() => {
      client.config.set({ messageComposer: { attachments: { enabled: false } } });
    });

    expect(
      screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
    ).not.toBeInTheDocument();
  });

  it('is disabled while the message holds as many files as allowed', async () => {
    const { channel, client } = await renderSimple();
    act(() => {
      client.config.set({
        messageComposer: { attachments: { maxNumberOfFilesPerMessage: 1 } },
      });
    });
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();

    act(() => {
      channel.messageComposer.attachmentManager.upsertAttachments([
        {
          asset_url: 'https://example.com/file.pdf',
          localMetadata: { id: 'uploaded-file', uploadState: 'finished' },
          type: 'file',
        },
      ]);
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeDisabled();

    act(() => {
      channel.messageComposer.attachmentManager.removeAttachments(['uploaded-file']);
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeEnabled();
  });

  it('counts an upload in progress toward the file limit', async () => {
    const { channel, client } = await renderSimple();
    act(() => {
      client.config.set({
        messageComposer: { attachments: { maxNumberOfFilesPerMessage: 1 } },
      });
      channel.messageComposer.attachmentManager.upsertAttachments([
        {
          localMetadata: { id: 'uploading-file', uploadState: 'uploading' },
          type: 'file',
        },
      ]);
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeDisabled();
  });

  it('is disabled during the send cooldown', async () => {
    const { channel } = await renderSimple();
    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeEnabled();

    act(() => {
      channel.cooldownTimer.state.next(fromPartial({ cooldownRemaining: 5 }));
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeDisabled();
  });

  it('follows a change of the "upload-file" capability', async () => {
    const { channel } = await renderSimple({ ownCapabilities: [] });
    expect(
      screen.queryByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID),
    ).not.toBeInTheDocument();

    act(() => {
      channel.data = { ...channel.data, own_capabilities: ['upload-file'] };
    });

    expect(screen.getByTestId(SIMPLE_ATTACHMENT_SELECTOR_TEST_ID)).toBeInTheDocument();
  });

  it('opens on Space key up', async () => {
    await renderSimple();
    const inputElement = screen.getByTestId(UPLOAD_INPUT_TEST_ID);
    const inputClickSpy = vi.spyOn(inputElement, 'click').mockReturnValue();
    const label = getSimpleAttachmentSelectorInvokeElement();

    fireEvent.keyUp(label, {
      code: 'Enter',
      key: 'Enter',
    });

    expect(inputClickSpy).toHaveBeenCalled();
  });

  it('opens on Space key up', async () => {
    await renderSimple();
    const inputElement = screen.getByTestId(UPLOAD_INPUT_TEST_ID);
    const inputClickSpy = vi.spyOn(inputElement, 'click').mockReturnValue();
    const label = getSimpleAttachmentSelectorInvokeElement();

    fireEvent.keyUp(label, {
      code: 'Space',
      key: ' ',
    });

    expect(inputClickSpy).toHaveBeenCalled();
  });

  it('does not open on other key up', async () => {
    await renderSimple();
    const inputElement = screen.getByTestId(UPLOAD_INPUT_TEST_ID);
    const inputClickSpy = vi.spyOn(inputElement, 'click').mockReturnValue();
    const label = getSimpleAttachmentSelectorInvokeElement();

    fireEvent.keyUp(label, {
      key: 'A',
    });

    expect(inputClickSpy).not.toHaveBeenCalled();
  });

  it('render custom AttachmentSelectorInitiationButtonContents', async () => {
    await renderSimple({
      componentContext: { AttachmentSelectorInitiationButtonContents },
    });
    expect(
      screen.getByTestId('customAttachmentSelectorInitiationButtonContents'),
    ).toBeInTheDocument();
  });

  it('does not render FileUploadIcon (deprecated, use AttachmentSelectorInitiationButtonContents)', async () => {
    await renderSimple({
      componentContext: { FileUploadIcon },
    });
    // SimpleAttachmentSelector ignores FileUploadIcon.
    expect(screen.queryByTestId('customFileUploadIcon')).not.toBeInTheDocument();
  });

  it('renders AttachmentSelectorInitiationButtonContents but not FileUploadIcon', async () => {
    await renderSimple({
      componentContext: { AttachmentSelectorInitiationButtonContents, FileUploadIcon },
    });
    expect(
      screen.getByTestId('customAttachmentSelectorInitiationButtonContents'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('customFileUploadIcon')).not.toBeInTheDocument();
  });

  describe('command-active inert behavior', () => {
    const giphyCommand = fromPartial<Command>({
      args: '[text]',
      description: 'Post a random gif to the channel',
      name: 'giphy',
    });

    const EmojiPicker = () => <button data-testid='emoji-picker-button'>emoji</button>;

    const getAttachmentSelectorRoot = () =>
      document.querySelector('.str-chat__attachment-selector');
    const getAdditionalActions = () =>
      document.querySelector('.str-chat__message-composer__additional-actions');

    it('does not apply inert/aria-hidden/tabindex while no command is active', async () => {
      await renderComponent({ componentContext: { EmojiPicker } });

      const selector = getAttachmentSelectorRoot();
      const additionalActions = getAdditionalActions();

      [selector, additionalActions].forEach((el) => {
        expect(el).not.toHaveAttribute('inert');
        expect(el).not.toHaveAttribute('aria-hidden');
        expect(el).not.toHaveAttribute('tabindex');
        // Never `display: none`: the CSS transition handles the visual hiding.
        expect(el).not.toHaveAttribute('hidden');
      });
    });

    it('removes both controls from the a11y tree and tab order when a command activates', async () => {
      const { channel } = await renderComponent({ componentContext: { EmojiPicker } });

      await act(() => {
        channel.messageComposer.textComposer.setCommand(giphyCommand);
      });

      await waitFor(() => {
        const selector = getAttachmentSelectorRoot();
        const additionalActions = getAdditionalActions();

        [selector, additionalActions].forEach((el) => {
          expect(el).toHaveAttribute('aria-hidden', 'true');
          expect(el).toHaveAttribute('tabindex', '-1');
          expect(el).toHaveAttribute('inert');
          // Visual hiding is CSS-only, so the `hidden` attribute must not be set.
          expect(el).not.toHaveAttribute('hidden');
        });
      });
    });

    it('restores both controls when the command is cleared', async () => {
      const { channel } = await renderComponent({ componentContext: { EmojiPicker } });

      await act(() => {
        channel.messageComposer.textComposer.setCommand(giphyCommand);
      });

      await waitFor(() => {
        expect(getAttachmentSelectorRoot()).toHaveAttribute('inert');
      });

      await act(() => {
        channel.messageComposer.textComposer.setCommand(undefined);
      });

      await waitFor(() => {
        const selector = getAttachmentSelectorRoot();
        const additionalActions = getAdditionalActions();

        [selector, additionalActions].forEach((el) => {
          expect(el).not.toHaveAttribute('inert');
          expect(el).not.toHaveAttribute('aria-hidden');
          expect(el).not.toHaveAttribute('tabindex');
        });
      });
    });
  });
});
