import type { ComponentType, PropsWithChildren, ReactNode } from 'react';
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Command } from 'stream-chat';
import { SearchController } from 'stream-chat';

import { Channel } from '../../Channel';
import { Chat } from '../../Chat';
import { MessageActions } from '../../MessageActions';
import { MessageComposer } from '../../MessageComposer';
import { GlobalModal } from '../../Modal';
import { Search } from '../../Search';
import { ContextMenu, ContextMenuButton } from '../components/ContextMenu';
import { useDialogOnNearestManager } from '../hooks';
import type { DialogAnchorProps } from '../service';
import { DialogAnchor } from '../service';
import { DialogManagerProvider, MessageProvider } from '../../../context';
import { ResizeObserverMock } from '../../../mock-builders/browser';
import {
  generateMember,
  generateMessage,
  generateUser,
  initClientWithChannels,
  mockMessageContext,
} from '../../../mock-builders';

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

/** The key comes up on whatever has focus by then. */
const pressEscape = async ({ repeat = false } = {}) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', repeat });
  await settle();
  fireEvent.keyUp(document.activeElement ?? document.body, { key: 'Escape' });
  await settle();
};

const focus = (element: HTMLElement) => act(() => element.focus());

const click = async (element: HTMLElement) => {
  focus(element);
  fireEvent.click(element);
  await settle();
};

const type = (textarea: HTMLElement, value: string) =>
  act(() => {
    fireEvent.change(textarea, { target: { selectionEnd: value.length, value } });
  });

const isOpen = (layer: string) => !!screen.queryByText(`Inside ${layer}`);

const button = (text: string) => screen.getByText(text).closest('button') as HTMLElement;

/** Submenus open on focus, the other layers on click. */
const open = async (layer: string) => {
  focus(button(`Open ${layer}`));
  if (!isOpen(layer)) await click(button(`Open ${layer}`));
  focus(button(`Inside ${layer}`));
};

type LayerProps = PropsWithChildren<{ name: string }>;

const Popover = ({
  children,
  name,
  ...props
}: LayerProps & Omit<DialogAnchorProps, 'id'>) => {
  const { dialog, dialogManager } = useDialogOnNearestManager({ id: name });
  return (
    <>
      <button onClick={() => dialog.open()}>{`Open ${name}`}</button>
      <DialogAnchor dialogManagerId={dialogManager?.id} id={name} trapFocus {...props}>
        <button>{`Inside ${name}`}</button>
        {children}
      </DialogAnchor>
    </>
  );
};

const Modal = ({ children, name }: LayerProps) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsModalOpen(true)}>{`Open ${name}`}</button>
      <GlobalModal
        aria-label={name}
        onClose={() => setIsModalOpen(false)}
        open={isModalOpen}
      >
        <button>{`Inside ${name}`}</button>
        {children}
      </GlobalModal>
    </>
  );
};

const Menu = ({ children, name }: LayerProps) => {
  const { dialog, dialogManager } = useDialogOnNearestManager({ id: name });
  return (
    <>
      <button onClick={() => dialog.open()}>{`Open ${name}`}</button>
      <ContextMenu
        closeTransitionMs={0}
        dialogManagerId={dialogManager?.id}
        id={name}
        onClose={name === 'menu without onClose' ? undefined : dialog.close}
        trapFocus
      >
        <ContextMenuButton>{`Inside ${name}`}</ContextMenuButton>
        {children}
      </ContextMenu>
    </>
  );
};

const Submenu = ({ children, name }: LayerProps) => (
  <ContextMenuButton
    Submenu={() => (
      <>
        <button>{`Inside ${name}`}</button>
        {children}
      </>
    )}
  >
    {`Open ${name}`}
  </ContextMenuButton>
);

const LAYERS: Record<string, ComponentType<LayerProps>> = {
  'inner popover': Popover,
  menu: Menu,
  'menu without onClose': Menu,
  modal: Modal,
  popover: Popover,
  submenu: Submenu,
};

const setup = async (ui?: ReactNode) => {
  const user = generateUser({ id: 'alice', name: 'Alice' });
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: {
          config: { commands: [{ name: 'giphy' }] },
          own_capabilities: ['send-message', 'send-reaction', 'update-own-message'],
        },
        members: [
          generateMember({ user }),
          generateMember({ user: generateUser({ id: 'bob', name: 'Bob' }) }),
        ],
      } as never,
    ],
    customUser: user,
  });
  const searchController = new SearchController({ sources: [] });
  const onUnhandledEscape = vi.fn();

  await act(async () => {
    await render(
      <Chat client={client} searchController={searchController}>
        <div
          onKeyDown={({ defaultPrevented, key }) => {
            if (key === 'Escape' && !defaultPrevented) onUnhandledEscape();
          }}
        >
          <Search />
          <Channel channel={channel}>
            <MessageComposer />
            <DialogManagerProvider id='test-manager'>{ui}</DialogManagerProvider>
          </Channel>
        </div>
      </Chat>,
    );
  });
  act(() => searchController.state.partialNext({ isActive: true, searchQuery: 'mina' }));

  const isSearchActive = () => searchController.state.getLatestValue().isActive;
  const expectNothingElseHandledEscape = () => {
    expect(onUnhandledEscape).not.toHaveBeenCalled();
    expect(isSearchActive()).toBe(true);
  };

  return {
    composer: channel.messageComposer,
    expectNothingElseHandledEscape,
    isSearchActive,
    onUnhandledEscape,
    textarea: screen.getByTestId('message-input'),
  };
};

describe('Escape closes one layer', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it.each([
    'modal',
    'popover',
    'menu without onClose',
    'modal > popover',
    'popover > modal',
    'popover > inner popover',
    'menu > popover',
    'menu > submenu > modal',
  ])('from the innermost out: %s', async (stack) => {
    const layers = stack.split(' > ');
    const { expectNothingElseHandledEscape, onUnhandledEscape } = await setup(
      layers.reduceRight<ReactNode>((children, name) => {
        const Layer = LAYERS[name];
        return <Layer name={name}>{children}</Layer>;
      }, null),
    );
    for (const layer of layers) await open(layer);

    while (layers.length) {
      expect(layers.filter(isOpen)).toEqual(layers);
      const closedLayer = layers.pop() as string;

      await pressEscape();

      await waitFor(() => expect(isOpen(closedLayer)).toBe(false));
      const opener = button(`Open ${closedLayer}`);
      await waitFor(() =>
        expect([opener, opener.closest('[role="dialog"]')]).toContain(
          document.activeElement,
        ),
      );
      expectNothingElseHandledEscape();
    }

    await pressEscape();

    expect(onUnhandledEscape).toHaveBeenCalledTimes(1);
  });

  it('while the key is held down', async () => {
    await setup(
      <Modal name='modal'>
        <Popover name='popover' />
      </Modal>,
    );
    await open('modal');
    await open('popover');

    await pressEscape();
    await pressEscape({ repeat: true });

    expect(isOpen('popover')).toBe(false);
    expect(isOpen('modal')).toBe(true);
  });

  it('of the popovers without focus, the last opened one that Escape closes', async () => {
    const withoutFocus = { closeOnClickOutside: false, focus: false, trapFocus: false };
    const First = () => {
      const [renders, setRenders] = useState(1);
      return (
        <>
          <button onClick={() => setRenders(renders + 1)}>{`Renders: ${renders}`}</button>
          <Popover name='first' {...withoutFocus} />
        </>
      );
    };
    const { textarea } = await setup(
      <>
        <First />
        <Popover name='second' {...withoutFocus} />
        <Popover name='third' {...withoutFocus} />
        <Popover name='persistent' {...withoutFocus} closeOnEscape={false} />
      </>,
    );
    const openPopovers = () => ['first', 'second', 'third', 'persistent'].filter(isOpen);
    await open('first');
    await open('second');
    await open('third');
    await open('persistent');
    await click(screen.getByText('Renders: 1'));
    focus(textarea);

    await pressEscape();
    expect(openPopovers()).toEqual(['first', 'second', 'persistent']);

    await pressEscape();
    expect(openPopovers()).toEqual(['first', 'persistent']);

    await pressEscape();
    expect(openPopovers()).toEqual(['persistent']);
    expect(textarea).toHaveFocus();
  });

  it.each([
    ['actions menu', 'message-actions-toggle-button'],
    ['reaction selector', 'message-reaction-action'],
  ])('of a message: %s', async (_, openerTestId) => {
    const { expectNothingElseHandledEscape } = await setup(
      <MessageProvider
        value={mockMessageContext({
          getMessageActions: () => ['edit', 'react', 'delete'],
          isMyMessage: () => true,
          message: generateMessage({ user: { id: 'alice' } }),
        })}
      >
        <MessageActions />
      </MessageProvider>,
    );
    const opener = screen.getByTestId(openerTestId);
    await click(opener);
    expect(opener).toHaveAttribute('aria-expanded', 'true');

    await pressEscape();

    expect(opener).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(opener).toHaveFocus());
    expectNothingElseHandledEscape();
  });

  describe('of the composer', () => {
    it('the mention list, then the active command, then none', async () => {
      const { composer, expectNothingElseHandledEscape, onUnhandledEscape, textarea } =
        await setup();
      focus(textarea);
      type(textarea, '@');
      await screen.findByText('Bob');

      await pressEscape();

      await waitFor(() => expect(screen.queryByText('Bob')).not.toBeInTheDocument());
      expect(composer.textComposer.text).toBe('@');
      expectNothingElseHandledEscape();

      act(() =>
        composer.textComposer.setCommand(fromPartial<Command>({ name: 'giphy' })),
      );
      await pressEscape();

      expect(composer.textComposer.command).toBeFalsy();
      expectNothingElseHandledEscape();

      await pressEscape();

      expect(textarea).toHaveFocus();
      expect(onUnhandledEscape).toHaveBeenCalledTimes(1);
    });

    it('the mention list from a focused suggestion, before the modal', async () => {
      await setup(
        <Modal name='modal'>
          <MessageComposer />
        </Modal>,
      );
      await open('modal');
      const modal = within(screen.getByRole('dialog', { name: 'modal' }));
      type(modal.getByTestId('message-input'), '@');
      focus((await modal.findAllByRole('option'))[0]);

      await pressEscape();

      await waitFor(() => expect(modal.queryByRole('option')).not.toBeInTheDocument());
      expect(isOpen('modal')).toBe(true);
      expect(modal.getByTestId('message-input')).toHaveFocus();
    });

    it('none for suggestions that are not shown', async () => {
      const { composer, onUnhandledEscape, textarea } = await setup();
      const editedMessage = generateMessage({ text: '', user: { id: 'alice' } });
      act(() => composer.initState({ composition: editedMessage as never }));
      focus(textarea);
      type(textarea, '/');
      const { textComposer } = composer;
      await waitFor(() =>
        expect(textComposer.suggestions?.searchSource.items).toHaveLength(1),
      );
      expect(screen.queryByRole('option')).not.toBeInTheDocument();

      await pressEscape();

      expect(onUnhandledEscape).toHaveBeenCalledTimes(1);
    });
  });

  describe('of the search', () => {
    it.each(['search-input', 'search-bar-button'])('from %s', async (testId) => {
      const { isSearchActive, onUnhandledEscape } = await setup();
      focus(screen.getByTestId(testId));

      await pressEscape();

      expect(isSearchActive()).toBe(false);
      expect(screen.getByTestId('search-input')).toHaveFocus();
      expect(onUnhandledEscape).not.toHaveBeenCalled();

      await pressEscape();

      expect(onUnhandledEscape).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['inside', 'search', false],
      ['outside', 'message-input', true],
    ])('after a press %s it that takes no focus', async (_, testId, staysActive) => {
      const { isSearchActive } = await setup();
      fireEvent.pointerDown(screen.getByTestId('search'));
      fireEvent.pointerDown(screen.getByTestId(testId));

      await pressEscape();

      expect(document.activeElement).toBe(
        staysActive ? document.body : screen.getByTestId('search-input'),
      );
      expect(isSearchActive()).toBe(staysActive);
    });
  });
});
