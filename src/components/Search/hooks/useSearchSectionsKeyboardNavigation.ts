import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

import { useSearchResultsKeyboardNavigation } from './useSearchResultsKeyboardNavigation';

const OPTION_SELECTOR = '[role="option"]';
const SECTION_SELECTOR = '[data-search-section-type]';
const BACK_ROW_SELECTOR = '.str-chat__search-section__back-row';
const SECTION_CONTROL_SELECTOR =
  '.str-chat__search-section__see-all, .str-chat__search-section__retry-button';

const getOptions = (element: Element | null | undefined) =>
  Array.from(element?.querySelectorAll<HTMLElement>(OPTION_SELECTOR) ?? []);

/**
 * Keyboard navigation for the search sections. ArrowUp, ArrowDown, Home and End rove the result
 * options across the sections, with today's search results' settings. On a section's own control ("See
 * all", "Try again"), Up and Down stay with that section: Down moves to its first option, or to
 * the next section's when it has none, and Up to the previous section's last option. Up in the
 * first section is left to the browser.
 *
 * @param containerRef - The results area, which holds the sections.
 * @returns An object with the `onKeyDown` handler to attach to the container.
 */
export const useSearchSectionsKeyboardNavigation = (
  containerRef: RefObject<HTMLElement | null>,
) => {
  // Every other key works as in today's results.
  const { onKeyDown: onListboxKeyDown } =
    useSearchResultsKeyboardNavigation(containerRef);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const container = containerRef.current;
    const active = document.activeElement;
    // The back button isn't a section control: in "See all" outside a panel, the section's own back
    // row renders inside it, and the arrow keys leave it alone.
    if (active instanceof Element && active.closest(BACK_ROW_SELECTOR)) return;
    if (
      container &&
      active instanceof HTMLElement &&
      container.contains(active) &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
      active.matches(SECTION_CONTROL_SELECTOR)
    ) {
      const sections = Array.from(
        container.querySelectorAll<HTMLElement>(SECTION_SELECTOR),
      );
      const section = active.closest<HTMLElement>(SECTION_SELECTOR);
      const index = section ? sections.indexOf(section) : -1;
      let target: HTMLElement | undefined;
      if (event.key === 'ArrowDown') {
        target = sections
          .slice(Math.max(index, 0))
          .map((candidate) => getOptions(candidate)[0])
          .find(Boolean);
      } else if (index > 0) {
        target = sections
          .slice(0, index)
          .reverse()
          .map((candidate) => {
            const options = getOptions(candidate);
            return options[options.length - 1];
          })
          .find(Boolean);
      }
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        target.focus();
      }
      return;
    }
    onListboxKeyDown(event);
  };

  return { onKeyDown };
};
