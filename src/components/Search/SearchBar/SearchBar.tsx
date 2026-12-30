import clsx from 'clsx';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getMaxQueryLength, limitQuery } from './queryLength';
import { useSearchContext } from '../SearchContext';
import { useSearchQueriesInProgress } from '../hooks';
import { claimEscape } from '../../../a11y/a11yUtils';
import { useInteractionAnnouncements } from '../../Accessibility';
import { useComponentContextIcons, useTranslationContext } from '../../../context';
import { useIsInPanelNavigationControl } from '../../../context/PanelNavigationContext';
import { useStateStore } from '../../../store';
import { Button } from '../../../components';

import type { SearchControllerState } from 'stream-chat';

const searchControllerStateSelector = (nextValue: SearchControllerState) => ({
  isActive: nextValue.isActive,
  searchQuery: nextValue.searchQuery,
});

export const SearchBar = () => {
  const { t } = useTranslationContext();
  const { IconSearch, IconXCircle } = useComponentContextIcons();
  const { announceInteraction } = useInteractionAnnouncements();
  const {
    containerRef,
    disabled,
    exitSearchOnInputBlur,
    hintId,
    inputProps,
    placeholder,
    searchController,
  } = useSearchContext();
  const queriesInProgress = useSearchQueriesInProgress(searchController);
  // The panel's controls of the search's view, such as the back button of "See all" in the panel's
  // header, sit outside the search's container but belong to it.
  const isInPanelNavigationControl = useIsInPanelNavigationControl();

  const [input, setInput] = useState<HTMLInputElement | null>(null);
  // Whether the latest pointerdown landed inside the widget. A blur with a null `relatedTarget`
  // means either focus left the widget or a non-focusable descendant (icon, padding) was pressed;
  // only the first should collapse search.
  const pointerDownInsideRef = useRef(false);
  const { isActive, searchQuery } = useStateStore(
    searchController.state,
    searchControllerStateSelector,
  );
  // The hint describes the empty field while search is active; only the sections view draws it.
  const describedBy =
    [inputProps?.['aria-describedby'], isActive && !searchQuery ? hintId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;

  const isInsideSearch = useCallback(
    (target: EventTarget | null) =>
      !!containerRef.current?.contains(target as Node | null) ||
      isInPanelNavigationControl(target),
    [containerRef, isInPanelNavigationControl],
  );

  const exitSearchOnEscape = useCallback(
    (event: KeyboardEvent | React.KeyboardEvent) => {
      if (!isActive || !claimEscape(event)) return;
      searchController.exit();
      // Keep focus on the input rather than letting it drop to the body.
      input?.focus();
    },
    [input, isActive, searchController],
  );

  const wasLastPressInsideRef = useRef(false);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const isInside = isInsideSearch(event.target);
      pointerDownInsideRef.current = isInside;
      wasLastPressInsideRef.current = isInside;
    };
    // Capture phase, so it runs before the input's blur.
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [isInsideSearch]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isFocusLostByPressInside =
        event.target === document.body && wasLastPressInsideRef.current;
      if (isInsideSearch(event.target) || isFocusLostByPressInside) {
        exitSearchOnEscape(event);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exitSearchOnEscape, isInsideSearch]);

  return (
    <div
      className='str-chat__search-bar'
      data-testid='search-bar'
      onKeyDown={exitSearchOnEscape}
      role='search'
    >
      <div
        className={clsx('str-chat__search-bar__input-wrapper', {
          'str-chat__search-bar__input-wrapper--active': isActive,
        })}
      >
        <IconSearch />
        <input
          {...inputProps}
          aria-describedby={describedBy}
          aria-label={t('common.search.ariaLabel', 'Search')}
          className={clsx('str-chat__search-bar__input', inputProps?.className)}
          data-testid='search-input'
          disabled={disabled}
          onBlur={({ relatedTarget }) => {
            // Exit only when focus leaves the widget. Moving to a control inside it (results,
            // filter buttons, clear, Cancel) must not collapse search; Cancel exits through its own
            // activation (WCAG 3.2.1).
            if (!exitSearchOnInputBlur) return;
            const focusMovedInside =
              !!containerRef.current?.contains(relatedTarget) ||
              isInPanelNavigationControl(relatedTarget);
            // A null relatedTarget also occurs when a non-focusable element inside the widget is
            // pressed; the preceding pointerdown tells the two cases apart.
            const pressedInside = relatedTarget === null && pointerDownInsideRef.current;
            pointerDownInsideRef.current = false;
            if (!focusMovedInside && !pressedInside) {
              searchController.exit();
            }
          }}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
            // Activate on input, not on focus (WCAG 3.2.1: focusing a control must not change
            // context). `search()` runs against the active sources, so activate first; `activate()`
            // is idempotent.
            if (event.target.value) {
              searchController.activate();
              // Read after `activate()`: pasting into the empty field turns the sources on first.
              const { searchQuery: currentQuery, sources: currentSources } =
                searchController.state.getLatestValue();
              const query = limitQuery(
                event.target.value,
                getMaxQueryLength(currentSources),
              );
              // At the limit, another key cuts back to the same text: nothing to search again.
              if (query === currentQuery) return;
              searchController.search(query);
            } else {
              searchController.clear();
            }
          }}
          placeholder={placeholder ?? t('common.search.ariaLabel', 'Search')}
          ref={setInput}
          type='text'
          value={searchQuery}
        />
        {searchQuery && (
          <Button
            appearance='ghost'
            aria-label={t('search.bar.clearSearch.ariaLabel', 'Clear search')}
            circular
            className='str-chat__search-bar__clear-button'
            data-testid='clear-input-button'
            disabled={queriesInProgress.length > 0} // no clearing while a query is in progress
            onClick={() => {
              searchController.clear();
              input?.focus();
              announceInteraction('search.cleared');
            }}
            size='xs'
            variant='secondary'
          >
            <IconXCircle />
          </Button>
        )}
      </div>
      {isActive && (
        <Button
          appearance='ghost'
          aria-label={t('search.bar.exitSearch.ariaLabel', 'Exit search')}
          className='str-chat__search-bar__exit-search-button'
          data-testid='search-bar-button'
          onClick={() => {
            searchController.exit();
            // Return focus to the input so navigation continues from there.
            input?.focus();
          }}
          size='sm'
          variant='secondary'
        >
          {t('common.cancel.label', 'Cancel')}
        </Button>
      )}
    </div>
  );
};
