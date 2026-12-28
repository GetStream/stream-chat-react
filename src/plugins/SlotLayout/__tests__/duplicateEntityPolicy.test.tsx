import { StateStore } from '@stream-io/state-store';
import { act, render } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';

import { ChatView, useChatViewContext } from '../ChatView';
import { useChatViewNavigation } from '../ChatViewNavigationContext';
import { createChatViewSlotBinding, getChatViewEntityBinding } from '../slotBinding';
import { getLayoutViewState } from '../hooks';
import { useWorkspaceNavigation } from '../../../context/WorkspaceNavigationContext';
import { ChatProvider } from '../../../context/ChatContext';
import { TranslationProvider } from '../../../context/TranslationContext';
import { mockT } from '../../../mock-builders/translator';

import type { Channel as StreamChannel, Thread as StreamThread } from 'stream-chat';
import type { ChatViewProps } from '../ChatView';
import type { ChatViewNavigation } from '../ChatViewNavigationContext';
import type { ChatViewEntityBinding } from '../slotBinding';
import type { WorkspaceNavigation } from '../../../context/WorkspaceNavigationContext';
import type { ChatContextValue } from '../../../context/ChatContext';
import type { TranslationContextValue } from '../../../context/TranslationContext';
import type {
  LayoutController,
  ResolveDuplicateEntity,
} from '../layoutController/layoutControllerTypes';

const channelA = fromPartial<StreamChannel>({ cid: 'messaging:a' });
const channelB = fromPartial<StreamChannel>({ cid: 'messaging:b' });
const channelC = fromPartial<StreamChannel>({ cid: 'messaging:c' });
const threadOfA = fromPartial<StreamThread>({ channel: channelA, id: 'thread-a' });

const channelBinding = (source: StreamChannel): ChatViewEntityBinding => ({
  key: source.cid,
  kind: 'channel',
  source,
});
const threadBinding: ChatViewEntityBinding = {
  key: threadOfA.id,
  kind: 'thread',
  source: threadOfA,
};
const listBinding: ChatViewEntityBinding = {
  key: 'list',
  kind: 'channelList',
  source: {},
};

const rejected = { reason: 'duplicate-binding', status: 'rejected' };

const layouts: ChatViewProps['layouts'] = [
  { id: 'channels', slots: ['main', 'side', 'extra'] },
  { id: 'threads', slots: ['threads-main'] },
];

let controller: LayoutController;
let navigation: ChatViewNavigation;
let workspaceNavigation: WorkspaceNavigation;

const Harness = () => {
  controller = useChatViewContext().layoutController;
  navigation = useChatViewNavigation();
  workspaceNavigation = useWorkspaceNavigation();
  return null;
};

const renderChatView = (props: Partial<ChatViewProps>) =>
  render(
    <ChatProvider
      value={fromPartial<ChatContextValue>({
        client: { threads: { state: new StateStore({ unreadThreadCount: 0 }) } },
        theme: 'str-chat__theme-light',
      })}
    >
      <TranslationProvider
        value={fromPartial<TranslationContextValue>({ t: mockT, userLanguage: 'en' })}
      >
        <ChatView layouts={layouts} {...props}>
          <Harness />
        </ChatView>
      </TranslationProvider>
    </ChatProvider>,
  );

const open = (...args: Parameters<ChatViewNavigation['open']>) => {
  let result: ReturnType<ChatViewNavigation['open']> | undefined;
  act(() => {
    result = navigation.open(...args);
  });
  return result;
};

const keysIn = (slot: string) => {
  const { slotBindings, slotLayers } = getLayoutViewState(
    controller.state.getLatestValue(),
    'channels',
  );
  return [slotBindings[slot], ...(slotLayers?.[slot] ?? [])].map(
    (binding) => getChatViewEntityBinding(binding)?.key,
  );
};

const activeView = () => controller.state.getLatestValue().activeView;

const openAWithBBeside = () => {
  open(channelBinding(channelA), { slot: 'main' });
  open(channelBinding(channelB), { slot: 'side' });
};

const expectRejectedWithoutChanges = (
  ...args: Parameters<ChatViewNavigation['open']>
) => {
  const before = controller.state.getLatestValue();
  expect(open(...args)).toEqual(rejected);
  expect(controller.state.getLatestValue()).toBe(before);
};

describe('an open the duplicate policy rejects', () => {
  const resolveReject: ResolveDuplicateEntity = () => 'reject';

  describe.each([
    ['duplicateEntityPolicy', { duplicateEntityPolicy: 'reject' as const }],
    ['resolveDuplicateEntity', { resolveDuplicateEntity: resolveReject }],
  ])('by %s', (_, props) => {
    it('does not switch the view', () => {
      renderChatView(props);
      openAWithBBeside();
      act(() => controller.setActiveView('threads'));

      expectRejectedWithoutChanges(channelBinding(channelB));

      expect(activeView()).toBe('threads');
    });

    it('keeps the threads stacked over the channel it would have replaced', () => {
      renderChatView(props);
      openAWithBBeside();
      act(() => navigation.pushLayer('main', threadBinding));

      expectRejectedWithoutChanges(channelBinding(channelB));

      expect(keysIn('main')).toEqual([channelA.cid, threadOfA.id]);
    });

    it('keeps the thread it would have replaced', () => {
      renderChatView(props);
      open(threadBinding, { slot: 'main' });
      open(channelBinding(channelB), { slot: 'side' });

      expectRejectedWithoutChanges(channelBinding(channelB), { slot: 'main' });

      expect(keysIn('main')).toEqual([threadOfA.id]);
    });

    it('does not make the slot it would have opened into available', () => {
      renderChatView({
        ...props,
        viewActionSlotResolvers: { channels: { openChannel: () => 'side' } },
      });
      act(() => {
        controller.setAvailableSlots(['main']);
        controller.bind('main', createChatViewSlotBinding(channelBinding(channelA)));
      });

      expectRejectedWithoutChanges(channelBinding(channelA));

      expect(
        getLayoutViewState(controller.state.getLatestValue()).availableSlots,
      ).toEqual(['main']);
    });

    it('keeps the thread in a main slot the layout has made unavailable', () => {
      renderChatView({
        ...props,
        viewActionSlotResolvers: { channels: { openChannel: () => 'main' } },
      });
      act(() => {
        controller.bind('main', createChatViewSlotBinding(threadBinding));
        controller.bind('side', createChatViewSlotBinding(channelBinding(channelB)));
        controller.setAvailableSlots(['side']);
      });

      expectRejectedWithoutChanges(channelBinding(channelB));

      expect(keysIn('main')).toEqual([threadOfA.id]);
    });

    it('keeps the other panels when a list shown in its own slot is opened alone', () => {
      renderChatView(props);
      act(() => controller.bind('main', createChatViewSlotBinding(listBinding)));
      open(channelBinding(channelA), { slot: 'side' });
      open(channelBinding(channelB), { slot: 'extra' });

      expectRejectedWithoutChanges(listBinding, { exclusive: true });

      expect(keysIn('extra')).toEqual([channelB.cid]);
    });
  });
});

describe('a channel opened again into the slot that holds it', () => {
  it('is not a duplicate, and keeps its reply threads', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    open(channelBinding(channelA));
    act(() => navigation.pushLayer('main', threadBinding));

    expect(open(channelBinding(channelA))).toMatchObject({
      slot: 'main',
      status: 'replaced',
    });

    expect(keysIn('main')).toEqual([channelA.cid, threadOfA.id]);
  });

  it('is shown when it is opened from the threads view', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    open(channelBinding(channelA));
    act(() => controller.setActiveView('threads'));

    act(() => workspaceNavigation.openChannel(channelA));

    expect(activeView()).toBe('channels');
    expect(workspaceNavigation.isChannelActive(channelA.cid)).toBe(true);
  });

  it.each(['move', 'reject'] as const)(
    'is not a duplicate under %s when another slot holds it too',
    (duplicateEntityPolicy) => {
      renderChatView({ duplicateEntityPolicy });
      open(channelBinding(channelA));
      open(channelBinding(channelB));
      open(channelBinding(channelA), { slot: 'side' });
      act(() => {
        controller.goBack('main');
        controller.setActiveView('threads');
      });
      expect([keysIn('main'), keysIn('side')]).toEqual([[channelA.cid], [channelA.cid]]);

      expect(open(channelBinding(channelA))).toMatchObject({ status: 'replaced' });

      expect(activeView()).toBe('channels');
      expect([keysIn('main'), keysIn('side')]).toEqual([[channelA.cid], [channelA.cid]]);
    },
  );

  it('does not ask resolveDuplicateEntity', () => {
    const resolveDuplicateEntity = vi.fn<ResolveDuplicateEntity>(() => 'reject');
    renderChatView({ resolveDuplicateEntity });
    open(channelBinding(channelA));
    open(channelBinding(channelA));

    expect(resolveDuplicateEntity).not.toHaveBeenCalled();
  });
});

describe('openChannel of the workspace navigation, for a channel another slot holds', () => {
  it('shows the view the channel is open in and closes nothing', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    openAWithBBeside();
    act(() => navigation.pushLayer('main', threadBinding));
    act(() => controller.setActiveView('threads'));

    act(() => workspaceNavigation.openChannel(channelB));

    expect(activeView()).toBe('channels');
    expect(workspaceNavigation.isChannelActive(channelB.cid)).toBe(true);
    expect(keysIn('main')).toEqual([channelA.cid, threadOfA.id]);
    expect(keysIn('side')).toEqual([channelB.cid]);
  });

  it('stays in the view when no slot can take a channel', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    act(() => {
      controller.setSlotNames([]);
      controller.setAvailableSlots([]);
      controller.setActiveView('threads');
    });

    act(() => workspaceNavigation.openChannel(channelA));

    expect(activeView()).toBe('threads');
  });
});

describe('resolveDuplicateEntity', () => {
  it('is asked once, with the view the channel would open in', () => {
    const resolveDuplicateEntity = vi.fn<ResolveDuplicateEntity>(() => 'move');
    renderChatView({ resolveDuplicateEntity });
    openAWithBBeside();
    act(() => controller.setActiveView('threads'));

    open(channelBinding(channelB));

    expect(resolveDuplicateEntity).toHaveBeenCalledTimes(1);
    const [args] = resolveDuplicateEntity.mock.calls[0];
    expect(args).toMatchObject({ existingSlot: 'side', requestedSlot: 'main' });
    expect(args.state.activeView).toBe('channels');
    expect(Object.keys(args.activeViewState.slotBindings)).toEqual(['main', 'side']);
    expect(activeView()).toBe('channels');
    expect(keysIn('main')).toEqual([channelB.cid]);
    expect(keysIn('side')).toEqual([undefined]);
  });

  it('is asked once when a list shown in another slot is opened alone', () => {
    const resolveDuplicateEntity = vi.fn<ResolveDuplicateEntity>(() => 'move');
    renderChatView({ resolveDuplicateEntity });
    act(() => controller.bind('main', createChatViewSlotBinding(listBinding)));

    open(listBinding, { exclusive: true });

    expect(resolveDuplicateEntity).toHaveBeenCalledTimes(1);
    expect([keysIn('main'), keysIn('side')]).toEqual([[undefined], [listBinding.key]]);
  });
});

describe('opens the reject policy lets through', () => {
  it('opens a channel that no slot holds', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    openAWithBBeside();

    expect(open(channelBinding(channelC))).toMatchObject({ status: 'replaced' });
    expect(keysIn('main')).toEqual([channelC.cid]);
  });

  it('shows a channel held beside alone when the open is exclusive', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    openAWithBBeside();

    expect(open(channelBinding(channelB), { exclusive: true })).toMatchObject({
      slot: 'main',
      status: 'replaced',
    });
    expect(keysIn('main')).toEqual([channelB.cid]);
    expect(keysIn('side')).toEqual([undefined]);
  });

  it('stacks a channel held in another slot as a layer', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    openAWithBBeside();

    expect(open(channelBinding(channelA), { layer: true, slot: 'side' })).toEqual({
      slot: 'side',
      status: 'layered',
    });
  });
});

describe('a layout controller without getDuplicatePolicy', () => {
  it('still applies its policy when the channel opens', () => {
    renderChatView({ duplicateEntityPolicy: 'reject' });
    openAWithBBeside();
    const appController: LayoutController = {
      ...controller,
      getDuplicatePolicy: undefined,
    };
    renderChatView({ layoutController: appController });

    expect(open(channelBinding(channelB))).toEqual(rejected);
    expect(keysIn('main')).toEqual([channelA.cid]);
    expect(open(channelBinding(channelC))).toMatchObject({ status: 'replaced' });
  });
});
