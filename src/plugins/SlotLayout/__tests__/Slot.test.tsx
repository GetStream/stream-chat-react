import React, { createRef, useEffect, useState } from 'react';
import { StateStore } from '@stream-io/state-store';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

import { ChatView, useChatViewContext } from '../ChatView';
import { createChatViewSlotBinding } from '../slotBinding';
import { ChannelSlot } from '../ChannelSlot';
import { Slot } from '../layout/Slot';
import { ChatProvider } from '../../../context/ChatContext';
import { TranslationProvider } from '../../../context/TranslationContext';
import { mockT } from '../../../mock-builders/translator';

import type { ReactNode } from 'react';
import type { Channel as StreamChannel } from 'stream-chat';
import type { ChatContextValue } from '../../../context/ChatContext';
import type { TranslationContextValue } from '../../../context/TranslationContext';
import type { LayoutController } from '../layoutController/layoutControllerTypes';

// Stands in for `<Channel>`, counting the mounts of each channel it renders.
const channelMounts = vi.fn();
vi.mock('../../../components/Channel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../components/Channel')>();
  const MockChannel = ({
    channel,
    children,
  }: {
    channel: StreamChannel;
    children?: ReactNode;
  }) => {
    useEffect(() => {
      channelMounts(channel.cid);
    }, [channel]);
    return <div data-testid={`channel-${channel.cid}`}>{children}</div>;
  };
  return { ...actual, Channel: MockChannel };
});

const layouts = [{ id: 'channels' as const, slots: ['main', 'secondary'] }];

const chatContextValue = {
  client: { threads: { state: new StateStore({ unreadThreadCount: 0 }) } },
  getAppSettings: vi.fn(() => null),
  openMobileNav: vi.fn(),
  searchController: {},
  theme: 'str-chat__theme-light',
  useImageFlagEmojisOnWindows: false,
} as unknown as ChatContextValue;

const channelBinding = (cid: string) =>
  createChatViewSlotBinding({
    key: cid,
    kind: 'channel',
    source: { cid } as unknown as StreamChannel,
  });

const profileBinding = (userId: string) =>
  createChatViewSlotBinding({ key: userId, kind: 'userProfile', source: { userId } });

// Counts its mounts and holds local state, standing in for a scrolled message list.
const mounts = vi.fn();
const StatefulBase = () => {
  const [clicks, setClicks] = useState(0);
  useEffect(() => {
    mounts();
  }, []);
  return (
    <button
      data-testid='base'
      onClick={() => setClicks((count) => count + 1)}
      type='button'
    >
      {clicks}
    </button>
  );
};

const renderSlot = (
  slotElement: ReactNode = <Slot slot='secondary' />,
  slotRenderers: React.ComponentProps<typeof ChatView>['slotRenderers'] = {
    channel: () => <StatefulBase />,
  },
) => {
  let controller: LayoutController | undefined;
  const CaptureController = () => {
    controller = useChatViewContext().layoutController;
    return null;
  };

  render(
    <ChatProvider value={chatContextValue}>
      <TranslationProvider
        value={{ t: mockT, userLanguage: 'en' } as TranslationContextValue}
      >
        <ChatView layouts={layouts} slotRenderers={slotRenderers}>
          <CaptureController />
          {slotElement}
        </ChatView>
      </TranslationProvider>
    </ChatProvider>,
  );

  if (!controller) throw new Error('layout controller not captured');
  return controller;
};

// Renderers that call hooks, as an app's `slotRenderers` may.
const HookedChannelRenderer = ({ source }: { source: StreamChannel }) => {
  const cid = React.useMemo(() => source.cid, [source]);
  return <StatefulBase key={cid} />;
};
const HookedProfileRenderer = ({ source }: { source: { userId: string } }) => {
  const [userId] = useState(source.userId);
  return <div data-user-id={userId} />;
};

describe('Slot', () => {
  beforeEach(() => {
    channelMounts.mockClear();
    mounts.mockClear();
  });

  it('keeps its base mounted while the first layer opens and the last one closes', () => {
    const controller = renderSlot();
    act(() => controller.bind('secondary', channelBinding('messaging:base')));

    fireEvent.click(screen.getByTestId('base'));
    fireEvent.click(screen.getByTestId('base'));
    expect(mounts).toHaveBeenCalledTimes(1);

    act(() => controller.pushLayer('secondary', profileBinding('first')));
    act(() => controller.pushLayer('secondary', profileBinding('second')));
    act(() => controller.popLayer('secondary'));
    act(() => controller.popLayer('secondary'));

    expect(mounts).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('base')).toHaveTextContent('2');
  });

  // As React keeps any component whose type and place stay; a renderer keys what must start afresh.
  it('keeps its base when the slot switches to another binding of the same kind', () => {
    const controller = renderSlot();
    act(() => controller.bind('secondary', channelBinding('messaging:first')));
    fireEvent.click(screen.getByTestId('base'));

    act(() => controller.bind('secondary', channelBinding('messaging:second')));

    expect(mounts).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('base')).toHaveTextContent('1');
  });

  it('remounts what a renderer keys by its source when the slot switches source', () => {
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: HookedChannelRenderer,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:first')));
    fireEvent.click(screen.getByTestId('base'));

    act(() => controller.bind('secondary', channelBinding('messaging:second')));

    expect(mounts).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('base')).toHaveTextContent('0');
  });

  it('shows only the topmost of its base and layers', () => {
    const controller = renderSlot();
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    const base = screen.getByTestId('base');
    act(() => controller.pushLayer('secondary', profileBinding('first')));
    act(() => controller.pushLayer('secondary', profileBinding('second')));

    const layerOf = (userId: string) =>
      document.querySelector(`[data-user-id="${userId}"]`)?.parentElement;

    expect(base).not.toBeVisible();
    // `display: none` also takes the base out of the accessibility tree.
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(layerOf('first')).toHaveClass('str-chat__chat-view__slot-layer');
    expect(layerOf('first')).not.toHaveClass('str-chat__chat-view__slot-layer--top');
    expect(layerOf('second')).toHaveClass('str-chat__chat-view__slot-layer--top');

    act(() => controller.popLayer('secondary'));
    expect(layerOf('first')).toHaveClass('str-chat__chat-view__slot-layer--top');
    expect(base).not.toBeVisible();

    act(() => controller.pushLayer('secondary', profileBinding('third')));
    expect(layerOf('first')).not.toHaveClass('str-chat__chat-view__slot-layer--top');
    expect(layerOf('third')).toHaveClass('str-chat__chat-view__slot-layer--top');

    act(() => controller.popLayer('secondary'));
    act(() => controller.popLayer('secondary'));

    expect(base).toBeVisible();
    expect(screen.getByRole('button')).toBe(base);
    expect(document.querySelector('.str-chat__chat-view__slot-layer')).toBeNull();
  });

  // App styles often set `display` on a panel's root, from a later cascade layer than the SDK's.
  it('keeps a covered base hidden whatever display app styles give it', () => {
    const style = document.createElement('style');
    style.textContent = `
      .str-chat__chat-view__slot-layer { display: block; }
      [data-testid="base"] { display: flex; }
    `;
    document.head.appendChild(style);
    try {
      const controller = renderSlot();
      act(() => controller.bind('secondary', channelBinding('messaging:base')));
      act(() => controller.pushLayer('secondary', profileBinding('first')));

      expect(screen.getByTestId('base')).toHaveStyle({ display: 'none' });
      expect(screen.getByTestId('base')).not.toBeVisible();
      expect(document.querySelector('[data-user-id="first"]')?.parentElement).toHaveClass(
        'str-chat__chat-view__slot-layer--top',
      );
    } finally {
      style.remove();
    }
  });

  // Integrator styles select a slot's content with `>` and slots with `:empty`.
  it('renders its base as its own child, and stays empty while nothing is bound', () => {
    const controller = renderSlot();
    const section = document.querySelector('[data-slot="secondary"]');
    expect(section).toBeEmptyDOMElement();

    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    expect(section?.firstElementChild).toBe(screen.getByTestId('base'));

    act(() => controller.release('secondary'));
    expect(section).toBeEmptyDOMElement();
  });

  it('gives an uncovered base back its own inline display, and leaves its attributes alone', () => {
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => (
        <div aria-hidden='false' data-testid='own' style={{ display: 'grid' }} />
      ),
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));
    expect(screen.getByTestId('own')).toHaveStyle({ display: 'none' });

    act(() => controller.popLayer('secondary'));

    expect(screen.getByTestId('own')).toHaveStyle({ display: 'grid' });
    expect(screen.getByTestId('own')).toHaveAttribute('aria-hidden', 'false');
  });

  it('hides an SVG base while a layer covers it', () => {
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => <svg data-testid='own' style={{ display: 'block' }} />,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));
    expect(screen.getByTestId('own')).toHaveStyle({ display: 'none' });

    act(() => controller.popLayer('secondary'));
    expect(screen.getByTestId('own')).toHaveStyle({ display: 'block' });
  });

  // E.g. a fullscreen or portal library that parks an element elsewhere and puts it back.
  it('does not hide an element outside the slot, and hides it again when it returns', async () => {
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => <div data-testid='own' style={{ display: 'grid' }} />,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));
    const section = document.querySelector('[data-slot="secondary"]') as HTMLElement;
    const own = screen.getByTestId('own');

    document.body.appendChild(own);
    await waitFor(() => expect(own).toHaveStyle({ display: 'grid' }));

    section.prepend(own);
    await waitFor(() => expect(own).toHaveStyle({ display: 'none' }));

    act(() => controller.popLayer('secondary'));
    expect(own).toHaveStyle({ display: 'grid' });
  });

  it('hides an element the base renders while a layer covers it', async () => {
    let swapRoot = () => undefined as void;
    const SwappingBase = () => {
      const [swapped, setSwapped] = useState(false);
      swapRoot = () => setSwapped(true);
      return swapped ? <p data-testid='swapped' /> : <div data-testid='original' />;
    };
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => <SwappingBase />,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));

    act(() => swapRoot());

    await waitFor(() => expect(screen.getByTestId('swapped')).not.toBeVisible());
    act(() => controller.popLayer('secondary'));
    expect(screen.getByTestId('swapped')).toBeVisible();
  });

  it('gives elements the base reorders while covered their own values back', () => {
    let reverse = () => undefined as void;
    const ReorderingBase = () => {
      const [ids, setIds] = useState(['a', 'b', 'c']);
      reverse = () => setIds((current) => [...current].reverse());
      return (
        <>
          {ids.map((id) => (
            <div data-testid={`pane-${id}`} key={id} />
          ))}
        </>
      );
    };
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => <ReorderingBase />,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));

    act(() => reverse());
    act(() => controller.popLayer('secondary'));

    ['a', 'b', 'c'].forEach((id) => {
      const pane = screen.getByTestId(`pane-${id}`);
      expect(pane).toBeVisible();
    });
    expect(
      Array.from(document.querySelector('[data-slot="secondary"]')?.children ?? [])
        .slice(0, 3)
        .map((element) => element.getAttribute('data-testid')),
    ).toEqual(['pane-c', 'pane-b', 'pane-a']);
  });

  it('hides a base that is bare text while a layer covers it', () => {
    const controller = renderSlot(<Slot fallback='Pick a channel' slot='secondary' />);
    const text = screen.getByText('Pick a channel');
    expect(text.parentElement).toHaveAttribute('data-slot', 'secondary');

    act(() => controller.pushLayer('secondary', profileBinding('first')));
    expect(text).not.toBeVisible();

    act(() => controller.popLayer('secondary'));
    expect(text).toBeVisible();
  });

  it.each([
    [
      'children',
      <Slot key='slot' slot='secondary'>
        Hello {'Nikola'}
      </Slot>,
    ],
    [
      'a fragment fallback',
      <Slot fallback={<>Hello {'Nikola'}</>} key='slot' slot='secondary' />,
    ],
  ])('hides text mixed into its base (%s) while a layer covers it', (_, slotElement) => {
    const controller = renderSlot(slotElement);
    const section = document.querySelector('[data-slot="secondary"]');
    // One span for the whole run: the slot is a flex container, so a span per piece would be a
    // flex item each and lose the space between them.
    const greeting = screen.getByText('Hello Nikola');
    expect(greeting.tagName).toBe('SPAN');
    expect(greeting.parentElement).toBe(section);

    act(() => controller.pushLayer('secondary', profileBinding('first')));
    expect(greeting).not.toBeVisible();

    act(() => controller.popLayer('secondary'));
    expect(greeting).toBeVisible();
  });

  it('puts each run of text between elements in a span of its own', () => {
    renderSlot(
      <Slot slot='secondary'>
        {'Hello '}
        {'Nikola'}
        <b>!</b>
        {' and '}
        {2}
      </Slot>,
    );
    const section = document.querySelector('[data-slot="secondary"]');

    expect(Array.from(section?.children ?? []).map((child) => child.outerHTML)).toEqual([
      '<span>Hello Nikola</span>',
      '<b>!</b>',
      '<span> and 2</span>',
    ]);
  });

  it("keeps the base's own changes made while covered, and hides it meanwhile", async () => {
    let setMinimized: (minimized: boolean) => void = () => undefined;
    const MinimizableBase = () => {
      const [minimized, setMinimizedState] = useState(false);
      setMinimized = setMinimizedState;
      return (
        <div
          aria-hidden={minimized || undefined}
          data-testid='own'
          style={{ display: minimized ? 'block' : 'grid' }}
        />
      );
    };
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: () => <MinimizableBase />,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('first')));

    act(() => setMinimized(true));
    await waitFor(() =>
      expect(screen.getByTestId('own')).toHaveStyle({ display: 'none' }),
    );

    act(() => controller.popLayer('secondary'));
    expect(screen.getByTestId('own')).toHaveStyle({ display: 'block' });
    expect(screen.getByTestId('own')).toHaveAttribute('aria-hidden', 'true');
  });

  it('runs each renderer in its own entry, so renderers may call hooks', () => {
    const controller = renderSlot(<Slot slot='secondary' />, {
      channel: HookedChannelRenderer,
      userProfile: HookedProfileRenderer,
    });
    act(() => controller.bind('secondary', channelBinding('messaging:base')));

    act(() => controller.pushLayer('secondary', profileBinding('first')));
    expect(document.querySelector('[data-user-id="first"]')).toBeVisible();
    act(() => controller.popLayer('secondary'));

    expect(screen.getByTestId('base')).toBeVisible();
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  it('shows `fallback` while its base renders nothing', () => {
    const controller = renderSlot(
      <Slot fallback={<div data-testid='fallback' />} slot='secondary' />,
      {
        channel: ({ source }) =>
          source.cid === 'messaging:empty' ? null : <StatefulBase />,
      },
    );
    expect(screen.getByTestId('fallback')).toBeInTheDocument();

    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    expect(screen.queryByTestId('fallback')).not.toBeInTheDocument();
    expect(screen.getByTestId('base')).toBeInTheDocument();

    act(() => controller.bind('secondary', channelBinding('messaging:empty')));
    expect(screen.getByTestId('fallback')).toBeInTheDocument();
  });

  it('keeps a layer whose binding key is `base` apart from the base', () => {
    const controller = renderSlot();
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    act(() => controller.pushLayer('secondary', profileBinding('base')));

    expect(screen.getByTestId('base')).toBeInTheDocument();
    expect(document.querySelector('[data-user-id="base"]')).toBeInTheDocument();
  });

  it('keeps two layers of a kind without a binding key apart', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const keylessProfile = (userId: string) =>
        createChatViewSlotBinding({ kind: 'userProfile', source: { userId } });
      const controller = renderSlot(<Slot slot='secondary' />, {
        channel: () => <StatefulBase />,
        userProfile: HookedProfileRenderer,
      });
      act(() => controller.bind('secondary', channelBinding('messaging:base')));
      act(() => controller.pushLayer('secondary', keylessProfile('first')));
      const first = document.querySelector('[data-user-id="first"]');
      act(() => controller.pushLayer('secondary', keylessProfile('second')));

      expect(document.querySelector('[data-user-id="first"]')).toBe(first);
      expect(document.querySelector('[data-user-id="second"]')).toBeInTheDocument();

      act(() => controller.popLayer('secondary'));
      expect(document.querySelector('[data-user-id="first"]')).toBe(first);
      expect(document.querySelector('[data-user-id="second"]')).not.toBeInTheDocument();
      expect(first).toBeVisible();
      // React reports duplicate keys through console.error.
      expect(consoleError.mock.calls.flat().join(' ')).not.toContain('same key');
    } finally {
      consoleError.mockRestore();
    }
  });

  it('puts `className`, `style` and the ref on its section', () => {
    const ref = createRef<HTMLElement>();
    renderSlot(
      <Slot
        className='app-panel'
        ref={ref}
        slot='secondary'
        style={{ width: '320px' }}
      />,
    );

    const section = document.querySelector('[data-slot="secondary"]');
    expect(section).toHaveClass('str-chat__chat-view__slot', 'app-panel');
    expect(section).toHaveStyle({ width: '320px' });
    expect(ref.current).toBe(section);
  });

  // `ChannelSlot` and `ThreadSlot` show only the slot's base; the `Slot` around them adds layers.
  it('stacks layers over a `ChannelSlot` it wraps and keeps the channel mounted beneath', () => {
    const controller = renderSlot(
      <Slot slot='secondary'>
        <ChannelSlot slot='secondary'>
          <StatefulBase />
        </ChannelSlot>
      </Slot>,
    );
    act(() => controller.bind('secondary', channelBinding('messaging:base')));
    fireEvent.click(screen.getByTestId('base'));

    act(() => controller.pushLayer('secondary', profileBinding('first')));

    expect(screen.getByTestId('channel-messaging:base')).not.toBeVisible();
    expect(document.querySelector('[data-user-id="first"]')).toBeVisible();

    act(() => controller.popLayer('secondary'));

    expect(screen.getByTestId('channel-messaging:base')).toBeVisible();
    expect(screen.getByTestId('base')).toHaveTextContent('1');
    expect(channelMounts).toHaveBeenCalledTimes(1);
  });
});
