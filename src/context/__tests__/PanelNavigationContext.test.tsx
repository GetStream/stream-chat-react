import type React from 'react';
import { StrictMode, useMemo, useRef } from 'react';
import { cleanup, render, screen } from '@testing-library/react';

import {
  PanelNavigationProvider,
  useActivePanelNavigationEntry,
  useIsInPanelNavigationControl,
  usePanelNavigationControl,
  usePanelNavigationEntry,
} from '../PanelNavigationContext';
import type { PanelNavigationEntry } from '../PanelNavigationContext';

const ActiveTitle = () => {
  const entry = useActivePanelNavigationEntry();
  return <div data-testid='active'>{entry ? entry.title : 'none'}</div>;
};

/** Pushes an entry with `title`, or none without one. */
const Pusher = ({ children, title }: React.PropsWithChildren<{ title?: string }>) => {
  const entry = useMemo<PanelNavigationEntry | undefined>(
    () => (title ? { title } : undefined),
    [title],
  );
  usePanelNavigationEntry(entry);
  return <>{children}</>;
};

const active = () => screen.getByTestId('active').textContent;

describe('PanelNavigationContext', () => {
  afterEach(cleanup);

  it('does nothing outside a provider', () => {
    render(
      <Pusher title='Search'>
        <ActiveTitle />
      </Pusher>,
    );

    expect(active()).toBe('none');
  });

  it('shows the last entry while its caller is mounted', () => {
    const { rerender } = render(
      <PanelNavigationProvider>
        <ActiveTitle />
        <Pusher title='Search' />
      </PanelNavigationProvider>,
    );
    expect(active()).toBe('Search');

    rerender(
      <PanelNavigationProvider>
        <ActiveTitle />
      </PanelNavigationProvider>,
    );
    expect(active()).toBe('none');
  });

  it('removes an entry that turns undefined', () => {
    const { rerender } = render(
      <PanelNavigationProvider>
        <ActiveTitle />
        <Pusher title='Search' />
      </PanelNavigationProvider>,
    );

    rerender(
      <PanelNavigationProvider>
        <ActiveTitle />
        <Pusher />
      </PanelNavigationProvider>,
    );

    expect(active()).toBe('none');
  });

  it('keeps a changed entry in its place, under a later one', () => {
    const tree = (outer: string, inner?: string) => (
      <PanelNavigationProvider>
        <ActiveTitle />
        <Pusher title={outer}>
          <Pusher title={inner} />
        </Pusher>
      </PanelNavigationProvider>
    );
    const { rerender } = render(tree('Search'));
    expect(active()).toBe('Search');

    rerender(tree('Search', 'People'));
    expect(active()).toBe('People');

    rerender(tree('Hledat', 'People'));
    expect(active()).toBe('People');

    rerender(tree('Hledat'));
    expect(active()).toBe('Hledat');
  });

  it('adds the entry once in StrictMode', () => {
    const { rerender } = render(
      <StrictMode>
        <PanelNavigationProvider>
          <ActiveTitle />
          <Pusher title='Search' />
        </PanelNavigationProvider>
      </StrictMode>,
    );
    expect(active()).toBe('Search');

    rerender(
      <StrictMode>
        <PanelNavigationProvider>
          <ActiveTitle />
        </PanelNavigationProvider>
      </StrictMode>,
    );
    expect(active()).toBe('none');
  });

  it('keeps a nested entry last when both are added in one commit', () => {
    // Effects run child first, so the nested entry is added before the outer one.
    const tree = (show: boolean) => (
      <PanelNavigationProvider>
        <ActiveTitle />
        {show && (
          <Pusher title='Search'>
            <Pusher title='People' />
          </Pusher>
        )}
      </PanelNavigationProvider>
    );
    const { rerender } = render(tree(false));

    rerender(tree(true));

    expect(active()).toBe('People');
  });

  describe('usePanelNavigationControl', () => {
    let isInControl: (node: EventTarget | null) => boolean = () => false;
    const Reader = () => {
      isInControl = useIsInPanelNavigationControl();
      return null;
    };
    const Control = () => {
      const ref = useRef<HTMLButtonElement | null>(null);
      usePanelNavigationControl(ref);
      return (
        <button ref={ref} type='button'>
          <span>Control</span>
        </button>
      );
    };

    it('counts a registered control and its content while it is mounted', () => {
      const tree = (show: boolean) => (
        <PanelNavigationProvider>
          <Reader />
          {show && <Control />}
          <button type='button'>Other</button>
        </PanelNavigationProvider>
      );
      const { rerender } = render(tree(true));
      const control = screen.getByRole('button', { name: 'Control' });

      expect(isInControl(control)).toBe(true);
      expect(isInControl(screen.getByText('Control'))).toBe(true);
      expect(isInControl(screen.getByRole('button', { name: 'Other' }))).toBe(false);
      expect(isInControl(null)).toBe(false);

      rerender(tree(false));
      expect(isInControl(control)).toBe(false);
    });

    it('registers a control that renders only sometimes while it is there', () => {
      const SometimesControl = ({ show }: { show: boolean }) => {
        const ref = useRef<HTMLButtonElement | null>(null);
        usePanelNavigationControl(ref);
        if (!show) return null;
        return (
          <button ref={ref} type='button'>
            Sometimes
          </button>
        );
      };
      const tree = (show: boolean) => (
        <PanelNavigationProvider>
          <Reader />
          <SometimesControl show={show} />
        </PanelNavigationProvider>
      );
      const { rerender } = render(tree(false));

      rerender(tree(true));
      const control = screen.getByRole('button', { name: 'Sometimes' });
      expect(isInControl(control)).toBe(true);

      rerender(tree(false));
      expect(isInControl(control)).toBe(false);
    });

    it('accepts a node from another window', () => {
      render(
        <PanelNavigationProvider>
          <Reader />
          <Control />
        </PanelNavigationProvider>,
      );
      const control = screen.getByRole('button', { name: 'Control' });
      // A node of another window (here an iframe's), as in a pop-out the chat renders into.
      const frame = document.createElement('iframe');
      document.body.appendChild(frame);
      const foreign = (frame.contentDocument as Document).createElement('span');
      vi.spyOn(control, 'contains').mockImplementation((node) => node === foreign);

      expect(foreign instanceof Node).toBe(false);
      expect(isInControl(foreign)).toBe(true);
      expect(isInControl({} as EventTarget)).toBe(false);
      frame.remove();
    });

    it('does nothing outside a provider', () => {
      render(
        <>
          <Reader />
          <Control />
        </>,
      );

      expect(isInControl(screen.getByRole('button', { name: 'Control' }))).toBe(false);
    });

    it('renders nothing again when a control registers', () => {
      const renders = vi.fn();
      const Header = () => {
        renders(useActivePanelNavigationEntry());
        return null;
      };
      render(
        <PanelNavigationProvider>
          <Header />
          <Control />
        </PanelNavigationProvider>,
      );

      expect(renders).toHaveBeenCalledTimes(1);
    });
  });
});
