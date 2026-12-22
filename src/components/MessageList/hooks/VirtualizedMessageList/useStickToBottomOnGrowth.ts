import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

type ScrollSnapshot = { atBottom: boolean; scrollHeight: number; scrollTop: number };

/** Frames after a height change in which the list is kept at its bottom. */
const PIN_CHECK_FRAMES = 3;

/** Input events that may scroll a list; see isScrollInput for which of them do. */
const READER_INPUT_EVENTS = ['wheel', 'touchmove', 'keydown', 'pointerdown'] as const;

/** Keys that scroll a list whose content (or the list itself) has focus. */
const SCROLL_KEYS = new Set([
  ' ',
  'ArrowDown',
  'ArrowUp',
  'End',
  'Home',
  'PageDown',
  'PageUp',
]);

const isEditable = (target: Element) =>
  target.closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"]',
  ) !== null;

// Whether an input event is a reader scrolling the list, as opposed to using its content: a click
// or tap on a message action, typing, a key that activates a button. A wheel turn and a touch
// that moves scroll; a press scrolls only on the scroller itself (its scrollbar); a key scrolls
// when it is a scrolling key outside a text field (and, for the space bar, outside a control).
const isScrollInput = (event: Event, scroller: Element) => {
  if (event.type === 'wheel' || event.type === 'touchmove') return true;
  if (event.type === 'pointerdown') return event.target === scroller;
  if (event.type !== 'keydown') return false;
  const { key, target } = event as KeyboardEvent;
  if (!SCROLL_KEYS.has(key)) return false;
  if (!(target instanceof Element) || target === scroller) return true;
  if (isEditable(target)) return false;
  return key !== ' ' || target.closest('button, a[href], [role="button"]') === null;
};

/** How long after reader input the next scroll counts as the reader's. */
const READER_INPUT_SCROLL_WINDOW_MS = 300;

// Whether a scroll moved the list in the direction its height changed, by no more than that: the
// list compensating for content that grew (or shrank) above the viewport, not a reader.
const isCompensatingScroll = (previous: ScrollSnapshot, next: ScrollSnapshot) => {
  const moved = next.scrollTop - previous.scrollTop;
  const grew = next.scrollHeight - previous.scrollHeight;
  return (
    grew !== 0 &&
    Math.sign(moved) === Math.sign(grew) &&
    Math.abs(moved) <= Math.abs(grew) + 1
  );
};

// The list's own scroll element; a window has no `scrollTop` and is left alone. Duck-typed, as a
// scroller from another window (a popout) is no instance of this window's `HTMLElement`, and a
// server render has no `HTMLElement` at all.
const asScrollElement = (scroller: HTMLElement | Window | null) =>
  scroller && 'scrollTop' in scroller ? scroller : null;

export type UseStickToBottomOnGrowthParams = {
  /**
   * False while new items must not scroll the list: an older window (a page of newer messages
   * loads at its bottom, below the reader), `suppressAutoscroll`. Growth that comes with a change
   * of `itemCount` is then left alone, as it is when this turns true with that change (the last
   * newer page of an older window). Growth of the items already shown (one measuring taller, an
   * image loading) still keeps the reader at the bottom.
   */
  followNewItems: boolean;
  /** Number of items in the list, to tell new items from items that grew. */
  itemCount: number;
  /**
   * True while Virtuoso keeps the list hidden to position it (react-virtuoso 4, on mount and after
   * a jump): the list is going where Virtuoso takes it, and is left alone meanwhile.
   */
  listHiddenRef?: RefObject<boolean>;
  /**
   * Identifies the list; a change means it was remounted (a jump), and the new list positions
   * itself: nothing known about the previous one (at the bottom, a pin in progress) carries over.
   */
  listKey: unknown;
  /** The element Virtuoso scrolls; a window scroller is left alone, and so is `null`. */
  scroller: HTMLElement | Window | null;
  /** Distance from the bottom, in pixels, that still counts as being at the bottom. */
  threshold: number;
};

/**
 * Keeps a list that sits at its bottom there while its content changes height: a message rendered
 * for the first time measures taller (or shorter) than estimated, an image loads, a reply streams
 * in. Virtuoso keeps the scroll offset in those cases (or over-compensates it), which leaves the
 * reader short of the latest message.
 *
 * Whether the list sits at its bottom is taken from the last scroll, so a growth, which fires no
 * scroll event, does not change it. Returns the handler for Virtuoso's `totalListHeightChanged`.
 * Only the list's own scroller is moved; a window or custom scroll parent scrolls the page, which
 * the list does not own.
 */
export const useStickToBottomOnGrowth = ({
  followNewItems,
  itemCount,
  listHiddenRef,
  listKey,
  scroller,
  threshold,
}: UseStickToBottomOnGrowthParams) => {
  const element = asScrollElement(scroller);
  const atBottomRef = useRef(false);
  // The geometry at the last two scroll events, to tell the list's own compensation from a reader.
  const lastScrollRef = useRef<ScrollSnapshot | null>(null);
  const previousScrollRef = useRef<ScrollSnapshot | null>(null);
  const lastHeightRef = useRef(0);
  const frameRef = useRef<number | null>(null);
  // The pin in progress: where the list was when it started, and how far the height changes since
  // then can move it without the reader (see the callback below).
  const pinRef = useRef<{
    explainedMove: number;
    /** The offset the last check left the list at. */
    lastTop: number;
    scrollTopAtStart: number;
  } | null>(null);
  // New items arrived while they are not to be followed: the growth that follows (those items
  // measuring in) is theirs, so the list keeps still until the reader scrolls again. Input alone (a
  // click on a message action) is no scroll, and a scroll the list makes to compensate for that
  // growth is not the reader's. Noted while
  // rendering, as Virtuoso (a child) reports the new height from its layout effects, before any of
  // this component's effects run; repeating it in a StrictMode double render changes nothing.
  const holdUntilScrollRef = useRef(false);
  // New items arrived that are followed: Virtuoso scrolls to them with the configured behavior
  // (`followOutput`), which a pin would cut short. Growth is left to it until that scroll starts.
  const followScrollPendingRef = useRef(false);
  const itemCountRef = useRef(itemCount);
  const followNewItemsRef = useRef(followNewItems);
  // When the reader last gave input that may scroll the list, until a scroll follows it: only that
  // scroll is the reader's. A later one (the list compensating a new message) is not.
  const readerInputAtRef = useRef<number | null>(null);
  if (itemCount > itemCountRef.current) {
    if (followNewItems && followNewItemsRef.current)
      followScrollPendingRef.current = true;
    else holdUntilScrollRef.current = true;
  }
  itemCountRef.current = itemCount;
  followNewItemsRef.current = followNewItems;

  // A remounted list starts over. Reset while rendering, as the new list reports its first heights
  // from its layout effects, before this component's effects run; repeating it changes nothing.
  const listKeyRef = useRef(listKey);
  if (listKeyRef.current !== listKey) {
    listKeyRef.current = listKey;
    atBottomRef.current = false;
    lastScrollRef.current = null;
    previousScrollRef.current = null;
    lastHeightRef.current = 0;
    holdUntilScrollRef.current = false;
    followScrollPendingRef.current = false;
    pinRef.current = null;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }

  useEffect(() => {
    if (!element) return;
    const readSnapshot = (): ScrollSnapshot => {
      atBottomRef.current =
        element.scrollHeight - element.scrollTop - element.clientHeight <= threshold;
      return {
        atBottom: atBottomRef.current,
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
      };
    };
    const onScroll = () => {
      followScrollPendingRef.current = false;
      const next = readSnapshot();
      const last = lastScrollRef.current;
      const inputAt = readerInputAtRef.current;
      readerInputAtRef.current = null;
      const byReader =
        inputAt !== null && performance.now() - inputAt <= READER_INPUT_SCROLL_WINDOW_MS;
      if (byReader || !last || !isCompensatingScroll(last, next)) {
        holdUntilScrollRef.current = false;
      }
      previousScrollRef.current = last;
      lastScrollRef.current = next;
    };
    // A reader scrolling takes over: a pin scheduled for an earlier growth must not pull them back,
    // even when their first scroll is still within what that growth could explain. The hold on new
    // items is released only by the scroll that follows (see onScroll).
    const onReaderInput = (event: Event) => {
      if (!isScrollInput(event, element)) return;
      readerInputAtRef.current = performance.now();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      pinRef.current = null;
    };
    // Seeds the geometry when subscribing (a new scroller, a new threshold). That is no scroll: it
    // must not release the hold on new messages, nor use up a reader's input.
    previousScrollRef.current = lastScrollRef.current;
    lastScrollRef.current = readSnapshot();
    // Capture: runs before Virtuoso's own scroll listener, which renders the newly revealed items at
    // once and so changes the height this reads. What counts is where the reader scrolled to.
    element.addEventListener('scroll', onScroll, { capture: true, passive: true });
    READER_INPUT_EVENTS.forEach((type) =>
      element.addEventListener(type, onReaderInput, { capture: true, passive: true }),
    );
    return () => {
      element.removeEventListener('scroll', onScroll, { capture: true });
      READER_INPUT_EVENTS.forEach((type) =>
        element.removeEventListener(type, onReaderInput, { capture: true }),
      );
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      pinRef.current = null;
    };
  }, [element, threshold]);

  // Whether the last scroll moved the list in the direction its height changed, by no more than
  // that, from a position at the bottom: the list compensating for content growing (or shrinking)
  // above the viewport, which fires a scroll event before the new height is reported. A reader
  // scrolling up moves against the growth, or further than it.
  const isLayoutCompensation = useCallback(() => {
    const previous = previousScrollRef.current;
    const last = lastScrollRef.current;
    // An empty list (no taller than its viewport) has nothing to compensate: a list mounting empty
    // is "at the bottom", and its first move is Virtuoso positioning it as the messages arrive.
    if (!previous?.atBottom || !last || !element) return false;
    if (previous.scrollHeight <= element.clientHeight) return false;
    return isCompensatingScroll(previous, last);
  }, [element]);

  return useCallback(
    (height: number) => {
      const previousHeight = lastHeightRef.current;
      lastHeightRef.current = height;
      // The first report is the list's own initial layout, which Virtuoso positions itself.
      if (previousHeight === 0) return;
      const change = height - previousHeight;
      if (change === 0 || !element) return;
      // Nothing to scroll in a list that still fits its viewport: no follow scroll will come.
      if (height <= element.clientHeight) followScrollPendingRef.current = false;
      if (
        holdUntilScrollRef.current ||
        followScrollPendingRef.current ||
        listHiddenRef?.current
      ) {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        pinRef.current = null;
        return;
      }
      // Virtuoso reports the new height before the DOM has it, and may compensate the scroll offset
      // for it a frame later: when content at the bottom measures shorter than estimated, the browser
      // clamps the offset and Virtuoso then subtracts the difference again, which leaves a gap. The
      // messages revealed by a scroll re-measure over several frames, each report moving the list
      // again. So the list is checked over the next few frames and pinned whenever it is short of the
      // bottom; a report during a pin extends it. It stops when the list moved up by more than the
      // height changes since it started could explain (twice each, as Virtuoso may compensate a
      // change twice), or when something moved it down short of the bottom (a jump, a positioning
      // scroll): neither is the list's own compensation. A reader scrolling away gives input, which
      // ends the pin at once (see onReaderInput).
      const pin = pinRef.current;
      if (pin && element.scrollTop <= pin.lastTop + 1) {
        pin.explainedMove += 2 * Math.abs(change);
      } else {
        pinRef.current = null;
        if (!atBottomRef.current && !isLayoutCompensation()) return;
        pinRef.current = {
          explainedMove: 2 * Math.abs(change) + threshold,
          lastTop: element.scrollTop,
          scrollTopAtStart: element.scrollTop,
        };
      }
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      let framesLeft = PIN_CHECK_FRAMES;
      const check = () => {
        frameRef.current = null;
        const current = pinRef.current;
        // New items may have arrived since this was scheduled, or the list is being positioned again.
        if (
          !current ||
          holdUntilScrollRef.current ||
          followScrollPendingRef.current ||
          listHiddenRef?.current
        ) {
          pinRef.current = null;
          return;
        }
        const short = element.scrollHeight - element.scrollTop - element.clientHeight > 1;
        if (
          current.scrollTopAtStart - element.scrollTop > current.explainedMove ||
          (short && element.scrollTop > current.lastTop + 1)
        ) {
          pinRef.current = null;
          return;
        }
        if (short) {
          // From here on the list's movement is measured from where this pin left it, against what
          // is left of the allowance once the movement tolerated so far is taken off it: a jump that
          // moves the list up from the pinned bottom is not mistaken for compensation and undone.
          const tolerated = Math.max(0, current.scrollTopAtStart - element.scrollTop);
          element.scrollTop = element.scrollHeight;
          current.explainedMove = Math.max(threshold, current.explainedMove - tolerated);
          current.scrollTopAtStart = element.scrollTop;
        }
        current.lastTop = element.scrollTop;
        framesLeft -= 1;
        if (framesLeft > 0) frameRef.current = requestAnimationFrame(check);
        else pinRef.current = null;
      };
      frameRef.current = requestAnimationFrame(check);
    },
    [element, isLayoutCompensation, listHiddenRef, threshold],
  );
};
