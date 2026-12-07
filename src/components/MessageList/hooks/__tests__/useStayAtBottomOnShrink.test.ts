import { renderHook } from '@testing-library/react';

import { useStayAtBottomOnShrink } from '../MessageList/useStayAtBottomOnShrink';
import { ResizeObserverMock } from '../../../../mock-builders/browser';

type FakeListElement = {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
};

const CLIENT_HEIGHT = 640;
const SCROLL_HEIGHT = 1300;
const SCROLLED_UP_THRESHOLD = 200;
const COMPOSER_GROWTH = 72;

const createListElement = ({
  distanceFromBottom = 0,
}: { distanceFromBottom?: number } = {}): FakeListElement => ({
  clientHeight: CLIENT_HEIGHT,
  scrollHeight: SCROLL_HEIGHT,
  scrollTop: SCROLL_HEIGHT - CLIENT_HEIGHT - distanceFromBottom,
});

const getDistanceFromBottom = (listElement: FakeListElement) =>
  listElement.scrollHeight - listElement.scrollTop - listElement.clientHeight;

const renderStayAtBottom = ({
  isPaused = () => false,
  listElement,
}: {
  isPaused?: () => boolean;
  listElement: FakeListElement;
}) =>
  renderHook(() =>
    useStayAtBottomOnShrink({
      isPaused,
      listElement: listElement as unknown as HTMLElement,
      scrolledUpThreshold: SCROLLED_UP_THRESHOLD,
    }),
  );

const resizeList = (listElement: FakeListElement, clientHeight: number) => {
  listElement.clientHeight = clientHeight;
  const observer = ResizeObserverMock.observers[ResizeObserverMock.observers.length - 1];
  observer.cb([], observer as unknown as ResizeObserver);
};

describe('useStayAtBottomOnShrink', () => {
  beforeAll(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    ResizeObserverMock.observers = [];
  });

  it('keeps a list at the bottom when it gets shorter', () => {
    const listElement = createListElement();
    renderStayAtBottom({ listElement });

    resizeList(listElement, CLIENT_HEIGHT - COMPOSER_GROWTH);

    expect(getDistanceFromBottom(listElement)).toBe(0);
  });

  it('keeps the distance from the bottom of a list scrolled up less than the threshold', () => {
    const listElement = createListElement({ distanceFromBottom: 50 });
    renderStayAtBottom({ listElement });

    resizeList(listElement, CLIENT_HEIGHT - COMPOSER_GROWTH);

    expect(getDistanceFromBottom(listElement)).toBe(50);
  });

  it('leaves a list scrolled up past the threshold where it is', () => {
    const listElement = createListElement({ distanceFromBottom: SCROLLED_UP_THRESHOLD });
    const { scrollTop } = listElement;
    renderStayAtBottom({ listElement });

    resizeList(listElement, CLIENT_HEIGHT - COMPOSER_GROWTH);

    expect(listElement.scrollTop).toBe(scrollTop);
  });

  it('does not scroll a list that gets taller', () => {
    const listElement = createListElement();
    const { scrollTop } = listElement;
    renderStayAtBottom({ listElement });

    resizeList(listElement, CLIENT_HEIGHT + COMPOSER_GROWTH);

    expect(listElement.scrollTop).toBe(scrollTop);
  });

  it('measures each shrink from the previous height', () => {
    const listElement = createListElement();
    renderStayAtBottom({ listElement });

    resizeList(listElement, CLIENT_HEIGHT - COMPOSER_GROWTH);
    resizeList(listElement, CLIENT_HEIGHT - 2 * COMPOSER_GROWTH);

    expect(getDistanceFromBottom(listElement)).toBe(0);
  });

  it('does not scroll while paused', () => {
    const listElement = createListElement();
    const { scrollTop } = listElement;
    renderStayAtBottom({ isPaused: () => true, listElement });

    resizeList(listElement, CLIENT_HEIGHT - COMPOSER_GROWTH);

    expect(listElement.scrollTop).toBe(scrollTop);
  });

  it('stops observing the list on unmount', () => {
    const listElement = createListElement();
    const { unmount } = renderStayAtBottom({ listElement });
    const observer =
      ResizeObserverMock.observers[ResizeObserverMock.observers.length - 1];

    unmount();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(observer.active).toBe(false);
  });
});
