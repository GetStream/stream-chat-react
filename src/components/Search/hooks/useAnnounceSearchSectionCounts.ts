import { useRef } from 'react';
import type { RefObject } from 'react';

import { useInteractionAnnouncements } from '../../Accessibility';
import { useMutationObserver } from '../../UtilityComponents/hooks/useMutationObserver';

const OPTION_SELECTOR = '[role="option"]';

/** A shown section of the sections view, as `useAnnounceSearchSectionCounts` announces it. */
export type SearchSectionCount = {
  /** The section's options on screen. */
  count: number;
  /** The section has rows it doesn't show: more loaded rows than shown, or a next page. */
  more: boolean;
  /** The section's title, "Channels". */
  title: string;
};

export type AnnounceSearchSectionCountsOptions = {
  /**
   * The shown sections, in order: in "See all", only the open one. A failed or hidden section is
   * left out, so it doesn't block the others' counts.
   */
  getSections: () => SearchSectionCount[];
  /** Whether the shown sections have settled: none is loading. Nothing is announced before. */
  isSettled: () => boolean;
  /**
   * Whether a shown section failed. Its failure has its own message, so no options then isn't
   * announced as "No search results found".
   */
  showsFailedSection: () => boolean;
};

/**
 * The sections view's counterpart of `useAnnounceSearchResultCount`: once every shown section has
 * settled, it announces each with its count through the debounced `search.sectionsResultCount`
 * interaction ("Channels, 2 results. Messages, 3 or more results."), and "All results loaded" when
 * none has more. With no option at all, it announces "No search results found" through
 * `search.resultCount`.
 *
 * As there, a mutation that changes no count is skipped, and becoming inactive cancels a pending
 * announcement. Each announcement cancels the other type's pending one: their debounce timers are
 * separate, and an older count must not follow a newer one.
 *
 * Internal: only `SearchSections` uses it, so an app that doesn't opt in doesn't ship it.
 *
 * @param containerRef - Element that contains the sections' options.
 * @param active - Whether to observe and announce, e.g. only while a search query is present.
 * @param options - The shown sections and whether they have settled.
 */
export const useAnnounceSearchSectionCounts = (
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  { getSections, isSettled, showsFailedSection }: AnnounceSearchSectionCountsOptions,
) => {
  const { announceInteraction, cancelInteraction } = useInteractionAnnouncements();
  const lastSignatureRef = useRef<string | null>(null);

  useMutationObserver(
    containerRef,
    () => {
      if (!active) return;
      const count = containerRef.current?.querySelectorAll(OPTION_SELECTOR).length ?? 0;
      if (!isSettled()) {
        if (count === 0) lastSignatureRef.current = null;
        cancelInteraction('search.resultCount');
        cancelInteraction('search.sectionsResultCount');
        return;
      }

      const sections = getSections();
      if (count === 0 && showsFailedSection()) {
        // The search has not found nothing: a section failed and says so.
        lastSignatureRef.current = null;
        cancelInteraction('search.resultCount');
        cancelInteraction('search.sectionsResultCount');
        return;
      }
      if (count === 0 || sections.length === 0) {
        const signature = '0';
        if (signature === lastSignatureRef.current) return;
        lastSignatureRef.current = signature;
        cancelInteraction('search.sectionsResultCount');
        announceInteraction('search.resultCount', { count: 0 });
        return;
      }

      const allResultsLoaded = sections.every(({ more }) => !more);
      // Skip mutations that change no count, such as a row re-rendering in place.
      const signature = `${sections
        .map(({ count, more, title }) => `${title}:${count}:${more}`)
        .join('|')}|${allResultsLoaded}`;
      if (signature === lastSignatureRef.current) return;
      lastSignatureRef.current = signature;
      cancelInteraction('search.resultCount');
      announceInteraction('search.sectionsResultCount', { allResultsLoaded, sections });
    },
    {
      enabled: active,
      onDisconnect: () => {
        lastSignatureRef.current = null;
        cancelInteraction('search.resultCount');
        cancelInteraction('search.sectionsResultCount');
      },
    },
  );
};
