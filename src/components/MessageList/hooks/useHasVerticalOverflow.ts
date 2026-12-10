import { useEffect, useState } from 'react';

// Subpixel layout can leave scrollHeight a pixel above clientHeight in a container that does not scroll.
const hasVerticalOverflow = (element: HTMLElement) =>
  element.scrollHeight - element.clientHeight > 1;

// The elements whose size follows the content: the element's children, and their children. A child
// can be stretched to the element's size (a flex item, say), so it keeps its size while the content
// inside it grows; its own children do not.
const getContentElements = (element: HTMLElement) =>
  Array.from(element.children).flatMap((child) => [child, ...Array.from(child.children)]);

/**
 * Reports whether `element`'s content is taller than the element, i.e. whether it can scroll
 * vertically. It is re-measured when the element, one of its children or one of their children
 * resizes, and when elements are added to or removed from its subtree.
 *
 * Where `ResizeObserver` is not available the size cannot be followed, so the element is reported
 * as overflowing.
 */
export const useHasVerticalOverflow = (element: HTMLElement | null) => {
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    if (!element) {
      setOverflowing(false);
      return;
    }
    if (typeof ResizeObserver === 'undefined') {
      setOverflowing(true);
      return;
    }

    const measure = () => setOverflowing(hasVerticalOverflow(element));

    const resizeObserver = new ResizeObserver(measure);
    const observeElementAndContent = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(element);
      getContentElements(element).forEach((contentElement) =>
        resizeObserver.observe(contentElement),
      );
    };

    // Added or removed elements (e.g. messages, or the messages replacing an empty state) change
    // the content's height, and a replaced element has to be observed anew.
    const mutationObserver =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver(() => {
            observeElementAndContent();
            measure();
          });

    observeElementAndContent();
    mutationObserver?.observe(element, { childList: true, subtree: true });
    measure();

    return () => {
      resizeObserver.disconnect();
      mutationObserver?.disconnect();
    };
  }, [element]);

  return overflowing;
};
