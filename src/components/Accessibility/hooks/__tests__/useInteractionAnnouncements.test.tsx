import { renderHook } from '@testing-library/react';

import { useInteractionAnnouncements } from '../useInteractionAnnouncements';

// Mirrors i18next: renders the inline English `defaultValue` (positional, or the `defaultValue_one`
// / `_other` plural forms) and interpolates `{{ variable }}`. Inlined because `vi.hoisted` runs
// before imports.
const { announceMock, tMock } = vi.hoisted(() => ({
  announceMock: vi.fn(),
  tMock: vi.fn((key: string, second?: unknown, third?: unknown) => {
    const defaultValue = typeof second === 'string' ? second : undefined;
    const options = ((typeof second === 'object' ? second : third) ?? {}) as Record<
      string,
      unknown
    >;
    let template = defaultValue;
    if (template === undefined && typeof options.count === 'number') {
      template = (
        options.count === 1 ? options.defaultValue_one : options.defaultValue_other
      ) as string | undefined;
    }
    template ??= options.defaultValue as string | undefined;
    template ??= key;
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, name: string) => {
      const value = options[name];
      return value === undefined || value === null ? whole : String(value);
    });
  }),
}));

vi.mock('../../useAriaLiveAnnouncer', () => ({
  useAriaLiveAnnouncer: () => announceMock,
}));

vi.mock('../../../../context/TranslationContext', () => ({
  useTranslationContext: () => ({ t: tMock }),
}));

describe('useInteractionAnnouncements', () => {
  beforeEach(() => {
    announceMock.mockClear();
    tMock.mockClear();
  });

  it('returns a stable announceInteraction callback across renders', () => {
    const { rerender, result } = renderHook(() => useInteractionAnnouncements());
    const first = result.current.announceInteraction;
    rerender();
    expect(result.current.announceInteraction).toBe(first);
  });

  it('announces "Giphy sent" with polite priority', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('giphy.sent');
    expect(announceMock).toHaveBeenCalledWith('Giphy sent', { priority: 'polite' });
  });

  it('announces "Giphy canceled" with polite priority', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('giphy.canceled');
    expect(announceMock).toHaveBeenCalledWith('Giphy canceled', { priority: 'polite' });
  });

  it('announces "Poll sent" with polite priority', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('poll.sent');
    expect(announceMock).toHaveBeenCalledWith('Poll sent', { priority: 'polite' });
  });

  it('announces a removed poll option by name with polite priority', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('poll.optionRemoved', { option: 'First option' });
    expect(announceMock).toHaveBeenCalledWith('Removed option First option', {
      priority: 'polite',
    });
  });

  it('announces picking up a poll option assertively', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('poll.optionPickedUp', { option: 'First option' });
    expect(announceMock).toHaveBeenCalledWith(
      'Picked up "First option". Use arrow keys to reorder. Press Space or Tab to drop.',
      { priority: 'assertive' },
    );
  });

  it('announces dropping a poll option at its new position assertively', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('poll.optionDropped', {
      option: 'First option',
      position: 2,
    });
    expect(announceMock).toHaveBeenCalledWith('Dropped "First option" at position 2.', {
      priority: 'assertive',
    });
  });

  it('announces the composed poll dialog open message — assertive and deduped', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('poll.dialogOpened');
    // Open confirmation + the (reused) visible description + the Enter affordance, one utterance.
    expect(announceMock).toHaveBeenCalledWith(
      'Poll dialog opened. Create a question, add options, and configure poll settings. Press Enter to start typing.',
      { dedupeMs: 1000, priority: 'assertive' },
    );
  });

  it('interpolates the selected user with polite priority (immediate)', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('user.selected', { user: 'Alice' });
    expect(announceMock).toHaveBeenCalledWith('User selected: Alice', {
      priority: 'polite',
    });
  });

  it('announces a generic "giphy.shuffled" when no title is present', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('giphy.shuffled', {});
    expect(announceMock).toHaveBeenCalledWith('Giphy image changed', {
      priority: 'polite',
    });
  });

  it('includes the title in "giphy.shuffled" when present', () => {
    const { result } = renderHook(() => useInteractionAnnouncements());
    result.current.announceInteraction('giphy.shuffled', { title: 'cats' });
    expect(announceMock).toHaveBeenCalledWith('Giphy image changed: cats', {
      priority: 'polite',
    });
  });

  describe('channel.opened / thread.opened / command.selected (provider-delayed past the focus announcement)', () => {
    it('announces the opened channel politely, via a provider delay (survives caller unmount)', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('channel.opened', { name: 'General' });

      // The deferred emit is handed to the provider (`delayMs`) rather than debounced per call
      // site, so it still fires after the list row that triggered it unmounts. The delay lets it
      // land after the composer's focus announcement instead of competing with it.
      expect(announceMock).toHaveBeenCalledWith('Opened channel: General', {
        delayMs: 1500,
        priority: 'polite',
      });
    });

    it('supersedes a still-pending delayed confirmation on rapid re-trigger', () => {
      const cancelFirst = vi.fn();
      // The first `announce` call returns `cancelFirst`, standing in for the provider's cancel.
      announceMock.mockReturnValueOnce(cancelFirst);
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('channel.opened', { name: 'General' });
      expect(cancelFirst).not.toHaveBeenCalled();

      // A second selection within the delay window cancels the first pending emit, so only the
      // latest confirmation is spoken.
      result.current.announceInteraction('channel.opened', { name: 'Random' });
      expect(cancelFirst).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenLastCalledWith('Opened channel: Random', {
        delayMs: 1500,
        priority: 'polite',
      });
    });

    it('announces the opened thread by its channel name, via the same provider delay', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('thread.opened', { name: 'General' });

      expect(announceMock).toHaveBeenCalledWith('Opened thread in General', {
        delayMs: 1500,
        priority: 'polite',
      });
    });

    it('announces the activated command by name, via the same provider delay', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('command.selected', { command: 'giphy' });

      expect(announceMock).toHaveBeenCalledWith('Command activated: giphy', {
        delayMs: 1500,
        priority: 'polite',
      });
    });

    it('lets a call site override the delay', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('channel.opened', {
        delayMs: 0,
        name: 'General',
      });

      expect(announceMock).toHaveBeenCalledWith('Opened channel: General', {
        delayMs: 0,
        priority: 'polite',
      });
    });
  });

  describe('search.sectionsResultCount (debounced)', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('reads each section with its count, and the end of the list', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('search.sectionsResultCount', {
        allResultsLoaded: false,
        sections: [
          { count: 1, more: false, title: 'People' },
          { count: 2, more: false, title: 'Channels' },
          { count: 3, more: true, title: 'Messages' },
        ],
      });
      vi.advanceTimersByTime(999);
      expect(announceMock).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);

      expect(announceMock).toHaveBeenCalledWith(
        'People, 1 result. Channels, 2 results. Messages, 3 or more results',
        { priority: 'polite' },
      );
    });

    it('appends "All results loaded" when every section is loaded', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('search.sectionsResultCount', {
        allResultsLoaded: true,
        sections: [{ count: 2, more: false, title: 'Messages' }],
      });
      vi.advanceTimersByTime(1000);

      expect(announceMock).toHaveBeenCalledWith(
        'Messages, 2 results. All results loaded',
        {
          priority: 'polite',
        },
      );
    });
  });

  describe('suggestions.count (debounced stream)', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('debounces and announces only the settled count', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', { count: 8 });
      result.current.announceInteraction('suggestions.count', { count: 4 });
      result.current.announceInteraction('suggestions.count', { count: 2 });

      // Nothing is announced while the query is still settling.
      expect(announceMock).not.toHaveBeenCalled();

      vi.advanceTimersByTime(500);

      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('2 suggestions', { priority: 'polite' });
    });

    it('names the suggestion list via the provided label', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', {
        count: 5,
        suggestionsLabel: 'Command Suggestions',
      });
      vi.advanceTimersByTime(500);

      expect(announceMock).toHaveBeenCalledWith('5 Command Suggestions', {
        priority: 'polite',
      });
    });

    it('re-announces when only the label changes (same count)', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', {
        count: 3,
        suggestionsLabel: 'Command Suggestions',
      });
      vi.advanceTimersByTime(500);
      result.current.announceInteraction('suggestions.count', {
        count: 3,
        suggestionsLabel: 'User Suggestions',
      });
      vi.advanceTimersByTime(500);

      expect(announceMock).toHaveBeenCalledTimes(2);
      expect(announceMock).toHaveBeenNthCalledWith(1, '3 Command Suggestions', {
        priority: 'polite',
      });
      expect(announceMock).toHaveBeenNthCalledWith(2, '3 User Suggestions', {
        priority: 'polite',
      });
    });

    it('coalesces rapid identical calls within one debounce window into a single announcement', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      // Two identical calls without the window elapsing between them → one announcement.
      result.current.announceInteraction('suggestions.count', { count: 3 });
      result.current.announceInteraction('suggestions.count', { count: 3 });
      vi.advanceTimersByTime(500);
      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenLastCalledWith('3 suggestions', {
        priority: 'polite',
      });
    });

    it('re-announces an unchanged count once the previous announcement has settled', () => {
      // The hook only debounces; deduping an unchanged value is the caller's job (e.g.
      // SuggestionList re-announces only on a re-filter). A repeat after the settle window is
      // announced again, which gives feedback when the count stays constant while the user types.
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', { count: 3 });
      vi.advanceTimersByTime(500);
      expect(announceMock).toHaveBeenCalledTimes(1);

      result.current.announceInteraction('suggestions.count', { count: 3 });
      vi.advanceTimersByTime(500);
      expect(announceMock).toHaveBeenCalledTimes(2);
      expect(announceMock).toHaveBeenLastCalledWith('3 suggestions', {
        priority: 'polite',
      });
    });

    it('does not debounce discrete confirmations', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());
      result.current.announceInteraction('giphy.sent');
      expect(announceMock).toHaveBeenCalledWith('Giphy sent', { priority: 'polite' });
    });

    it('lets params.debounceMs override the registered default for a single call', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      // suggestions.count defaults to 500ms; this call asks for 1000ms.
      result.current.announceInteraction('suggestions.count', {
        count: 3,
        debounceMs: 1000,
      });

      // The default window elapses, but the overridden one has not.
      vi.advanceTimersByTime(500);
      expect(announceMock).not.toHaveBeenCalled();

      vi.advanceTimersByTime(500);
      expect(announceMock).toHaveBeenCalledTimes(1);
      expect(announceMock).toHaveBeenCalledWith('3 suggestions', { priority: 'polite' });
    });

    it('opts an otherwise-immediate interaction into debouncing via params.debounceMs', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      // user.selected has no registered default → would normally fire immediately.
      result.current.announceInteraction('user.selected', {
        debounceMs: 300,
        user: 'Alice',
      });
      expect(announceMock).not.toHaveBeenCalled();

      vi.advanceTimersByTime(300);
      expect(announceMock).toHaveBeenCalledWith('User selected: Alice', {
        priority: 'polite',
      });
    });

    it('cancelInteraction(type) drops that interaction’s pending announcement', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', { count: 3 });
      result.current.cancelInteraction('suggestions.count');

      vi.advanceTimersByTime(500);
      expect(announceMock).not.toHaveBeenCalled();
    });

    it('cancelInteraction() with no argument drops all pending announcements', () => {
      const { result } = renderHook(() => useInteractionAnnouncements());

      result.current.announceInteraction('suggestions.count', { count: 3 });
      result.current.announceInteraction('search.resultCount', { count: 5 });
      result.current.cancelInteraction();

      vi.advanceTimersByTime(1500);
      expect(announceMock).not.toHaveBeenCalled();
    });
  });
});
