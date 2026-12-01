import { useLayoutEffect } from 'react';

import type { RefObject } from 'react';

/** Class of the wrapper each layer of a slot renders in. Everything else in a slot is its base. */
export const SLOT_LAYER_CLASS_NAME = 'str-chat__chat-view__slot-layer';

type HiddenElementState = {
  ariaHidden: string | null;
  display: string;
  inert: boolean;
};

const isSlotBaseElement = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement && !node.classList.contains(SLOT_LAYER_CLASS_NAME);

/**
 * Hides a slot's base while a layer covers it, without wrapping the base in an element of the
 * SDK's: the base's own top-level elements get an inline `display: none` (which no stylesheet
 * overrides without `!important`), `aria-hidden` and `inert`, and get their previous values back
 * once nothing covers them. An element the base adds while covered is hidden as it appears.
 *
 * The base stays mounted throughout, so it keeps its state and scroll position. A base that
 * renders bare text at its top level cannot be hidden this way.
 */
export const useHideCoveredSlotBase = (
  sectionRef: RefObject<HTMLElement | null>,
  isCovered: boolean,
) => {
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !isCovered) return;

    const hiddenElements = new Map<HTMLElement, HiddenElementState>();
    const hide = (node: Node) => {
      if (!isSlotBaseElement(node) || hiddenElements.has(node)) return;
      hiddenElements.set(node, {
        ariaHidden: node.getAttribute('aria-hidden'),
        display: node.style.display,
        inert: node.hasAttribute('inert'),
      });
      node.style.display = 'none';
      node.setAttribute('aria-hidden', 'true');
      node.setAttribute('inert', '');
    };

    Array.from(section.children).forEach(hide);
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) =>
            records.forEach((record) => record.addedNodes.forEach(hide)),
          );
    observer?.observe(section, { childList: true });

    return () => {
      observer?.disconnect();
      hiddenElements.forEach((previous, element) => {
        // A `display` set since (by the base's own `style`) is the base's to keep.
        if (element.style.display === 'none') element.style.display = previous.display;
        if (previous.ariaHidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', previous.ariaHidden);
        if (!previous.inert) element.removeAttribute('inert');
      });
    };
  }, [isCovered, sectionRef]);
};
