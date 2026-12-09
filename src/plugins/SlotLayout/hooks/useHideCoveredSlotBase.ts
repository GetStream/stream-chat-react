import { useLayoutEffect } from 'react';

import type { RefObject } from 'react';

/** Class of the wrapper each layer of a slot renders in. Everything else in a slot is its base. */
export const SLOT_LAYER_CLASS_NAME = 'str-chat__chat-view__slot-layer';

/** A top-level element of a slot's base: anything with an inline style, HTML or SVG. */
type BaseElement = HTMLElement | SVGElement;

const isSlotBaseElement = (node: Node): node is BaseElement =>
  (node instanceof HTMLElement || node instanceof SVGElement) &&
  !node.classList.contains(SLOT_LAYER_CLASS_NAME);

/**
 * While covered, hides the base's top-level elements with an inline `display: none` (no stylesheet
 * overrides it without `!important`) and gives each its own `display` back after. Elements added
 * while covered are hidden; elements that leave the slot get their `display` back.
 */
export const useHideCoveredSlotBase = (
  sectionRef: RefObject<HTMLElement | null>,
  isCovered: boolean,
) => {
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section || !isCovered) return;

    // Each hidden element's own inline `display`, to give back once nothing covers it.
    const ownDisplays = new Map<BaseElement, string>();
    const observer =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver((records) => applyRecords(records));

    const hide = (node: Node) => {
      if (!isSlotBaseElement(node) || ownDisplays.has(node)) return;
      ownDisplays.set(node, node.style.display);
      node.style.display = 'none';
      observer?.observe(node, { attributeFilter: ['style'], attributes: true });
    };

    const restore = (element: BaseElement) => {
      element.style.display = ownDisplays.get(element) ?? '';
      ownDisplays.delete(element);
    };

    // All records are read before re-hiding, since a move shows up as a removal and an add.
    const applyRecords = (records: MutationRecord[]) => {
      const changed = new Set<BaseElement>();
      const removed = new Set<Node>();
      records.forEach((record) => {
        if (record.type === 'childList') {
          record.removedNodes.forEach((node) => removed.add(node));
          record.addedNodes.forEach(hide);
          return;
        }
        const element = record.target as BaseElement;
        if (!ownDisplays.has(element)) return;
        changed.add(element);
        // Another style change leaves the hook's `none` in place, so it is not the base's own.
        if (element.style.display !== 'none')
          ownDisplays.set(element, element.style.display);
      });
      removed.forEach((node) => {
        if (node.parentNode !== section && ownDisplays.has(node as BaseElement)) {
          restore(node as BaseElement);
        }
      });
      changed.forEach((element) => {
        if (ownDisplays.has(element)) element.style.display = 'none';
      });
      // Drops the records of the hook's own writes, so only the base's changes come back.
      observer?.takeRecords();
    };

    Array.from(section.children).forEach(hide);
    observer?.observe(section, { childList: true });

    return () => {
      if (observer) {
        applyRecords(observer.takeRecords());
        observer.disconnect();
      }
      Array.from(ownDisplays.keys()).forEach(restore);
    };
  }, [isCovered, sectionRef]);
};
