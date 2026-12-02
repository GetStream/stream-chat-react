import { useLayoutEffect } from 'react';

import type { RefObject } from 'react';

/** Class of the wrapper each layer of a slot renders in. Everything else in a slot is its base. */
export const SLOT_LAYER_CLASS_NAME = 'str-chat__chat-view__slot-layer';

const HIDDEN_ATTRIBUTES = ['aria-hidden', 'inert', 'style'];

/** The base's own values of what the hook overrides, to give back once nothing covers it. */
type OwnValues = {
  ariaHidden: string | null;
  display: string;
  inert: boolean;
};

const isSlotBaseElement = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement && !node.classList.contains(SLOT_LAYER_CLASS_NAME);

const hideElement = (element: HTMLElement) => {
  element.style.display = 'none';
  element.setAttribute('aria-hidden', 'true');
  element.setAttribute('inert', '');
};

/**
 * Hides a slot's base while a layer covers it, without wrapping the base in an element of the
 * SDK's: the base's own top-level elements get an inline `display: none` (which no stylesheet
 * overrides without `!important`), `aria-hidden` and `inert`, and get their own values back once
 * nothing covers them.
 *
 * While covered, an element the base adds is hidden as it appears, one it removes is forgotten,
 * one it moves keeps its own values, and a change the base makes to one of those values (through its own props) is kept as the
 * value to give back, while the element stays hidden.
 *
 * The base stays mounted throughout, so it keeps its state and scroll position.
 */
export const useHideCoveredSlotBase = (
  sectionRef: RefObject<HTMLElement | null>,
  isCovered: boolean,
) => {
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !isCovered) return;

    const ownValues = new Map<HTMLElement, OwnValues>();
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) => applyRecords(records));

    const hide = (node: Node) => {
      if (!isSlotBaseElement(node) || ownValues.has(node)) return;
      ownValues.set(node, {
        ariaHidden: node.getAttribute('aria-hidden'),
        display: node.style.display,
        inert: node.hasAttribute('inert'),
      });
      hideElement(node);
      observer?.observe(node, { attributeFilter: HIDDEN_ATTRIBUTES, attributes: true });
    };

    // Every record left here is the base's own doing: the hook's writes are taken off the queue
    // right after it makes them. All records are read before any element is hidden again, so one
    // record's re-hiding cannot mask a change another record reports.
    // The DOM reports a moved element as removed and added again, so an element is forgotten only
    // if it has left the section once all records are read; a moved one keeps its own values.
    const applyRecords = (records: MutationRecord[]) => {
      const changed = new Set<HTMLElement>();
      const removed = new Set<Node>();
      records.forEach((record) => {
        if (record.type === 'childList') {
          record.removedNodes.forEach((node) => removed.add(node));
          record.addedNodes.forEach(hide);
          return;
        }
        const element = record.target as HTMLElement;
        const own = ownValues.get(element);
        if (!own) return;
        changed.add(element);
        if (record.attributeName === 'aria-hidden') {
          own.ariaHidden = element.getAttribute('aria-hidden');
        } else if (record.attributeName === 'inert') {
          own.inert = element.hasAttribute('inert');
        } else if (element.style.display !== 'none') {
          own.display = element.style.display;
        }
      });
      removed.forEach((node) => {
        if (node.parentNode !== section) ownValues.delete(node as HTMLElement);
      });
      changed.forEach(hideElement);
      observer?.takeRecords();
    };

    Array.from(section.children).forEach(hide);
    observer?.observe(section, { childList: true });

    return () => {
      if (observer) {
        applyRecords(observer.takeRecords());
        observer.disconnect();
      }
      ownValues.forEach((own, element) => {
        element.style.display = own.display;
        if (own.ariaHidden === null) element.removeAttribute('aria-hidden');
        else element.setAttribute('aria-hidden', own.ariaHidden);
        if (!own.inert) element.removeAttribute('inert');
      });
    };
  }, [isCovered, sectionRef]);
};
