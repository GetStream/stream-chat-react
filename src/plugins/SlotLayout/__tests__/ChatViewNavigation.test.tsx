import React from 'react';
import type { TranslationContextValue } from '../../../context/TranslationContext';
import { StateStore } from '@stream-io/state-store';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ChatView, useChatViewContext } from '../ChatView';
import { getChatViewEntityBinding } from '../ChatView';
import { createChatViewSlotBinding } from '../slotBinding';
import { useChatViewNavigation } from '../ChatViewNavigationContext';
import { getLayoutViewState, useLayoutViewState } from '../hooks';
import {
  useWorkspaceNavigation,
  useWorkspacePanel,
  WorkspacePanelProvider,
} from '../../../context/WorkspaceNavigationContext';
import { ChannelSlot } from '../ChannelSlot';
import { Slot } from '../layout/Slot';
import { ThreadSlot } from '../ThreadSlot';
import { useSlotThread, useSlotThreads, useSlotTopLayerEntity } from '../hooks';
import {
  WorkspaceNavigationBackButton,
  WorkspaceNavigationCloseButton,
} from '../../../components/Button';
import { Channel } from '../../../components/Channel';
import { Chat } from '../../../components/Chat';
import { Thread } from '../../../components/Thread';
import { useThreadContext } from '../../../components/Threads';
import { useChannelInstanceContext } from '../../../context';

import { ChatProvider } from '../../../context/ChatContext';
import { TranslationProvider } from '../../../context/TranslationContext';

import { Thread as StreamThreadClass } from 'stream-chat';
import type { Channel as StreamChannel, Thread as StreamThread } from 'stream-chat';
import type { ChatContextValue } from '../../../context/ChatContext';
import type { LayoutController } from '../layoutController/layoutControllerTypes';
import type { WorkspaceNavigation } from '../../../context/WorkspaceNavigationContext';
import {
  generateChannel,
  generateMessage,
  initClientWithChannels,
} from '../../../mock-builders';
import { mockT } from '../../../mock-builders/translator';

const makeChannel = (cid: string) => ({ cid }) as unknown as StreamChannel;
const makeThread = (id: string) => ({ id }) as unknown as StreamThread;

// The channels view with two slots side by side.
const twoSlotLayouts = [{ id: 'channels' as const, slots: ['slot1', 'slot2'] }];

// Active-view slot state lives under `layouts[activeView]`; project it with the top-level
// `activeView` into one object so assertions can read both.
const viewState = (controller?: LayoutController | null) => {
  if (!controller) return undefined;
  const state = controller.state.getLatestValue();
  return { ...getLayoutViewState(state), activeView: state.activeView };
};

const createChatContextValue = (): ChatContextValue =>
  ({
    client: {
      threads: {
        state: new StateStore({
          unreadThreadCount: 0,
        }),
      },
    },
    getAppSettings: vi.fn(() => null),
    openMobileNav: vi.fn(),
    searchController: {},
    theme: 'str-chat__theme-light',
    useImageFlagEmojisOnWindows: false,
  }) as unknown as ChatContextValue;

const renderWithProviders = (ui: React.ReactNode) =>
  render(
    <ChatProvider value={createChatContextValue()}>
      <TranslationProvider
        value={{ t: mockT, userLanguage: 'en' } as TranslationContextValue}
      >
        {ui}
      </TranslationProvider>
    </ChatProvider>,
  );

describe('ChatView slot topology', () => {
  const renderAndCaptureController = (ui: React.ReactElement) => {
    let capturedController: LayoutController | undefined;
    const Harness = () => {
      capturedController = useChatViewContext().layoutController;
      return null;
    };
    renderWithProviders(React.cloneElement(ui, undefined, <Harness />));
    return capturedController;
  };

  it('makes every slot a layout declares available from the start', () => {
    const controller = renderAndCaptureController(
      <ChatView layouts={[{ id: 'channels', slots: ['list', 'main', 'thread'] }]} />,
    );

    expect(viewState(controller)).toMatchObject({
      availableSlots: ['list', 'main', 'thread'],
      slotNames: ['list', 'main', 'thread'],
    });
  });

  it('gives the channels view a single slot without layouts', () => {
    const controller = renderAndCaptureController(<ChatView />);

    expect(viewState(controller)).toMatchObject({
      availableSlots: ['slot1'],
      slotNames: ['slot1'],
    });
  });
});

describe('useChatViewNavigation', () => {
  it('supports open/close thread flow where close clears thread slot state', () => {
    const channel = makeChannel('messaging:navigation');
    const thread = makeThread('thread-navigation');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channel.cid ?? undefined,
                kind: 'channel',
                source: channel,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
          <button onClick={() => navigation.close('slot1')} type='button'>
            close-thread
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    const openChannelState = viewState(capturedController);
    expect(openChannelState?.activeView).toBe('channels');
    expect(getChatViewEntityBinding(openChannelState?.slotBindings.slot1)?.kind).toBe(
      'channel',
    );

    fireEvent.click(screen.getByText('open-thread'));
    const openThreadState = viewState(capturedController);
    expect(openThreadState?.activeView).toBe('channels');
    expect(getChatViewEntityBinding(openThreadState?.slotBindings.slot1)?.kind).toBe(
      'thread',
    );
    expect(getChatViewEntityBinding(openThreadState?.slotHistory.slot1?.[0])?.kind).toBe(
      'channel',
    );

    fireEvent.click(screen.getByText('close-thread'));
    const closeThreadState = viewState(capturedController);
    expect(closeThreadState?.activeView).toBe('channels');
    expect(closeThreadState?.slotBindings.slot1).toBeUndefined();
    expect(closeThreadState?.slotHistory).toEqual({});
    expect(closeThreadState?.slotForwardHistory).toEqual({});
  });

  it('closes thread when opening a new channel', () => {
    const channelA = makeChannel('messaging:channel-a');
    const channelB = makeChannel('messaging:channel-b');
    const thread = makeThread('thread-navigation-switch');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channelA.cid ?? undefined,
                kind: 'channel',
                source: channelA,
              })
            }
            type='button'
          >
            open-channel-a
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: channelB.cid ?? undefined,
                kind: 'channel',
                source: channelB,
              })
            }
            type='button'
          >
            open-channel-b
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel-a'));
    fireEvent.click(screen.getByText('open-thread'));
    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot1)?.kind,
    ).toBe('thread');

    fireEvent.click(screen.getByText('open-channel-b'));
    const stateAfterSecondChannelOpen = viewState(capturedController);
    expect(
      getChatViewEntityBinding(stateAfterSecondChannelOpen?.slotBindings.slot1)?.kind,
    ).toBe('channel');
    expect(
      getChatViewEntityBinding(stateAfterSecondChannelOpen?.slotBindings.slot1)?.source,
    ).toBe(channelB);
    expect(stateAfterSecondChannelOpen?.slotHistory).toEqual({});
    expect(stateAfterSecondChannelOpen?.slotForwardHistory).toEqual({});
  });

  describe('replacing the primary channel', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const nextChannel = makeChannel('messaging:next');
    const secondaryChannel = makeChannel('messaging:secondary');
    const replyThread = {
      channel: primaryChannel,
      id: 'reply-thread',
    } as unknown as StreamThread;
    const otherReplyThread = {
      channel: primaryChannel,
      id: 'other-reply-thread',
    } as unknown as StreamThread;
    const secondaryReplyThread = {
      channel: secondaryChannel,
      id: 'secondary-reply-thread',
    } as unknown as StreamThread;
    // Another instance of the secondary channel's conversation (same `cid`).
    const secondaryChannelInstance = makeChannel('messaging:secondary');
    let capturedController: LayoutController | undefined;

    const channelBinding = (channel: StreamChannel) => ({
      key: channel.cid ?? undefined,
      kind: 'channel' as const,
      source: channel,
    });

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() => navigation.open(channelBinding(primaryChannel))}
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(secondaryChannel), { additive: true })
            }
            type='button'
          >
            open-secondary
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: replyThread.id,
                kind: 'thread',
                source: replyThread,
              })
            }
            type='button'
          >
            open-reply-thread
          </button>
          <button
            onClick={() => navigation.open(channelBinding(nextChannel))}
            type='button'
          >
            open-next
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: otherReplyThread.id,
                kind: 'thread',
                source: otherReplyThread,
              })
            }
            type='button'
          >
            open-other-reply-thread
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot2', {
                key: 'user-1',
                kind: 'userProfile',
                source: { userId: 'user-1' },
              })
            }
            type='button'
          >
            push-profile
          </button>
          <button onClick={() => navigation.openView('threads')} type='button'>
            open-threads-view
          </button>
          <button
            onClick={() =>
              navigation.open(
                { key: replyThread.id, kind: 'thread', source: replyThread },
                { slot: 'slot2' },
              )
            }
            type='button'
          >
            open-reply-thread-in-slot2
          </button>
          <button
            onClick={() =>
              navigation.open(
                { key: replyThread.id, kind: 'thread', source: replyThread },
                { layer: true },
              )
            }
            type='button'
          >
            layer-reply-thread
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: secondaryReplyThread.id,
                kind: 'thread',
                source: secondaryReplyThread,
              })
            }
            type='button'
          >
            open-secondary-reply-thread
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(nextChannel), { slot: 'slot1' })
            }
            type='button'
          >
            open-next-in-slot1
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(nextChannel), { slot: 'slot2' })
            }
            type='button'
          >
            open-next-in-slot2
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(secondaryChannelInstance), {
                slot: 'slot2',
              })
            }
            type='button'
          >
            open-secondary-instance-in-slot2
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot2', {
                key: 'user-2',
                kind: 'userProfile',
                source: { userId: 'user-2' },
              })
            }
            type='button'
          >
            push-other-profile
          </button>
          <button onClick={() => navigation.release('slot1')} type='button'>
            release-slot1
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(primaryChannel), { layer: true })
            }
            type='button'
          >
            layer-primary
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot1', {
                key: 'user-1',
                kind: 'userProfile',
                source: { userId: 'user-1' },
              })
            }
            type='button'
          >
            push-profile-slot1
          </button>
        </>
      );
    };

    const renderHarness = (layouts = twoSlotLayouts) =>
      renderWithProviders(
        <ChatView layouts={layouts}>
          <Harness />
        </ChatView>,
      );

    it('keeps its reply thread in another slot, with the channel stacked over it', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('open-secondary'));
      // The 2nd channel covers the reply thread in slot2.
      expect(viewState(capturedController)?.slotLayers?.slot2).toHaveLength(1);

      fireEvent.click(screen.getByText('open-next'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([secondaryChannel]);
    });

    it('keeps its reply threads when the channel already shown is opened again', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));

      fireEvent.click(screen.getByText('open-primary'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        primaryChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
    });

    it('stacks a thread opened into a slot whose thread is covered, so it is shown', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));

      fireEvent.click(screen.getByText('open-other-reply-thread'));

      // slot2: the first thread, the profile over it, the new thread on top.
      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([{ userId: 'user-1' }, otherReplyThread]);
    });

    it('does not stack a copy of the thread already shown on top', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));
      fireEvent.click(screen.getByText('open-other-reply-thread'));

      fireEvent.click(screen.getByText('open-other-reply-thread'));

      expect(viewState(capturedController)?.slotLayers?.slot2).toHaveLength(2);
    });

    it('moves a covered thread to the top when it is opened again', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));

      fireEvent.click(screen.getByText('open-reply-thread'));

      // The profile that covered the thread becomes the base, under the thread.
      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toEqual({
        userId: 'user-1',
      });
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([replyThread]);
    });

    it('moves a layer opened again to the top, keeping the others in their order', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));
      fireEvent.click(screen.getByText('open-other-reply-thread'));
      fireEvent.click(screen.getByText('push-other-profile'));
      // slot2: the reply thread, profile 1, another reply thread, profile 2.

      fireEvent.click(screen.getByText('open-other-reply-thread'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([{ userId: 'user-1' }, { userId: 'user-2' }, otherReplyThread]);
    });

    it('replaces an uncovered thread with the thread opened into its slot', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));

      fireEvent.click(screen.getByText('open-other-reply-thread'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        otherReplyThread,
      );
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    });

    it('keeps reply threads in another view', () => {
      renderHarness([
        { id: 'channels', slots: ['slot1', 'slot2'] },
        { id: 'threads', slots: ['slot1', 'slot2'] },
      ]);
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('open-threads-view'));
      fireEvent.click(screen.getByText('open-reply-thread-in-slot2'));

      fireEvent.click(screen.getByText('open-next'));

      const state = capturedController?.state.getLatestValue();
      const channelsView = state && getLayoutViewState(state, 'channels');
      const threadsView = state && getLayoutViewState(state, 'threads');
      expect(state?.activeView).toBe('channels');
      expect(getChatViewEntityBinding(channelsView?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      // The channel opened beside the primary one stays in the channels view.
      expect(getChatViewEntityBinding(channelsView?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
      expect(getChatViewEntityBinding(threadsView?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
    });

    it('keeps its reply threads in another slot, with every layer in its order', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('push-profile'));
      fireEvent.click(screen.getByText('open-other-reply-thread'));
      fireEvent.click(screen.getByText('push-other-profile'));
      // slot2: the reply thread, the 2nd channel, profile 1, another reply thread, profile 2.
      expect(viewState(capturedController)?.slotLayers?.slot2).toHaveLength(4);

      fireEvent.click(screen.getByText('open-next'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([
        secondaryChannel,
        { userId: 'user-1' },
        otherReplyThread,
        { userId: 'user-2' },
      ]);
    });

    it('keeps reply threads layered over another panel when nothing is replaced', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('release-slot1'));
      // slot1 is empty; slot2: the 2nd channel, the reply thread over it.

      fireEvent.click(screen.getByText('open-next-in-slot1'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([replyThread]);
    });

    it('keeps reply threads when a channel opens beside the others into an empty slot', () => {
      renderHarness([{ id: 'channels', slots: ['slot1', 'slot2', 'slot3'] }]);
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));

      fireEvent.click(screen.getByText('open-secondary'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot3)?.source).toBe(
        secondaryChannel,
      );
    });

    it('keeps the reply thread of a closed channel when a channel opens into an empty slot', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('release-slot1'));

      fireEvent.click(screen.getByText('open-secondary'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        secondaryChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        replyThread,
      );
    });

    it('closes the reply thread it replaces even when its channel is layered over it', () => {
      renderHarness([{ id: 'channels', slots: ['slot1'] }]);
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('layer-primary'));
      // slot1: the reply thread, the primary channel over it.

      fireEvent.click(screen.getByText('open-next'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
    });

    it('closes the reply thread it replaces when its own channel opens in its place', () => {
      renderHarness([{ id: 'channels', slots: ['slot1'] }]);
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile-slot1'));
      // slot1: the reply thread, a profile over it.

      fireEvent.click(screen.getByText('open-primary'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        primaryChannel,
      );
      expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
    });

    it('stacks a thread opened as a layer even when the slot already holds it', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));

      fireEvent.click(screen.getByText('layer-reply-thread'));

      expect(
        (viewState(capturedController)?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([{ userId: 'user-1' }, replyThread]);
    });

    it('replaces a covered channel and closes its reply threads', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('open-secondary-reply-thread'));
      // slot2: the 2nd channel, its reply thread over it.
      expect(viewState(capturedController)?.slotLayers?.slot2).toHaveLength(1);

      fireEvent.click(screen.getByText('open-next-in-slot2'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        nextChannel,
      );
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    });

    it('shows another instance of the channel the secondary slot holds, on top', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('push-profile'));

      fireEvent.click(screen.getByText('open-secondary-instance-in-slot2'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toEqual({
        userId: 'user-1',
      });
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([secondaryChannelInstance]);
    });

    it('replaces the channel the secondary slot shows with another instance of it', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));

      fireEvent.click(screen.getByText('open-secondary-instance-in-slot2'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannelInstance,
      );
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    });

    it('keeps its reply thread stacked over another channel in another slot', () => {
      renderHarness();
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('open-reply-thread'));
      fireEvent.click(screen.getByText('push-profile'));
      // slot2: the 2nd channel, the reply thread over it, a profile on top.

      fireEvent.click(screen.getByText('open-next'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
      expect(
        (state?.slotLayers?.slot2 ?? []).map(
          (layer) => getChatViewEntityBinding(layer)?.source,
        ),
      ).toEqual([replyThread, { userId: 'user-1' }]);
    });
  });

  it('hides and unhides channelList slot without requiring existing binding', () => {
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button onClick={() => navigation.hide('slot1')} type='button'>
            hide-list
          </button>
          <button onClick={() => navigation.unhide('slot1')} type='button'>
            unhide-list
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('hide-list'));
    expect(viewState(capturedController)).toMatchObject({
      hiddenSlots: {
        slot1: true,
      },
    });

    fireEvent.click(screen.getByText('unhide-list'));
    expect(viewState(capturedController)?.hiddenSlots.slot1).toBe(false);
  });

  it('openView updates activeView', () => {
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <button
          onClick={() => navigation.openView('threads', { slot: 'slot2' })}
          type='button'
        >
          open-threads-slot2
        </button>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-threads-slot2'));
    expect(viewState(capturedController)).toMatchObject({
      activeView: 'threads',
    });
  });

  it('opens a thread into the next free slot alongside an open channel', () => {
    const channel = makeChannel('messaging:expand-channel');
    const thread = makeThread('thread-expand');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channel.cid ?? undefined,
                kind: 'channel',
                source: channel,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('open-thread'));

    const openThreadState = viewState(capturedController);
    expect(openThreadState?.availableSlots).toEqual(['slot1', 'slot2']);
    expect(getChatViewEntityBinding(openThreadState?.slotBindings.slot1)?.kind).toBe(
      'channel',
    );
    expect(getChatViewEntityBinding(openThreadState?.slotBindings.slot2)?.kind).toBe(
      'thread',
    );
  });

  // Regression: a channel opened beside the primary one (cmd/ctrl-click in the list) must target an
  // explicit slot, because the default same-kind resolution would replace the open channel. The
  // first channel's slot stays untouched.
  it('keeps two channels bound side-by-side when the second opens into an explicit slot', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const secondaryChannel = makeChannel('messaging:secondary');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: primaryChannel.cid ?? undefined,
                kind: 'channel',
                source: primaryChannel,
              })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: secondaryChannel.cid ?? undefined,
                  kind: 'channel',
                  source: secondaryChannel,
                },
                { slot: 'slot2' },
              )
            }
            type='button'
          >
            open-secondary
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    fireEvent.click(screen.getByText('open-secondary'));

    const state = viewState(capturedController);
    const slot1Binding = getChatViewEntityBinding(state?.slotBindings.slot1);
    const slot2Binding = getChatViewEntityBinding(state?.slotBindings.slot2);

    expect(slot1Binding?.kind).toBe('channel');
    expect(slot1Binding?.source).toBe(primaryChannel);
    expect(slot2Binding?.kind).toBe('channel');
    expect(slot2Binding?.source).toBe(secondaryChannel);
    expect(state?.activeView).toBe('channels');
  });

  // Opening a reply thread while both slots hold channels evicts neither: the thread stacks as a
  // layer over the secondary channel, and `close`/`popLayer` on that slot restores the channel.
  it('layers a thread over the secondary channel instead of evicting it', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const secondaryChannel = makeChannel('messaging:secondary');
    const thread = makeThread('thread-from-primary');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: primaryChannel.cid ?? undefined,
                kind: 'channel',
                source: primaryChannel,
              })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: secondaryChannel.cid ?? undefined,
                  kind: 'channel',
                  source: secondaryChannel,
                },
                { slot: 'slot2' },
              )
            }
            type='button'
          >
            open-secondary
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    fireEvent.click(screen.getByText('open-secondary'));
    fireEvent.click(screen.getByText('open-thread'));

    const state = viewState(capturedController);
    const slot1Binding = getChatViewEntityBinding(state?.slotBindings.slot1);
    const slot2Binding = getChatViewEntityBinding(state?.slotBindings.slot2);
    const slot2TopLayer = getChatViewEntityBinding(state?.slotLayers?.slot2?.[0]);

    expect(slot1Binding?.kind).toBe('channel');
    expect(slot1Binding?.source).toBe(primaryChannel);
    expect(slot2Binding?.kind).toBe('channel');
    expect(slot2Binding?.source).toBe(secondaryChannel);
    expect(state?.slotLayers?.slot2).toHaveLength(1);
    expect(slot2TopLayer?.kind).toBe('thread');
    expect(slot2TopLayer?.source).toBe(thread);
  });

  // A thread stacked over a channel in the secondary slot offers two actions: `goBack` removes just
  // the thread, revealing the channel; `closeThread` dismisses the whole secondary panel.
  describe('a thread stacked over a channel beside the primary one', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const secondaryChannel = makeChannel('messaging:secondary');
    const thread = makeThread('thread-from-primary');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <span data-testid='can-go-back'>
            {String(workspaceNavigation.canGoBack(thread.id))}
          </span>
          <button
            onClick={() =>
              navigation.open({
                key: primaryChannel.cid ?? undefined,
                kind: 'channel',
                source: primaryChannel,
              })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: secondaryChannel.cid ?? undefined,
                  kind: 'channel',
                  source: secondaryChannel,
                },
                { slot: 'slot2' },
              )
            }
            type='button'
          >
            open-secondary
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
          <button onClick={() => workspaceNavigation.goBack(thread.id)} type='button'>
            go-back
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot2', {
                key: 'user-1',
                kind: 'userProfile',
                source: { userId: 'user-1' },
              })
            }
            type='button'
          >
            push-profile
          </button>
          <button
            onClick={() => {
              workspaceNavigation.goBack(thread.id);
              // The thread is gone, but this handler has not re-rendered yet.
              workspaceNavigation.goBack(thread.id);
            }}
            type='button'
          >
            go-back-from-closed-thread
          </button>
          <button
            onClick={() => workspaceNavigation.closeThread(thread.id)}
            type='button'
          >
            close-thread
          </button>
        </>
      );
    };

    const openThreadOverSecondary = () => {
      renderWithProviders(
        <ChatView layouts={twoSlotLayouts}>
          <Harness />
        </ChatView>,
      );
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('open-thread'));
      expect(viewState(capturedController)?.slotLayers?.slot2).toHaveLength(1);
    };

    it('goes back to the channel beneath', () => {
      openThreadOverSecondary();
      expect(screen.getByTestId('can-go-back')).toHaveTextContent('true');

      fireEvent.click(screen.getByText('go-back'));

      const state = viewState(capturedController);
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        primaryChannel,
      );
    });

    it('does nothing for a thread that is no longer shown', () => {
      openThreadOverSecondary();

      fireEvent.click(screen.getByText('go-back-from-closed-thread'));

      const state = viewState(capturedController);
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
    });

    it('keeps the layer revealed beneath a thread that is no longer shown', () => {
      renderWithProviders(
        <ChatView layouts={twoSlotLayouts}>
          <Harness />
        </ChatView>,
      );
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-secondary'));
      fireEvent.click(screen.getByText('push-profile'));
      fireEvent.click(screen.getByText('open-thread'));
      expect(
        viewState(capturedController)?.slotLayers?.slot2?.map(
          (layer) => getChatViewEntityBinding(layer)?.kind,
        ),
      ).toEqual(['userProfile', 'thread']);

      fireEvent.click(screen.getByText('go-back-from-closed-thread'));

      const state = viewState(capturedController);
      expect(
        state?.slotLayers?.slot2?.map((layer) => getChatViewEntityBinding(layer)?.kind),
      ).toEqual(['userProfile']);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        secondaryChannel,
      );
    });

    it('closes the whole secondary panel', () => {
      openThreadOverSecondary();

      fireEvent.click(screen.getByText('close-thread'));

      const state = viewState(capturedController);
      expect(state?.slotBindings.slot2).toBeUndefined();
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        primaryChannel,
      );
    });
  });

  // cmd/ctrl-clicking a channel into a secondary slot that already shows a channel stacks it, so
  // the header can step back to the previous one or close the whole panel.
  describe('a channel opened beside the primary one over another channel', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const firstBeside = makeChannel('messaging:first-beside');
    const secondBeside = makeChannel('messaging:second-beside');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;
      const openChannel = (channel: StreamChannel, additive?: boolean) =>
        navigation.open(
          { key: channel.cid ?? undefined, kind: 'channel', source: channel },
          { additive },
        );

      return (
        <>
          <span data-testid='can-go-back'>
            {[primaryChannel, secondBeside]
              .map((channel) => workspaceNavigation.canGoBack(channel.cid))
              .join(',')}
          </span>
          <span data-testid='active'>
            {[primaryChannel, firstBeside, secondBeside]
              .map((channel) => workspaceNavigation.isChannelActive(channel.cid))
              .join(',')}
          </span>
          <button onClick={() => openChannel(primaryChannel)} type='button'>
            open-primary
          </button>
          <button onClick={() => openChannel(firstBeside, true)} type='button'>
            open-first-beside
          </button>
          <button onClick={() => openChannel(secondBeside, true)} type='button'>
            open-second-beside
          </button>
          <button onClick={() => openChannel(primaryChannel, true)} type='button'>
            open-primary-beside
          </button>
          <button
            onClick={() => workspaceNavigation.goBack(secondBeside.cid)}
            type='button'
          >
            go-back
          </button>
          <button
            onClick={() => workspaceNavigation.closeChannel(secondBeside.cid)}
            type='button'
          >
            close-second-beside
          </button>
        </>
      );
    };

    const openBothBeside = () => {
      renderWithProviders(
        <ChatView layouts={twoSlotLayouts}>
          <Harness />
        </ChatView>,
      );
      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-first-beside'));
      fireEvent.click(screen.getByText('open-second-beside'));
    };

    it('stacks the second channel over the first', () => {
      openBothBeside();

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        firstBeside,
      );
      expect(getChatViewEntityBinding(state?.slotLayers?.slot2?.[0])?.source).toBe(
        secondBeside,
      );
      expect(screen.getByTestId('can-go-back')).toHaveTextContent('false,true');
      // The covered channel is not the active one; the one shown over it is.
      expect(screen.getByTestId('active')).toHaveTextContent('true,false,true');
    });

    it('goes back to the first channel', () => {
      openBothBeside();

      fireEvent.click(screen.getByText('go-back'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
        firstBeside,
      );
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
      expect(screen.getByTestId('active')).toHaveTextContent('true,true,false');
    });

    it('closes the whole secondary panel', () => {
      openBothBeside();

      fireEvent.click(screen.getByText('close-second-beside'));

      const state = viewState(capturedController);
      expect(state?.slotBindings.slot2).toBeUndefined();
      expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        primaryChannel,
      );
    });

    // The secondary slot shows what was opened beside last, whether or not that channel is open
    // elsewhere: its stack stays intact beneath.
    const stackOfSlot2 = () => {
      const state = viewState(capturedController);
      return [state?.slotBindings.slot2, ...(state?.slotLayers?.slot2 ?? [])].map(
        (binding) => getChatViewEntityBinding(binding)?.source,
      );
    };

    it('stacks a channel open in another slot on top', () => {
      openBothBeside();

      fireEvent.click(screen.getByText('open-primary-beside'));

      expect(stackOfSlot2()).toEqual([firstBeside, secondBeside, primaryChannel]);
      expect(
        getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot1)
          ?.source,
      ).toBe(primaryChannel);
    });

    it('stacks a channel lower in the stack on top again', () => {
      openBothBeside();

      fireEvent.click(screen.getByText('open-first-beside'));

      expect(stackOfSlot2()).toEqual([firstBeside, secondBeside, firstBeside]);
    });

    it('changes nothing when opening the channel already shown on top', () => {
      openBothBeside();

      fireEvent.click(screen.getByText('open-second-beside'));

      expect(stackOfSlot2()).toEqual([firstBeside, secondBeside]);
    });
  });

  // `ChannelHeader` shows its close button from `isChannelDismissable`: only a channel opened
  // beside another one can be dismissed, and `closeChannel` releases its slot, not the primary's.
  it('lets only a channel opened beside another be dismissed, and closes it', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const secondaryChannel = makeChannel('messaging:secondary');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <span data-testid='dismissable'>
            {[primaryChannel, secondaryChannel]
              .map((channel) => workspaceNavigation.isChannelDismissable(channel.cid))
              .join(',')}
          </span>
          <button
            onClick={() =>
              navigation.open({
                key: primaryChannel.cid ?? undefined,
                kind: 'channel',
                source: primaryChannel,
              })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: secondaryChannel.cid ?? undefined,
                  kind: 'channel',
                  source: secondaryChannel,
                },
                { additive: true },
              )
            }
            type='button'
          >
            open-secondary
          </button>
          <button
            onClick={() => workspaceNavigation.closeChannel(secondaryChannel.cid)}
            type='button'
          >
            close-secondary
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    expect(screen.getByTestId('dismissable')).toHaveTextContent('false,false');

    fireEvent.click(screen.getByText('open-secondary'));
    expect(screen.getByTestId('dismissable')).toHaveTextContent('false,true');

    fireEvent.click(screen.getByText('close-secondary'));
    const state = viewState(capturedController);
    expect(state?.slotBindings.slot2).toBeUndefined();
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
      primaryChannel,
    );
    expect(screen.getByTestId('dismissable')).toHaveTextContent('false,false');
  });

  // Regression: `open(binding, { additive: true })` (cmd/ctrl-click on the channel list and search
  // results) opens beside the current channel. Without `additive` a same-kind open replaces the
  // occupied primary slot; with it the open must land in the free secondary slot.
  it('opens additively into the secondary slot without replacing the primary channel', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const secondaryChannel = makeChannel('messaging:secondary');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: primaryChannel.cid ?? undefined,
                kind: 'channel',
                source: primaryChannel,
              })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: secondaryChannel.cid ?? undefined,
                  kind: 'channel',
                  source: secondaryChannel,
                },
                { additive: true },
              )
            }
            type='button'
          >
            open-additive
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    fireEvent.click(screen.getByText('open-additive'));

    const state = viewState(capturedController);
    const slot1Binding = getChatViewEntityBinding(state?.slotBindings.slot1);
    const slot2Binding = getChatViewEntityBinding(state?.slotBindings.slot2);

    expect(slot1Binding?.source).toBe(primaryChannel);
    expect(slot2Binding?.source).toBe(secondaryChannel);
  });

  it('pushLayer stacks over the base binding and popLayer removes it', () => {
    const channel = makeChannel('messaging:layer-base');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channel.cid ?? undefined,
                kind: 'channel',
                source: channel,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot1', {
                key: 'u1',
                kind: 'userProfile',
                source: { userId: 'u1' },
              })
            }
            type='button'
          >
            push-layer
          </button>
          <button onClick={() => navigation.popLayer('slot1')} type='button'>
            pop-layer
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('push-layer'));

    const layered = viewState(capturedController);
    // Base binding is untouched; the profile lives in the layer stack on top of it.
    expect(getChatViewEntityBinding(layered?.slotBindings.slot1)?.kind).toBe('channel');
    expect(layered?.slotLayers?.slot1).toHaveLength(1);
    expect(getChatViewEntityBinding(layered?.slotLayers?.slot1?.[0])?.kind).toBe(
      'userProfile',
    );

    fireEvent.click(screen.getByText('pop-layer'));

    const popped = viewState(capturedController);
    expect(popped?.slotLayers?.slot1).toBeUndefined();
    expect(getChatViewEntityBinding(popped?.slotBindings.slot1)?.kind).toBe('channel');
  });

  it('close pops the top layer first and releases the base only when no layers remain', () => {
    const channel = makeChannel('messaging:layer-close');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channel.cid ?? undefined,
                kind: 'channel',
                source: channel,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.pushLayer('slot1', {
                key: 'u1',
                kind: 'userProfile',
                source: { userId: 'u1' },
              })
            }
            type='button'
          >
            push-layer
          </button>
          <button onClick={() => navigation.close('slot1')} type='button'>
            close
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('push-layer'));

    // First close: pops the layer, base channel stays bound.
    fireEvent.click(screen.getByText('close'));
    const afterFirstClose = viewState(capturedController);
    expect(afterFirstClose?.slotLayers?.slot1).toBeUndefined();
    expect(getChatViewEntityBinding(afterFirstClose?.slotBindings.slot1)?.kind).toBe(
      'channel',
    );

    // Second close: no layers left, so the base binding is released.
    fireEvent.click(screen.getByText('close'));
    expect(viewState(capturedController)?.slotBindings.slot1).toBeUndefined();
  });

  // Regression: `open(binding, { additive: true, layer: true })` stacks the binding as a layer over
  // the occupied secondary slot instead of evicting it, and does not release the channel's
  // dependent thread, so cmd/ctrl-clicking a channel beside an open reply thread covers the thread
  // without closing it.
  it('layers a channel over an open thread without releasing it', () => {
    const channelA = makeChannel('messaging:layer-primary');
    const channelB = makeChannel('messaging:layer-secondary');
    const thread = makeThread('thread-under-channel-layer');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channelA.cid ?? undefined,
                kind: 'channel',
                source: channelA,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
          <button
            onClick={() =>
              navigation.open(
                {
                  key: channelB.cid ?? undefined,
                  kind: 'channel',
                  source: channelB,
                },
                { additive: true, layer: true },
              )
            }
            type='button'
          >
            layer-channel
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('open-thread'));
    fireEvent.click(screen.getByText('layer-channel'));

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.kind).toBe('thread');
    expect(state?.slotLayers?.slot2).toHaveLength(1);
    const topLayer = getChatViewEntityBinding(state?.slotLayers?.slot2?.[0]);
    expect(topLayer?.kind).toBe('channel');
    expect(topLayer?.source).toBe(channelB);
    // The primary channel is untouched (dependent thread-release did not fire).
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(channelA);
  });

  it("opens channel and thread into the layout's slots in order", () => {
    const channel = makeChannel('messaging:expand-named');
    const thread = makeThread('thread-expand-named');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              navigation.open({
                key: channel.cid ?? undefined,
                kind: 'channel',
                source: channel,
              })
            }
            type='button'
          >
            open-channel
          </button>
          <button
            onClick={() =>
              navigation.open({
                key: thread.id ?? undefined,
                kind: 'thread',
                source: thread,
              })
            }
            type='button'
          >
            open-thread
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={[{ id: 'channels', slots: ['list', 'main', 'thread'] }]}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('open-thread'));

    const openThreadState = viewState(capturedController);
    expect(openThreadState?.availableSlots).toEqual(['list', 'main', 'thread']);
    expect(getChatViewEntityBinding(openThreadState?.slotBindings.list)?.kind).toBe(
      'channel',
    );
    expect(getChatViewEntityBinding(openThreadState?.slotBindings.main)?.kind).toBe(
      'thread',
    );
  });
});

describe('ChatView deriveWorkspaceNavigation', () => {
  it('lets the app override openChannel on the workspace navigation adapter', () => {
    const channel = makeChannel('messaging:derive');
    const customOpenChannel = vi.fn();
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;
      return (
        <button onClick={() => navigation.openChannel(channel)} type='button'>
          open-channel
        </button>
      );
    };

    renderWithProviders(
      <ChatView
        deriveWorkspaceNavigation={(base) => ({
          ...base,
          openChannel: customOpenChannel,
        })}
      >
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));

    // The app-provided openChannel ran instead of the adapter's default...
    expect(customOpenChannel).toHaveBeenCalledTimes(1);
    expect(customOpenChannel.mock.calls[0][0]).toBe(channel);
    // ...and since it did not delegate to the base, no slot was bound.
    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot1),
    ).toBeUndefined();
  });

  it('keeps every member the override leaves out, without spreading the base', () => {
    const channel = makeChannel('messaging:partial');
    const openThreadSpy = vi.fn();

    const Harness = () => {
      const navigation = useWorkspaceNavigation();
      return (
        <>
          <span data-testid='active'>
            {String(navigation.isChannelActive(channel.cid))}
          </span>
          <span data-testid='close-channel'>{typeof navigation.closeChannel}</span>
          <button onClick={() => navigation.openChannel(channel)} type='button'>
            open-channel
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView
        deriveWorkspaceNavigation={() => ({
          // An explicitly undefined member keeps the default too.
          closeChannel: undefined,
          // Only `openThread` is overridden; `openChannel`/`isChannelActive` stay the SDK's.
          openThread: openThreadSpy,
        })}
      >
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));

    expect(screen.getByTestId('active')).toHaveTextContent('true');
    expect(screen.getByTestId('close-channel')).toHaveTextContent('function');
  });

  it('lets the app decorate openChannel (e.g. inject options) while delegating to the base', () => {
    const channel = makeChannel('messaging:decorate');
    const seenOptions: unknown[] = [];
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;
      return (
        <button onClick={() => navigation.openChannel(channel)} type='button'>
          open-channel
        </button>
      );
    };

    renderWithProviders(
      <ChatView
        deriveWorkspaceNavigation={(base) => ({
          ...base,
          openChannel: (ch, options) => {
            seenOptions.push({ ...options, additive: true });
            base.openChannel(ch, { ...options, additive: true });
          },
        })}
      >
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));

    // The decorator ran and delegated to the base, so the channel was actually opened.
    expect(seenOptions).toEqual([{ additive: true }]);
    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot1)?.kind,
    ).toBe('channel');
  });
});

describe('stacked panels', () => {
  const channelBinding = (channel: StreamChannel) => ({
    key: channel.cid ?? undefined,
    kind: 'channel' as const,
    source: channel,
  });
  const threadBinding = (thread: StreamThread) => ({
    key: thread.id ?? undefined,
    kind: 'thread' as const,
    source: thread,
  });

  // The primary slot is the workspace's main panel: a thread's close there steps back one layer,
  // so the channel beneath stays, rather than emptying the panel.
  it("steps a thread's close back one layer in the primary slot", () => {
    const channel = makeChannel('messaging:primary-only');
    const thread = { channel, id: 'thread-over-primary' } as unknown as StreamThread;
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button onClick={() => navigation.open(channelBinding(channel))} type='button'>
            open-channel
          </button>
          <button
            onClick={() => navigation.open(threadBinding(thread), { layer: true })}
            type='button'
          >
            stack-thread
          </button>
          <button
            onClick={() => workspaceNavigation.closeThread(thread.id)}
            type='button'
          >
            close-thread
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-channel'));
    fireEvent.click(screen.getByText('stack-thread'));
    expect(viewState(capturedController)?.slotLayers?.slot1).toHaveLength(1);

    fireEvent.click(screen.getByText('close-thread'));

    const state = viewState(capturedController);
    expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(channel);
  });

  // `ThreadListItemUI` highlights from `isThreadActive`: a thread covered by a channel stacked over
  // it is not the active one until stepping back reveals it.
  it('reports a thread covered by a stacked channel as not active', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const besideChannel = makeChannel('messaging:beside');
    const thread = {
      channel: primaryChannel,
      id: 'reply-thread',
    } as unknown as StreamThread;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();

      return (
        <>
          <span data-testid='thread-active'>
            {String(workspaceNavigation.isThreadActive(thread.id))}
          </span>
          <button
            onClick={() => navigation.open(channelBinding(primaryChannel))}
            type='button'
          >
            open-primary
          </button>
          <button onClick={() => navigation.open(threadBinding(thread))} type='button'>
            open-thread
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(besideChannel), { additive: true })
            }
            type='button'
          >
            open-beside
          </button>
          <button
            onClick={() => workspaceNavigation.goBack(besideChannel.cid)}
            type='button'
          >
            go-back
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    fireEvent.click(screen.getByText('open-thread'));
    expect(screen.getByTestId('thread-active')).toHaveTextContent('true');

    fireEvent.click(screen.getByText('open-beside'));
    expect(screen.getByTestId('thread-active')).toHaveTextContent('false');

    fireEvent.click(screen.getByText('go-back'));
    expect(screen.getByTestId('thread-active')).toHaveTextContent('true');
  });

  // Replacing the primary channel closes only its own reply threads; a thread opened from the
  // channel beside it stays where it is.
  it('keeps a reply thread of another channel when the primary channel is replaced', () => {
    const primaryChannel = makeChannel('messaging:primary');
    const nextChannel = makeChannel('messaging:next');
    const besideChannel = makeChannel('messaging:beside');
    const besideThread = {
      channel: besideChannel,
      id: 'beside-thread',
    } as unknown as StreamThread;
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() => navigation.open(channelBinding(primaryChannel))}
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() =>
              navigation.open(channelBinding(besideChannel), { additive: true })
            }
            type='button'
          >
            open-beside
          </button>
          <button
            onClick={() => navigation.open(threadBinding(besideThread))}
            type='button'
          >
            open-beside-thread
          </button>
          <button
            onClick={() => navigation.open(channelBinding(nextChannel))}
            type='button'
          >
            open-next
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-primary'));
    fireEvent.click(screen.getByText('open-beside'));
    fireEvent.click(screen.getByText('open-beside-thread'));
    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotLayers?.slot2?.[0])
        ?.source,
    ).toBe(besideThread);

    fireEvent.click(screen.getByText('open-next'));

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(nextChannel);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
      besideChannel,
    );
    expect(getChatViewEntityBinding(state?.slotLayers?.slot2?.[0])?.source).toBe(
      besideThread,
    );
  });

  // A thread bound as another slot's base stays when the primary channel is replaced, whichever
  // channel it belongs to: slots are independent.
  it.each([['messaging:other'], ['messaging:primary']])(
    'keeps a thread slot base of %s when the primary channel is replaced',
    (threadCid) => {
      const primaryChannel = makeChannel('messaging:primary');
      const nextChannel = makeChannel('messaging:next');
      const thread = {
        channel:
          threadCid === primaryChannel.cid ? primaryChannel : makeChannel(threadCid),
        id: 'thread',
      } as unknown as StreamThread;
      let capturedController: LayoutController | undefined;

      const Harness = () => {
        const navigation = useChatViewNavigation();
        const { layoutController } = useChatViewContext();
        capturedController = layoutController;

        return (
          <>
            <button
              onClick={() => navigation.open(channelBinding(primaryChannel))}
              type='button'
            >
              open-primary
            </button>
            <button onClick={() => navigation.open(threadBinding(thread))} type='button'>
              open-thread
            </button>
            <button
              onClick={() => navigation.open(channelBinding(nextChannel))}
              type='button'
            >
              open-next
            </button>
          </>
        );
      };

      renderWithProviders(
        <ChatView layouts={twoSlotLayouts}>
          <Harness />
        </ChatView>,
      );

      fireEvent.click(screen.getByText('open-primary'));
      fireEvent.click(screen.getByText('open-thread'));
      expect(
        getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot2)
          ?.source,
      ).toBe(thread);

      fireEvent.click(screen.getByText('open-next'));

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
        nextChannel,
      );
      expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(thread);
    },
  );

  // The same channel can be open in both slots (the default duplicate policy allows it). The panel
  // a header renders in then decides which slot its back and close buttons act on.
  it('resolves a channel open in both slots by the panel asking', () => {
    const channel = makeChannel('messaging:twice');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const workspaceNavigation = useWorkspaceNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <span data-testid='dismissable'>
            {[undefined, 'slot1', 'slot2']
              .map((panel) =>
                workspaceNavigation.isChannelDismissable(channel.cid, panel),
              )
              .join(',')}
          </span>
          <button onClick={() => navigation.open(channelBinding(channel))} type='button'>
            open
          </button>
          <button
            onClick={() => navigation.open(channelBinding(channel), { slot: 'slot2' })}
            type='button'
          >
            open-again-beside
          </button>
          <button
            onClick={() =>
              workspaceNavigation.closeChannel(channel.cid, { panel: 'slot2' })
            }
            type='button'
          >
            close-beside
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open'));
    fireEvent.click(screen.getByText('open-again-beside'));
    const bothOpen = viewState(capturedController);
    expect(getChatViewEntityBinding(bothOpen?.slotBindings.slot1)?.source).toBe(channel);
    expect(getChatViewEntityBinding(bothOpen?.slotBindings.slot2)?.source).toBe(channel);
    // Looked up by cid alone, the first (primary) slot is found; the panel names the other one.
    expect(screen.getByTestId('dismissable')).toHaveTextContent('false,false,true');

    fireEvent.click(screen.getByText('close-beside'));

    const closed = viewState(capturedController);
    expect(getChatViewEntityBinding(closed?.slotBindings.slot1)?.source).toBe(channel);
    expect(closed?.slotBindings.slot2).toBeUndefined();
  });

  // `<Slot>` tells what it shows which panel it is in.
  it('provides its slot as the panel of what it renders', () => {
    const channel = makeChannel('messaging:in-slot');
    const PanelProbe = () => <span data-testid='panel'>{useWorkspacePanel()}</span>;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      return (
        <>
          <button
            onClick={() => navigation.open(channelBinding(channel), { slot: 'slot2' })}
            type='button'
          >
            open-beside
          </button>
          <Slot slot='slot2' />
        </>
      );
    };

    renderWithProviders(
      <ChatView
        layouts={twoSlotLayouts}
        slotRenderers={{ channel: () => <PanelProbe /> }}
      >
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('open-beside'));

    expect(screen.getByTestId('panel')).toHaveTextContent('slot2');
  });

  // Like `close`, `release` never removes a nav-rail list: its slot is hide-only.
  it('does not release a slot holding a list', () => {
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const navigation = useChatViewNavigation();
      const { layoutController } = useChatViewContext();
      capturedController = layoutController;

      return (
        <>
          <button
            onClick={() =>
              layoutController.bind(
                'slot1',
                createChatViewSlotBinding({
                  key: 'list',
                  kind: 'channelList',
                  source: {},
                }),
              )
            }
            type='button'
          >
            bind-list
          </button>
          <button onClick={() => navigation.release('slot1')} type='button'>
            release-list
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView>
        <Harness />
      </ChatView>,
    );

    fireEvent.click(screen.getByText('bind-list'));
    fireEvent.click(screen.getByText('release-list'));

    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot1)?.kind,
    ).toBe('channelList');
  });
});

describe('the navigation object', () => {
  const primaryChannel = makeChannel('messaging:primary');
  const profile = {
    key: 'user-1',
    kind: 'userProfile' as const,
    source: { userId: 'user-1' },
  };

  it('stays the same object across layout changes', () => {
    const seen: ReturnType<typeof useChatViewNavigation>[] = [];

    const Harness = () => {
      const navigation = useChatViewNavigation();
      // Re-renders on every layout change, so each one is seen.
      useLayoutViewState();
      seen.push(navigation);
      return (
        <button
          onClick={() =>
            navigation.open({
              key: primaryChannel.cid,
              kind: 'channel',
              source: primaryChannel,
            })
          }
          type='button'
        >
          open-primary
        </button>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );
    const rendersBefore = seen.length;
    fireEvent.click(screen.getByText('open-primary'));

    expect(seen.length).toBeGreaterThan(rendersBefore);
    expect(new Set(seen).size).toBe(1);
  });

  it('makes a declared slot available for an exclusive open into it', () => {
    let capturedController: LayoutController | undefined;
    let navigation: ReturnType<typeof useChatViewNavigation> | undefined;
    const Harness = () => {
      navigation = useChatViewNavigation();
      capturedController = useChatViewContext().layoutController;
      return null;
    };
    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );
    // The layout declares two slots and makes only the first available.
    act(() => {
      capturedController?.setSlotNames(['slot1', 'slot2']);
      capturedController?.setAvailableSlots(['slot1']);
    });
    expect(viewState(capturedController)?.availableSlots).toEqual(['slot1']);

    act(() => {
      navigation?.open(profile, { exclusive: true, slot: 'slot2' });
    });

    const state = viewState(capturedController);
    expect(state?.availableSlots).toEqual(['slot1', 'slot2']);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.key).toBe(profile.key);
  });

  it('opens beside content of another kind that shares the key', () => {
    let capturedController: LayoutController | undefined;
    let navigation: ReturnType<typeof useChatViewNavigation> | undefined;
    const Harness = () => {
      navigation = useChatViewNavigation();
      capturedController = useChatViewContext().layoutController;
      return null;
    };
    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );
    act(() => {
      navigation?.open({
        key: primaryChannel.cid,
        kind: 'channel',
        source: primaryChannel,
      });
      navigation?.open(
        { key: profile.key, kind: 'custom', source: {} },
        { slot: 'slot2' },
      );
    });

    let result: ReturnType<NonNullable<typeof navigation>['open']> | undefined;
    act(() => {
      result = navigation?.open(profile, { additive: true, slot: 'slot2' });
    });

    expect(result?.status).toBe('layered');
    const layers = viewState(capturedController)?.slotLayers?.slot2 ?? [];
    expect(getChatViewEntityBinding(layers[layers.length - 1])?.kind).toBe('userProfile');
  });

  it('ignores a requested slot the layout does not declare', () => {
    let capturedController: LayoutController | undefined;
    let navigation: ReturnType<typeof useChatViewNavigation> | undefined;
    const Harness = () => {
      navigation = useChatViewNavigation();
      capturedController = useChatViewContext().layoutController;
      return null;
    };
    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );

    act(() => {
      navigation?.open(profile, { exclusive: true, slot: 'elsewhere' });
    });

    const state = viewState(capturedController);
    expect(state?.availableSlots).not.toContain('elsewhere');
    expect(
      Object.values(state?.slotBindings ?? {}).map(
        (binding) => getChatViewEntityBinding(binding)?.key,
      ),
    ).toContain(profile.key);
  });

  it('resolves the slot of a thread in the view switched to just before', () => {
    const thread = makeThread('thread-1');
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const { open, openView } = useChatViewNavigation();
      capturedController = useChatViewContext().layoutController;
      return (
        <>
          <button
            onClick={() =>
              open({ key: primaryChannel.cid, kind: 'channel', source: primaryChannel })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() => {
              openView('threads');
              open({ key: thread.id, kind: 'thread', source: thread });
            }}
            type='button'
          >
            open-thread-in-threads-view
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView
        layouts={[
          { id: 'channels', slots: ['slot1', 'slot2'] },
          { id: 'threads', slots: ['slot1', 'slot2'] },
        ]}
      >
        <Harness />
      </ChatView>,
    );
    // The channels view's first slot is taken; the threads view is empty.
    fireEvent.click(screen.getByText('open-primary'));

    fireEvent.click(screen.getByText('open-thread-in-threads-view'));

    // The thread takes the threads view's first free slot, not the one free in the channels view.
    const state = capturedController?.state.getLatestValue();
    const threadsView = state && getLayoutViewState(state, 'threads');
    expect(state?.activeView).toBe('threads');
    expect(getChatViewEntityBinding(threadsView?.slotBindings.slot1)?.source).toBe(
      thread,
    );
  });

  it('acts on the latest layout in calls made one after another', () => {
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      // Destructured: the methods do not depend on being called on the object.
      const { close, open, pushLayer } = useChatViewNavigation();
      capturedController = useChatViewContext().layoutController;
      return (
        <>
          <button
            onClick={() =>
              open({ key: primaryChannel.cid, kind: 'channel', source: primaryChannel })
            }
            type='button'
          >
            open-primary
          </button>
          <button
            onClick={() => {
              pushLayer('slot1', profile);
              close('slot1');
            }}
            type='button'
          >
            push-and-close-profile
          </button>
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={twoSlotLayouts}>
        <Harness />
      </ChatView>,
    );
    fireEvent.click(screen.getByText('open-primary'));

    fireEvent.click(screen.getByText('push-and-close-profile'));

    // `close` pops the profile pushed just before it instead of releasing the channel beneath.
    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(
      primaryChannel,
    );
    expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
  });
});

// An exclusive open leaves the opened entity as the only content of its view, apart from the
// nav-rail list. The workspace navigation makes a list or search selection exclusive unless it opens
// beside the current content.
describe('exclusive opens', () => {
  const listChannel = makeChannel('messaging:primary');
  const besideChannel = makeChannel('messaging:beside');
  const otherChannel = makeChannel('messaging:other');
  const thread = makeThread('thread-1');
  const profile = {
    key: 'user-1',
    kind: 'userProfile' as const,
    source: { userId: 'user-1' },
  };
  const channelBinding = (channel: StreamChannel) => ({
    key: channel.cid,
    kind: 'channel' as const,
    source: channel,
  });
  let capturedController: LayoutController | undefined;
  let navigation: ReturnType<typeof useChatViewNavigation>;
  let workspaceNavigation: ReturnType<typeof useWorkspaceNavigation>;

  const Harness = () => {
    navigation = useChatViewNavigation();
    workspaceNavigation = useWorkspaceNavigation();
    capturedController = useChatViewContext().layoutController;
    return null;
  };

  // A list in `nav`, a channel in `slot1` with a profile over it, and a thread over another
  // channel in `slot2`.
  const renderFullLayout = () => {
    renderWithProviders(
      <ChatView layouts={[{ id: 'channels', slots: ['nav', 'slot1', 'slot2'] }]}>
        <Harness />
      </ChatView>,
    );
    act(() => {
      capturedController?.bind(
        'nav',
        createChatViewSlotBinding({ key: 'list', kind: 'channelList', source: {} }),
      );
      navigation.open(channelBinding(listChannel));
      navigation.open(channelBinding(besideChannel), { slot: 'slot2' });
      navigation.pushLayer('slot2', { key: thread.id, kind: 'thread', source: thread });
      navigation.pushLayer('slot1', profile);
    });
    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
      besideChannel,
    );
    expect(state?.slotLayers?.slot1).toHaveLength(1);
    expect(state?.slotLayers?.slot2).toHaveLength(1);
  };

  const expectOnly = (channel: StreamChannel) => {
    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(channel);
    expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
    expect(state?.slotBindings.slot2).toBeUndefined();
    expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    expect(getChatViewEntityBinding(state?.slotBindings.nav)?.kind).toBe('channelList');
  };

  const expectBesideKept = () => {
    expect(
      getChatViewEntityBinding(viewState(capturedController)?.slotBindings.slot2)?.source,
    ).toBe(besideChannel);
  };

  it('shows only the opened channel, keeping the list', () => {
    renderFullLayout();

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true });
    });

    expectOnly(otherChannel);
  });

  it('closes the rest when the channel shown is selected again', () => {
    renderFullLayout();

    act(() => {
      navigation.open(channelBinding(listChannel), { exclusive: true });
    });

    expectOnly(listChannel);
  });

  it('shows an entity of any kind alone in the primary slot', () => {
    renderFullLayout();

    act(() => {
      navigation.open(
        { key: 'details', kind: 'custom', source: { title: 'Details' } },
        { exclusive: true },
      );
    });

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.key).toBe('details');
    expect(state?.slotLayers?.slot1 ?? []).toHaveLength(0);
    expect(state?.slotBindings.slot2).toBeUndefined();
    expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    expect(getChatViewEntityBinding(state?.slotBindings.nav)?.kind).toBe('channelList');
  });

  it('releases custom content in another panel', () => {
    renderFullLayout();
    const details = { key: 'details', kind: 'custom' as const, source: {} };
    act(() => {
      navigation.release('slot2');
      navigation.open(details, { slot: 'slot2' });
    });
    expect(viewState(capturedController)?.slotBindings.slot2).toBeDefined();

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true });
    });

    expectOnly(otherChannel);
  });

  it('keeps custom content opened again under the same key', () => {
    renderFullLayout();
    const source = { title: 'Details' };
    act(() => {
      navigation.release('slot2');
      navigation.open({ key: 'details', kind: 'custom', source }, { slot: 'slot2' });
      navigation.open({ key: 'details', kind: 'custom', source }, { slot: 'slot2' });
    });

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(source);
    expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
  });

  it('puts a thread in the primary slot, not in the slot holding threads', () => {
    renderFullLayout();
    act(() => {
      navigation.release('slot2');
      navigation.open(
        { key: thread.id, kind: 'thread', source: thread },
        { slot: 'slot2' },
      );
    });
    const selected = makeThread('thread-2');

    act(() => {
      navigation.open(
        { key: selected.id, kind: 'thread', source: selected },
        { exclusive: true },
      );
    });

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(selected);
    expect(state?.slotBindings.slot2).toBeUndefined();
  });

  it('opens into `slot` when set, emptying the others', () => {
    renderFullLayout();

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true, slot: 'slot2' });
    });

    const state = viewState(capturedController);
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
      otherChannel,
    );
    expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
    expect(state?.slotBindings.slot1).toBeUndefined();
    expect(getChatViewEntityBinding(state?.slotBindings.nav)?.kind).toBe('channelList');
  });

  it('takes a new instance of the entity shown in place', () => {
    renderFullLayout();
    const reloaded = makeChannel('messaging:primary');

    act(() => {
      navigation.open(channelBinding(reloaded), { exclusive: true });
    });

    expectOnly(reloaded);
  });

  it('opens into the primary slot when the requested slot holds a persistent list', () => {
    renderFullLayout();

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true, slot: 'nav' });
    });

    expectOnly(otherChannel);
  });

  it('keeps a persistent list but closes what is stacked over it', () => {
    renderFullLayout();
    act(() => {
      navigation.pushLayer('nav', { key: 'details', kind: 'custom', source: {} });
    });

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true });
    });

    expectOnly(otherChannel);
    expect(viewState(capturedController)?.slotLayers?.nav ?? []).toHaveLength(0);
  });

  it('keeps available slots the layout order does not list when it adds one', () => {
    renderFullLayout();
    act(() => {
      capturedController?.setSlotNames(['slot1', 'slot2']);
      capturedController?.setAvailableSlots(['nav', 'slot1']);
    });

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true, slot: 'slot2' });
    });

    const state = viewState(capturedController);
    expect(state?.availableSlots).toEqual(['nav', 'slot1', 'slot2']);
    expect(getChatViewEntityBinding(state?.slotBindings.nav)?.kind).toBe('channelList');
    expect(getChatViewEntityBinding(state?.slotBindings.slot2)?.source).toBe(
      otherChannel,
    );
  });

  it('clears an occupied slot the layout has made unavailable', () => {
    renderFullLayout();
    act(() => {
      capturedController?.setAvailableSlots(['nav', 'slot1']);
    });

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true });
    });

    const state = viewState(capturedController);
    expect(state?.slotBindings.slot2).toBeUndefined();
    expect(state?.slotLayers?.slot2 ?? []).toHaveLength(0);
  });

  it('makes a declared slot available in the view it switches to', () => {
    renderWithProviders(
      <ChatView
        layouts={[
          { id: 'channels', slots: ['nav', 'slot1', 'slot2'] },
          { id: 'threads', slots: ['thread'] },
        ]}
      >
        <Harness />
      </ChatView>,
    );
    act(() => {
      navigation.openView('channels');
      capturedController?.setSlotNames(['nav', 'slot1', 'slot2']);
      capturedController?.setAvailableSlots(['nav', 'slot1']);
      navigation.openView('threads');
    });
    const threadsSlotsBefore = viewState(capturedController)?.availableSlots;

    act(() => {
      navigation.open(channelBinding(otherChannel), { exclusive: true, slot: 'slot2' });
    });

    const latest = capturedController?.state.getLatestValue();
    const channels = latest && getLayoutViewState(latest, 'channels');
    expect(latest?.activeView).toBe('channels');
    expect(channels?.availableSlots).toContain('slot2');
    expect(getChatViewEntityBinding(channels?.slotBindings.slot2)?.source).toBe(
      otherChannel,
    );
    expect(latest && getLayoutViewState(latest, 'threads').availableSlots).toEqual(
      threadsSlotsBefore,
    );
  });

  it('is ignored with additive', () => {
    renderFullLayout();

    act(() => {
      navigation.open(channelBinding(otherChannel), { additive: true, exclusive: true });
    });

    expectBesideKept();
  });

  describe('from the workspace navigation', () => {
    const clickEvent = {
      ctrlKey: false,
      metaKey: false,
    } as unknown as React.MouseEvent;

    it('shows a channel selected from a list alone', () => {
      renderFullLayout();

      act(() => {
        workspaceNavigation.openChannel(otherChannel, { event: clickEvent });
      });

      expectOnly(otherChannel);
    });

    it('shows a thread selected from a list alone', () => {
      const makeThreadInstance = (id: string) =>
        Object.assign(Object.create(StreamThreadClass.prototype), { id }) as StreamThread;
      const [first, second, selected] = ['thread-a', 'thread-b', 'thread-c'].map(
        makeThreadInstance,
      );
      const threadBinding = (target: StreamThread) => ({
        key: target.id,
        kind: 'thread' as const,
        source: target,
      });
      renderWithProviders(
        <ChatView layouts={[{ id: 'threads', slots: ['nav', 'slot1', 'slot2'] }]}>
          <Harness />
        </ChatView>,
      );
      act(() => {
        navigation.openView('threads');
        capturedController?.bind(
          'nav',
          createChatViewSlotBinding({ key: 'list', kind: 'threadList', source: {} }),
        );
        navigation.open(threadBinding(first));
        navigation.open(threadBinding(second), { slot: 'slot2' });
      });
      expect(viewState(capturedController)?.slotBindings.slot2).toBeDefined();

      act(() => {
        workspaceNavigation.openThread(selected, { event: clickEvent });
      });

      const state = viewState(capturedController);
      expect(getChatViewEntityBinding(state?.slotBindings.slot1)?.source).toBe(selected);
      expect(state?.slotBindings.slot2).toBeUndefined();
      expect(getChatViewEntityBinding(state?.slotBindings.nav)?.kind).toBe('threadList');
    });

    it('keeps the other panels for a selection opened beside', () => {
      renderFullLayout();

      act(() => {
        workspaceNavigation.openChannel(otherChannel, {
          additive: true,
          event: clickEvent,
        });
      });

      expectBesideKept();
    });

    it('keeps the other panels for an open without an event', () => {
      renderFullLayout();

      act(() => {
        workspaceNavigation.openChannel(otherChannel);
      });

      expectBesideKept();
    });

    it('keeps the other panels for a selection opened as a layer', () => {
      renderFullLayout();

      act(() => {
        workspaceNavigation.openChannel(otherChannel, {
          event: clickEvent,
          layer: true,
        });
      });

      expectBesideKept();
    });

    it('keeps the other panels when the caller passes exclusive: false', () => {
      renderFullLayout();

      act(() => {
        workspaceNavigation.openChannel(otherChannel, {
          event: clickEvent,
          exclusive: false,
        });
      });

      expectBesideKept();
    });
  });
});

describe('slot history of channel list selections', () => {
  it('caps the primary slot history at 50 entries while switching channels', () => {
    const channels = [makeChannel('messaging:first'), makeChannel('messaging:second')];
    let capturedController: LayoutController | undefined;

    const Harness = () => {
      const workspaceNavigation = useWorkspaceNavigation();
      capturedController = useChatViewContext().layoutController;

      return (
        <>
          {channels.map((channel) => (
            <button
              key={channel.cid}
              onClick={(event) => workspaceNavigation.openChannel(channel, { event })}
              type='button'
            >
              {channel.cid}
            </button>
          ))}
        </>
      );
    };

    renderWithProviders(
      <ChatView layouts={[{ id: 'channels', slots: ['channel', 'thread'] }]}>
        <Harness />
      </ChatView>,
    );
    Array.from({ length: 60 }, (_, index) =>
      fireEvent.click(screen.getByText(channels[index % 2].cid)),
    );
    const { slotBindings, slotHistory } = viewState(capturedController)!;

    expect(getChatViewEntityBinding(slotBindings.channel)?.source).toBe(channels[1]);
    expect(slotHistory.channel).toHaveLength(50);
  });
});

describe('panels shown by the workspace navigation', () => {
  const layouts = [
    { id: 'channels' as const, slots: ['main', 'side'] },
    { id: 'threads' as const, slots: ['main'] },
  ];
  const SlotHeader = () => (
    <>
      <WorkspaceNavigationBackButton />
      <WorkspaceNavigationCloseButton />
    </>
  );
  const ChannelPanel = () => {
    const { channel } = useChannelInstanceContext();
    return (
      <div data-testid='channel-panel'>
        {channel?.cid}
        <SlotHeader />
      </div>
    );
  };
  const ThreadPanel = () => (
    <div data-testid='thread-panel'>
      {useThreadContext()?.id}
      <SlotHeader />
    </div>
  );

  const channelBindingOf = (channel: StreamChannel) => ({
    key: channel.cid,
    kind: 'channel' as const,
    source: channel,
  });
  const threadBindingOf = (thread: StreamThread) => ({
    key: thread.id,
    kind: 'thread' as const,
    source: thread,
  });

  const renderWorkspace = async (view: React.ReactNode = null) => {
    const {
      channels: [channelA, channelB, channelC],
      client,
    } = await initClientWithChannels({
      channelsData: ['a', 'b', 'c'].map((id) =>
        generateChannel({ channel: { id, type: 'messaging' } }),
      ),
    });
    const [threadOne, threadTwo] = ['thread-1', 'thread-2'].map((id) =>
      client.threads.ensure({
        channel: channelA,
        parentMessage: generateMessage({ cid: channelA.cid, id }),
      }),
    );

    let layoutController: LayoutController | undefined;
    let navigation: ReturnType<typeof useChatViewNavigation> | undefined;
    let workspace: WorkspaceNavigation | undefined;
    const Harness = () => {
      layoutController = useChatViewContext().layoutController;
      navigation = useChatViewNavigation();
      workspace = useWorkspaceNavigation();
      return null;
    };
    const renderView = (content: React.ReactNode) => (
      <Chat client={client}>
        <ChatView
          layouts={layouts}
          slotRenderers={{
            channel: ({ source }) => (
              <Channel channel={source}>
                <ChannelPanel />
              </Channel>
            ),
            thread: ({ source }) => (
              <Thread thread={source}>
                <ThreadPanel />
              </Thread>
            ),
          }}
          views={{ channels: content }}
        >
          <Harness />
        </ChatView>
      </Chat>
    );
    const { rerender } = render(renderView(view));

    const getNavigation = () => navigation!;
    const getWorkspace = () => workspace!;
    act(() => getWorkspace().openChannel(channelA));

    return {
      channelA,
      channelB,
      channelC,
      getNavigation,
      getWorkspace,
      rerenderView: (content: React.ReactNode) => rerender(renderView(content)),
      slotKeys: (slot: string) => {
        const state = viewState(layoutController);
        return [state?.slotBindings[slot], ...(state?.slotLayers?.[slot] ?? [])].map(
          (binding) => getChatViewEntityBinding(binding)?.key,
        );
      },
      threadOne,
      threadTwo,
    };
  };

  describe('closing by id', () => {
    it.each([[undefined], ['side']])(
      'keeps the open thread when no panel shows the given id (panel: %s)',
      async (panel) => {
        const { getWorkspace, slotKeys, threadOne } = await renderWorkspace();
        act(() => getWorkspace().openThread(threadOne));

        act(() => getWorkspace().closeThread('missing', { panel }));

        expect(slotKeys('side')).toEqual([threadOne.id]);
      },
    );

    it('keeps the thread opened after the one a late closeThread names', async () => {
      const { getWorkspace, slotKeys, threadOne, threadTwo } = await renderWorkspace();
      act(() => getWorkspace().openThread(threadOne));
      const { closeThread } = getWorkspace();
      act(() => closeThread(threadOne.id));
      act(() => getWorkspace().openThread(threadTwo));

      act(() => closeThread(threadOne.id));

      expect(slotKeys('side')).toEqual([threadTwo.id]);
    });

    it('keeps the channel opened after the one a late closeChannel names', async () => {
      const { channelB, channelC, getWorkspace, slotKeys } = await renderWorkspace();
      act(() => getWorkspace().openChannel(channelB, { additive: true }));
      const { closeChannel } = getWorkspace();
      act(() => closeChannel(channelB.cid));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));

      act(() => closeChannel(channelB.cid));

      expect(slotKeys('side')).toEqual([channelC.cid]);
    });

    it('keeps the thread in main after a repeated close of its side panel', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(
          <>
            <Slot slot='main' />
            <Slot slot='side' />
          </>,
        );
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));
      const { closeThread } = getWorkspace();
      act(() => closeThread(threadOne.id, { panel: 'side' }));

      act(() => closeThread(threadOne.id, { panel: 'side' }));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid, threadOne.id]);
    });

    it('keeps the channel in main after a repeated close of its side panel', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys } = await renderWorkspace();
      act(() => getNavigation().pushLayer('side', channelBindingOf(channelA)));
      const { closeChannel } = getWorkspace();
      act(() => closeChannel(channelA.cid, { panel: 'side' }));

      act(() => closeChannel(channelA.cid, { panel: 'side' }));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
    });

    it('closes a thread opened after the navigation was read', async () => {
      const { getWorkspace, slotKeys, threadOne } = await renderWorkspace();
      const { closeThread, openThread } = getWorkspace();
      act(() => openThread(threadOne));

      act(() => closeThread(threadOne.id));

      expect(slotKeys('side')).toEqual([undefined]);
    });

    it.each(['main', 'side'])(
      'keeps a thread covered in %s and the channel covering it',
      async (slot) => {
        const { channelC, getNavigation, getWorkspace, slotKeys, threadOne } =
          await renderWorkspace(<Slot slot={slot} />);
        act(() => {
          getNavigation().open(threadBindingOf(threadOne), { slot });
        });
        act(() => getNavigation().pushLayer(slot, channelBindingOf(channelC)));

        act(() => getWorkspace().closeThread(threadOne.id));

        expect(slotKeys(slot)).toEqual([threadOne.id, channelC.cid]);
      },
    );

    it('closes the first panel holding a thread without an id', async () => {
      const { channelA, getWorkspace, slotKeys, threadOne } = await renderWorkspace();
      act(() => getWorkspace().openThread(threadOne));

      act(() => getWorkspace().closeThread());

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
    });

    it('closes the panel holding a thread before one stacked in main without an id', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys, threadOne, threadTwo } =
        await renderWorkspace();
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadTwo)));

      act(() => getWorkspace().closeThread());

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid, threadTwo.id]);
    });

    it('steps back from a thread stacked in main without an id', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(<Slot slot='main' />);
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));

      act(() => getWorkspace().closeThread());

      expect(slotKeys('main')).toEqual([channelA.cid]);
    });

    it('steps back in the main panel when a list holds the first slot', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(<Slot slot='side' />);
      act(() => getNavigation().release('main'));
      act(() => {
        getNavigation().open({ kind: 'channelList', source: {} }, { slot: 'main' });
      });
      act(() => {
        getNavigation().open(channelBindingOf(channelA), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('side', threadBindingOf(threadOne)));

      act(() => getWorkspace().closeThread(threadOne.id));

      expect(slotKeys('side')).toEqual([channelA.cid]);
    });

    it('closes the panel holding the thread before the one it is stacked in', async () => {
      const { channelA, getNavigation, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(
          <>
            <Slot slot='main' />
            <Slot slot='side' />
          </>,
        );
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));

      act(() => getWorkspace().closeThread(threadOne.id));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid, threadOne.id]);
    });

    it('closes a channel shown in another panel than the given one', async () => {
      const { channelA, channelB, getWorkspace, slotKeys } = await renderWorkspace();
      act(() => getWorkspace().openChannel(channelB, { additive: true }));

      act(() => getWorkspace().closeChannel(channelB.cid, { panel: 'main' }));

      expect(slotKeys('main')).toEqual([channelA.cid]);
      expect(slotKeys('side')).toEqual([undefined]);
    });

    it('closes a thread opened without a binding key', async () => {
      const { getNavigation, threadOne } = await renderWorkspace(
        <ThreadSlot slot='side'>
          <ThreadPanel />
        </ThreadSlot>,
      );
      act(() => {
        getNavigation().open({ kind: 'thread', source: threadOne });
      });
      expect(screen.getByTestId('thread-panel')).toHaveTextContent('thread-1');

      fireEvent.click(screen.getByTestId('close-thread-button'));

      expect(screen.queryByTestId('thread-panel')).not.toBeInTheDocument();
    });
  });

  describe('with the same content in two Slots', () => {
    const twoSlots = (
      <>
        <div data-testid='main-panel'>
          <Slot slot='main' />
        </div>
        <div data-testid='side-panel'>
          <Slot slot='side' />
        </div>
      </>
    );

    it('closes the stacked thread whose close button is clicked', async () => {
      const { channelA, getNavigation, slotKeys, threadOne } =
        await renderWorkspace(twoSlots);
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));

      fireEvent.click(
        within(screen.getByTestId('main-panel')).getByTestId('close-thread-button'),
      );

      expect(slotKeys('main')).toEqual([channelA.cid]);
      expect(slotKeys('side')).toEqual([threadOne.id]);
    });

    it('goes back in the panel whose back button is clicked', async () => {
      const { channelA, channelB, channelC, getNavigation, slotKeys } =
        await renderWorkspace(twoSlots);
      act(() => {
        getNavigation().open(channelBindingOf(channelC), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelB)));
      act(() => getNavigation().pushLayer('side', channelBindingOf(channelB)));

      fireEvent.click(
        within(screen.getByTestId('side-panel')).getByTestId(
          'channel-header-back-button',
        ),
      );

      expect(slotKeys('side')).toEqual([channelC.cid]);
      expect(slotKeys('main')).toEqual([channelA.cid, channelB.cid]);
    });
  });

  describe('in a panel the app draws itself', () => {
    const FirstThread = () => {
      const thread = useSlotThread({ slot: 'side' });
      return thread ? (
        <Thread thread={thread}>
          <ThreadPanel />
        </Thread>
      ) : null;
    };
    const EveryThread = () => (
      <>
        {useSlotThreads().map(({ slot, thread }) => (
          <Thread key={slot} thread={thread}>
            <ThreadPanel />
          </Thread>
        ))}
      </>
    );

    it.each([
      ['useSlotThread', <FirstThread key='first' />],
      ['useSlotThreads', <EveryThread key='every' />],
    ])('closes a thread drawn with %s under a channel', async (_, view) => {
      const { channelA, channelC, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(view);
      act(() => getWorkspace().openThread(threadOne));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));
      expect(slotKeys('side')).toEqual([threadOne.id, channelC.cid]);
      expect(screen.getByTestId('thread-panel')).toHaveTextContent('thread-1');

      fireEvent.click(screen.getByTestId('close-thread-button'));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
      expect(screen.queryByTestId('thread-panel')).not.toBeInTheDocument();
    });

    it('closes it rather than the same thread stacked in a Slot', async () => {
      const { channelA, channelC, getNavigation, slotKeys, threadOne } =
        await renderWorkspace(
          <>
            <Slot slot='main' />
            <div data-testid='app-panel'>
              <FirstThread />
            </div>
          </>,
        );
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('side', channelBindingOf(channelC)));
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));

      fireEvent.click(
        within(screen.getByTestId('app-panel')).getByTestId('close-thread-button'),
      );

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid, threadOne.id]);
    });
  });

  describe('with layers the app draws over a slot component', () => {
    const TopThread = () => {
      const thread = useSlotTopLayerEntity({ kind: 'thread', slot: 'main' });
      return thread ? (
        <WorkspacePanelProvider panel='main'>
          <Thread thread={thread}>
            <ThreadPanel />
          </Thread>
        </WorkspacePanelProvider>
      ) : null;
    };

    it.each(['thread-header-back-button', 'close-thread-button'])(
      'steps back from the layer with its %s',
      async (button) => {
        const { channelA, getNavigation, getWorkspace, slotKeys, threadOne } =
          await renderWorkspace(
            <>
              <ChannelSlot slot='main' />
              <TopThread />
            </>,
          );
        act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));
        expect(getWorkspace().isThreadActive(threadOne.id)).toBe(true);

        fireEvent.click(screen.getByTestId(button));

        expect(slotKeys('main')).toEqual([channelA.cid]);
        expect(getWorkspace().isChannelActive(channelA.cid)).toBe(true);
      },
    );

    it('closes the thread ThreadSlot still shows beside the layer', async () => {
      const Details = () => {
        const details = useSlotTopLayerEntity({ kind: 'custom', slot: 'side' });
        return details ? <aside /> : null;
      };
      const { getNavigation, getWorkspace, slotKeys, threadOne } = await renderWorkspace(
        <>
          <ThreadSlot slot='side'>
            <ThreadPanel />
          </ThreadSlot>
          <Details />
        </>,
      );
      act(() => getWorkspace().openThread(threadOne));
      act(() =>
        getNavigation().pushLayer('side', { key: 'details', kind: 'custom', source: {} }),
      );

      fireEvent.click(screen.getByTestId('close-thread-button'));

      expect(slotKeys('side')).toEqual([undefined]);
    });

    it('keeps the thread a Slot covers when the app also reads the layer', async () => {
      const Reader = () => {
        useSlotTopLayerEntity({ kind: 'channel', slot: 'side' });
        return null;
      };
      const { channelC, getNavigation, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(
          <>
            <Slot slot='side' />
            <Reader />
          </>,
        );
      act(() => getWorkspace().openThread(threadOne));
      act(() => getNavigation().pushLayer('side', channelBindingOf(channelC)));

      act(() => getWorkspace().closeThread(threadOne.id));

      expect(slotKeys('side')).toEqual([threadOne.id, channelC.cid]);
    });

    it('does not count a layer read from a view that is not shown', async () => {
      const Reader = () => {
        useSlotTopLayerEntity({ kind: 'channel', slot: 'main', view: 'threads' });
        return null;
      };
      const { channelA, channelC, getNavigation, getWorkspace, slotKeys } =
        await renderWorkspace(
          <>
            <ChannelSlot slot='main' />
            <Reader />
          </>,
        );
      act(() => getNavigation().openView('threads'));
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelC)));
      act(() => getNavigation().openView('channels'));
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelC)));

      expect(slotKeys('main')).toEqual([channelA.cid, channelC.cid]);
      expect(getWorkspace().isChannelActive(channelA.cid)).toBe(true);
    });
  });

  describe('in a slot component without a slot prop', () => {
    it('closes the slot the ThreadSlot draws, not the same thread stacked in main', async () => {
      const { channelA, getNavigation, slotKeys, threadOne } = await renderWorkspace(
        <>
          <Slot slot='main' />
          <div data-testid='side-panel'>
            <ThreadSlot>
              <ThreadPanel />
            </ThreadSlot>
          </div>
        </>,
      );
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', threadBindingOf(threadOne)));
      const sidePanel = within(screen.getByTestId('side-panel'));
      expect(
        sidePanel.queryByTestId('thread-header-back-button'),
      ).not.toBeInTheDocument();

      fireEvent.click(sidePanel.getByTestId('close-thread-button'));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid, threadOne.id]);
    });

    it('reports the thread the ThreadSlot shows as active, not the channel over it', async () => {
      const { channelC, getWorkspace, threadOne } = await renderWorkspace(
        <ThreadSlot>
          <ThreadPanel />
        </ThreadSlot>,
      );
      act(() => getWorkspace().openThread(threadOne));

      act(() => getWorkspace().openChannel(channelC, { additive: true }));

      expect(getWorkspace().isThreadActive(threadOne.id)).toBe(true);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(false);
    });

    it('closes the slot the ChannelSlot draws, not the same channel stacked in main', async () => {
      const { channelB, getNavigation, slotKeys, threadOne } = await renderWorkspace(
        <>
          <Slot slot='main' />
          <div data-testid='side-panel'>
            <ChannelSlot>
              <ChannelPanel />
            </ChannelSlot>
          </div>
        </>,
      );
      act(() => {
        getNavigation().open(threadBindingOf(threadOne), { slot: 'main' });
      });
      act(() => {
        getNavigation().open(channelBindingOf(channelB), { slot: 'side' });
      });
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelB)));

      fireEvent.click(
        within(screen.getByTestId('side-panel')).getByTestId('close-channel-button'),
      );

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([threadOne.id, channelB.cid]);
    });
  });

  describe('in a Slot with a second ChannelSlot for the same slot', () => {
    const renderStackedThread = async () => {
      const workspace = await renderWorkspace(
        <>
          <Slot slot='main' />
          <ChannelSlot slot='main'>
            <aside />
          </ChannelSlot>
        </>,
      );
      act(() =>
        workspace.getNavigation().pushLayer('main', threadBindingOf(workspace.threadOne)),
      );
      return workspace;
    };

    it.each(['thread-header-back-button', 'close-thread-button'])(
      'steps back from the stacked thread with its %s',
      async (button) => {
        const { channelA, getWorkspace, slotKeys, threadOne } =
          await renderStackedThread();
        expect(getWorkspace().isThreadActive(threadOne.id)).toBe(true);
        expect(getWorkspace().isChannelActive(channelA.cid)).toBe(false);

        fireEvent.click(screen.getByTestId(button));

        expect(slotKeys('main')).toEqual([channelA.cid]);
        expect(getWorkspace().isChannelActive(channelA.cid)).toBe(true);
      },
    );

    it('shows the base again once the Slot unmounts', async () => {
      const { channelA, getWorkspace, rerenderView, threadOne } =
        await renderStackedThread();

      rerenderView(
        <ChannelSlot slot='main'>
          <aside />
        </ChannelSlot>,
      );

      expect(getWorkspace().isThreadActive(threadOne.id)).toBe(false);
      expect(getWorkspace().isChannelActive(channelA.cid)).toBe(true);
    });
  });

  describe('in a ChannelSlot or ThreadSlot without a Slot around it', () => {
    const bareChannelSlot = (
      <ChannelSlot slot='side'>
        <ChannelPanel />
      </ChannelSlot>
    );
    const bareThreadSlot = (
      <ThreadSlot slot='side'>
        <ThreadPanel />
      </ThreadSlot>
    );

    const openBesideEachOther = async (view: React.ReactNode) => {
      const workspace = await renderWorkspace(view);
      const { channelB, channelC, getWorkspace } = workspace;
      act(() => getWorkspace().openChannel(channelB, { additive: true }));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));
      return workspace;
    };

    it('reports the channel ChannelSlot shows as active and closes its whole slot', async () => {
      const { channelA, channelB, channelC, getWorkspace, slotKeys } =
        await openBesideEachOther(bareChannelSlot);

      expect(slotKeys('side')).toEqual([channelB.cid, channelC.cid]);
      expect(screen.getByTestId('channel-panel')).toHaveTextContent(channelB.cid);
      expect(getWorkspace().isChannelActive(channelB.cid)).toBe(true);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(false);
      expect(screen.queryByTestId('channel-header-back-button')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('close-channel-button'));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
      expect(screen.queryByTestId('channel-panel')).not.toBeInTheDocument();
    });

    it('reports the thread ThreadSlot shows as active, not the channel over it', async () => {
      const { channelC, getWorkspace, threadOne } = await renderWorkspace(bareThreadSlot);
      act(() => getWorkspace().openThread(threadOne));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));

      expect(screen.getByTestId('thread-panel')).toHaveTextContent('thread-1');
      expect(getWorkspace().isThreadActive(threadOne.id)).toBe(true);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(false);
      expect(screen.queryByTestId('thread-header-back-button')).not.toBeInTheDocument();
    });

    it('closes the covered thread ThreadSlot shows with its close button', async () => {
      const { channelA, channelC, getWorkspace, slotKeys, threadOne } =
        await renderWorkspace(bareThreadSlot);
      act(() => getWorkspace().openThread(threadOne));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));

      fireEvent.click(screen.getByTestId('close-thread-button'));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
      expect(screen.queryByTestId('thread-panel')).not.toBeInTheDocument();
    });

    it('resolves the slot of a ChannelSlot without a slot prop', async () => {
      const { channelA, channelC, getNavigation, getWorkspace } = await renderWorkspace(
        <ChannelSlot>
          <ChannelPanel />
        </ChannelSlot>,
      );
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelC)));

      expect(getWorkspace().isChannelActive(channelA.cid)).toBe(true);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(false);
    });

    it('empties the main panel with the layer it does not show', async () => {
      const { channelA, channelC, getNavigation, getWorkspace, slotKeys } =
        await renderWorkspace(
          <ChannelSlot slot='main'>
            <ChannelPanel />
          </ChannelSlot>,
        );
      act(() => getNavigation().pushLayer('main', channelBindingOf(channelC)));
      expect(screen.getByTestId('channel-panel')).toHaveTextContent(channelA.cid);

      act(() => getWorkspace().closeChannel(channelA.cid));

      expect(slotKeys('main')).toEqual([undefined]);
    });

    it('does not step back over a layer it does not show', async () => {
      const { channelB, getNavigation, getWorkspace, slotKeys } =
        await renderWorkspace(bareChannelSlot);
      act(() => getWorkspace().openChannel(channelB, { additive: true }));
      act(() => getNavigation().pushLayer('side', channelBindingOf(channelB)));

      act(() => getWorkspace().goBack(channelB.cid));

      expect(getWorkspace().canGoBack(channelB.cid)).toBe(false);
      expect(slotKeys('side')).toEqual([channelB.cid, channelB.cid]);
    });

    it('keeps showing the base when one of two ChannelSlots of a slot unmounts', async () => {
      const [first, second] = ['first', 'second'].map((key) => (
        <ChannelSlot key={key} slot='side' />
      ));
      const { channelB, channelC, getWorkspace, rerenderView } = await renderWorkspace([
        first,
        second,
      ]);
      act(() => getWorkspace().openChannel(channelB, { additive: true }));
      act(() => getWorkspace().openChannel(channelC, { additive: true }));

      rerenderView([first]);

      expect(getWorkspace().isChannelActive(channelB.cid)).toBe(true);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(false);
    });

    it('shows the layers once a Slot wraps the ChannelSlot', async () => {
      const { channelB, channelC, getWorkspace, rerenderView, slotKeys } =
        await openBesideEachOther(bareChannelSlot);

      rerenderView(<Slot slot='side'>{bareChannelSlot}</Slot>);

      expect(slotKeys('side')).toEqual([channelB.cid, channelC.cid]);
      expect(getWorkspace().isChannelActive(channelB.cid)).toBe(false);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(true);
    });

    it('keeps the layers, back and close buttons inside a Slot', async () => {
      const { channelA, channelB, channelC, getWorkspace, slotKeys } =
        await openBesideEachOther(<Slot slot='side'>{bareChannelSlot}</Slot>);
      const [covered, shown] = screen.getAllByTestId('channel-panel');

      expect(covered).not.toBeVisible();
      expect(shown).toHaveTextContent(channelC.cid);
      expect(getWorkspace().isChannelActive(channelB.cid)).toBe(false);
      expect(getWorkspace().isChannelActive(channelC.cid)).toBe(true);
      expect(within(shown).getByTestId('close-channel-button')).toBeInTheDocument();

      fireEvent.click(within(shown).getByTestId('channel-header-back-button'));

      expect(slotKeys('side')).toEqual([channelB.cid]);
      expect(getWorkspace().isChannelActive(channelB.cid)).toBe(true);

      fireEvent.click(screen.getByTestId('close-channel-button'));

      expect(slotKeys('side')).toEqual([undefined]);
      expect(slotKeys('main')).toEqual([channelA.cid]);
    });
  });
});
