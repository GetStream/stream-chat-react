import { act, renderHook, waitFor } from '@testing-library/react';

import { useHasVerticalOverflow } from '../useHasVerticalOverflow';

// Reports a resize only for an element it observes, as the browser does.
class ControlledResizeObserver {
  static instances: ControlledResizeObserver[] = [];
  observed = new Set<Element>();

  constructor(private readonly callback: ResizeObserverCallback) {
    ControlledResizeObserver.instances.push(this);
  }

  observe = (target: Element) => {
    this.observed.add(target);
  };

  unobserve = (target: Element) => {
    this.observed.delete(target);
  };

  disconnect = () => {
    this.observed.clear();
  };

  resize(target: Element) {
    if (!this.observed.has(target)) return;
    this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
  }
}

const resize = (target: Element) =>
  act(() =>
    ControlledResizeObserver.instances.forEach((observer) => observer.resize(target)),
  );

const createElementWithHeights = (heights: { client: number; scroll: number }) => {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientHeight', { get: () => heights.client });
  Object.defineProperty(element, 'scrollHeight', { get: () => heights.scroll });
  return element;
};

// A scroll container whose only child is stretched to its height, with the content inside that
// child, as in a flex layout.
const createStretchedLayout = (heights: { client: number; scroll: number }) => {
  const element = createElementWithHeights(heights);
  const stretchedChild = document.createElement('div');
  const content = document.createElement('ul');
  stretchedChild.appendChild(content);
  element.appendChild(stretchedChild);
  return { content, element, stretchedChild };
};

describe('useHasVerticalOverflow', () => {
  beforeEach(() => {
    ControlledResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports no overflow without an element', () => {
    const { result } = renderHook(() => useHasVerticalOverflow(null));
    expect(result.current).toBe(false);
  });

  it('reports no overflow while the content fits the element', () => {
    const element = createElementWithHeights({ client: 300, scroll: 300 });
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(false);
  });

  it('ignores a subpixel difference between the content and the element', () => {
    const element = createElementWithHeights({ client: 300, scroll: 301 });
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(false);
  });

  it('reports overflow while the content is taller than the element', () => {
    const element = createElementWithHeights({ client: 300, scroll: 900 });
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(true);
  });

  it('follows the element as it is resized', () => {
    const heights = { client: 300, scroll: 600 };
    const element = createElementWithHeights(heights);
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(true);

    heights.client = 700;
    resize(element);
    expect(result.current).toBe(false);
  });

  it('follows content that grows and shrinks inside a child stretched to the element', () => {
    const heights = { client: 300, scroll: 300 };
    const { content, element } = createStretchedLayout(heights);
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(false);

    // An image loads: only the content resizes, the stretched child keeps its size.
    heights.scroll = 900;
    resize(content);
    expect(result.current).toBe(true);

    heights.scroll = 200;
    resize(content);
    expect(result.current).toBe(false);
  });

  it('re-measures when elements are added deep in its subtree', async () => {
    const heights = { client: 300, scroll: 300 };
    const { content, element } = createStretchedLayout(heights);
    const { result } = renderHook(() => useHasVerticalOverflow(element));

    // A message arrives.
    heights.scroll = 900;
    content.appendChild(document.createElement('li'));

    await waitFor(() => {
      expect(result.current).toBe(true);
    });
  });

  it('observes a child that replaces another', async () => {
    const heights = { client: 300, scroll: 300 };
    const { element, stretchedChild } = createStretchedLayout(heights);
    const { result } = renderHook(() => useHasVerticalOverflow(element));

    // The messages replace the empty state.
    const replacement = document.createElement('div');
    element.replaceChild(replacement, stretchedChild);
    await waitFor(() => {
      expect(ControlledResizeObserver.instances[0].observed.has(replacement)).toBe(true);
    });

    heights.scroll = 900;
    resize(replacement);
    expect(result.current).toBe(true);
  });

  it('reports no overflow once the element is gone', () => {
    const element = createElementWithHeights({ client: 300, scroll: 900 });
    const { rerender, result } = renderHook(
      ({ target }: { target: HTMLElement | null }) => useHasVerticalOverflow(target),
      { initialProps: { target: element as HTMLElement | null } },
    );
    expect(result.current).toBe(true);

    rerender({ target: null });
    expect(result.current).toBe(false);
  });

  it('stops observing when unmounted', () => {
    const element = createElementWithHeights({ client: 300, scroll: 300 });
    const { unmount } = renderHook(() => useHasVerticalOverflow(element));
    const [observer] = ControlledResizeObserver.instances;
    expect(observer.observed.size).toBeGreaterThan(0);

    unmount();
    expect(observer.observed.size).toBe(0);
  });

  it('reports overflow where the size cannot be followed', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const element = createElementWithHeights({ client: 300, scroll: 300 });
    const { result } = renderHook(() => useHasVerticalOverflow(element));
    expect(result.current).toBe(true);
  });
});
