import { act, fireEvent, render, screen } from '@testing-library/react';
import React, { useRef } from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { StreamChat } from 'stream-chat';

import {
  SEARCH_RESULT_OPEN_NOTIFICATION_TAG,
  SEARCH_RESULT_OPENING_DELAY_MS,
  useSearchResultOpenFeedback,
} from '../hooks/useSearchResultOpenFeedback';
import type {
  RunSearchResultOpen,
  SearchResultOpen,
} from '../hooks/useSearchResultOpenFeedback';
import { SearchContextProvider } from '../SearchContext';
import type { SearchContextValue } from '../SearchContext';
import { NotificationList } from '../../Notifications';
import { ChatProvider, TranslationProvider } from '../../../context';
import type { TranslationContextValue } from '../../../context';
import { Streami18n } from '../../../i18n';
import { getTestClientWithUser } from '../../../mock-builders';

let translation: TranslationContextValue;

beforeAll(async () => {
  const i18n = new Streami18n({ language: 'en', logger: () => null });
  const { t, tDateTimeParser } = await i18n.init();
  translation = fromPartial<TranslationContextValue>({
    t,
    tDateTimeParser,
    userLanguage: 'en',
  });
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A promise and its settle functions, to decide when an open finishes. */
const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, reject, resolve };
};

let runOpen: RunSearchResultOpen;

const OpenSource = () => {
  runOpen = useSearchResultOpenFeedback({ emitter: 'TestRow' });
  return null;
};

const Harness = ({
  inputClassName = 'str-chat__search-bar__input',
  showRow = true,
}: {
  inputClassName?: string;
  showRow?: boolean;
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  return (
    <SearchContextProvider value={fromPartial<SearchContextValue>({ containerRef })}>
      <div className='str-chat__search' ref={containerRef}>
        <OpenSource />
        <input aria-label='Search' className={inputClassName} />
        {showRow && (
          <button data-testid='row' type='button'>
            Mateo
          </button>
        )}
        <NotificationList panel='search' />
      </div>
    </SearchContextProvider>
  );
};

const renderHarness = (
  client: StreamChat,
  { inputClassName }: { inputClassName?: string } = {},
) => {
  const wrap = (showRow: boolean) => (
    <TranslationProvider value={translation}>
      <ChatProvider value={fromPartial({ client })}>
        <Harness inputClassName={inputClassName} showRow={showRow} />
      </ChatProvider>
    </TranslationProvider>
  );
  const result = render(wrap(true));
  return { ...result, removeRow: () => result.rerender(wrap(false)) };
};

const messages = (client: StreamChat) =>
  client.notifications.notifications.map((notification) => notification.message);

/**
 * Runs `open` from the row, and lets the hook's promise handlers run. Returns `runOpen`'s promise
 * wrapped, so awaiting this doesn't wait for the open itself.
 */
const startOpen = async (open: SearchResultOpen) => {
  let settled: Promise<void> | undefined;
  await act(async () => {
    settled = runOpen(open, screen.queryByTestId('row'));
    await Promise.resolve();
  });
  return { settled };
};

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('useSearchResultOpenFeedback', () => {
  it('shows nothing for an open that finishes within 500 ms', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    const add = vi.spyOn(client.notifications, 'add');
    renderHarness(client);
    const request = deferred();

    await startOpen(() => request.promise);
    await advance(SEARCH_RESULT_OPENING_DELAY_MS - 1);
    await act(async () => {
      request.resolve();
      await Promise.resolve();
    });
    await advance(SEARCH_RESULT_OPENING_DELAY_MS);

    expect(add).not.toHaveBeenCalled();
    expect(messages(client)).toEqual([]);
  });

  it('shows "Opening…" in the search panel after 500 ms, until the open succeeds', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    renderHarness(client);
    const request = deferred();

    await startOpen(() => request.promise);
    await advance(SEARCH_RESULT_OPENING_DELAY_MS);

    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: 'Opening…',
        origin: expect.objectContaining({ emitter: 'TestRow' }),
        severity: 'loading',
        tags: ['target:search', SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
      }),
    ]);
    expect(client.notifications.notifications[0].duration).toBeUndefined();
    expect(screen.getByText('Opening…')).toBeInTheDocument();

    // A loading snackbar has no duration, so it stays while the request runs.
    await advance(10_000);
    expect(messages(client)).toEqual(['Opening…']);

    await act(async () => {
      request.resolve();
      await Promise.resolve();
    });

    expect(messages(client)).toEqual([]);
  });

  it('replaces "Opening…" with "Couldn\'t open" when the open fails', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    renderHarness(client);
    const request = deferred();
    const error = new Error('watch failed');

    const { settled } = await startOpen(() => request.promise);
    await advance(SEARCH_RESULT_OPENING_DELAY_MS);
    await act(async () => {
      request.reject(error);
      await Promise.resolve();
    });

    // `runOpen` reports the failure itself and never rejects.
    await expect(settled).resolves.toBeUndefined();
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        actions: [expect.objectContaining({ label: 'Try again' })],
        duration: 0,
        message: "Couldn't open",
        origin: expect.objectContaining({ emitter: 'TestRow' }),
        originalError: error,
        severity: 'error',
        tags: ['target:search', SEARCH_RESULT_OPEN_NOTIFICATION_TAG],
      }),
    ]);
    // It stays until the user acts.
    await advance(60_000);
    expect(messages(client)).toEqual(["Couldn't open"]);
    expect(screen.getByText("Couldn't open")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('shows "Couldn\'t open" alone when the open fails within 500 ms', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    const add = vi.spyOn(client.notifications, 'add');
    renderHarness(client);

    await startOpen(() => Promise.reject('offline'));
    await advance(SEARCH_RESULT_OPENING_DELAY_MS);

    expect(add).toHaveBeenCalledTimes(1);
    expect(client.notifications.notifications).toEqual([
      expect.objectContaining({
        message: "Couldn't open",
        originalError: new Error('offline'),
      }),
    ]);
  });

  it('runs the same open again from "Try again", focusing the row first', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    renderHarness(client);
    const open = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('watch failed'))
      .mockResolvedValueOnce(undefined);

    await startOpen(open);
    const tryAgain = screen.getByRole('button', { name: 'Try again' });
    tryAgain.focus();

    let focusedWhenRemoved: Element | null = null;
    const remove = client.notifications.remove.bind(client.notifications);
    vi.spyOn(client.notifications, 'remove').mockImplementation((id) => {
      focusedWhenRemoved = document.activeElement;
      remove(id);
    });

    await act(async () => {
      fireEvent.click(tryAgain);
      await Promise.resolve();
    });

    expect(focusedWhenRemoved).toBe(screen.getByTestId('row'));
    expect(screen.getByTestId('row')).toHaveFocus();
    expect(open).toHaveBeenCalledTimes(2);
    expect(messages(client)).toEqual([]);
  });

  it('shows "Opening…" and "Couldn\'t open" again when the retry is slow and fails', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    renderHarness(client);
    const retry = deferred();
    const open = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('watch failed'))
      .mockReturnValueOnce(retry.promise);

    await startOpen(open);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });
    expect(messages(client)).toEqual([]);

    await advance(SEARCH_RESULT_OPENING_DELAY_MS);
    expect(messages(client)).toEqual(['Opening…']);

    await act(async () => {
      retry.reject(new Error('still failing'));
      await Promise.resolve();
    });
    expect(messages(client)).toEqual(["Couldn't open"]);
  });

  it('focuses the search field from "Try again" once the row is gone', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    const { removeRow } = renderHarness(client);

    await startOpen(() => Promise.reject(new Error('watch failed')));
    removeRow();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus();
  });

  it('focuses a custom search bar\'s field from "Try again" once the row is gone', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    const { removeRow } = renderHarness(client, { inputClassName: 'my-search-field' });

    await startOpen(() => Promise.reject(new Error('watch failed')));
    removeRow();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });

    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveFocus();
  });

  it('tells an open whether it is still the latest one', async () => {
    const client = await getTestClientWithUser({ id: 'me' });
    renderHarness(client);
    let firstIsLatest!: () => boolean;
    let secondIsLatest!: () => boolean;

    await startOpen((isLatest) => {
      firstIsLatest = isLatest;
      return new Promise(() => null);
    });
    expect(firstIsLatest()).toBe(true);

    await startOpen((isLatest) => {
      secondIsLatest = isLatest;
      return new Promise(() => null);
    });
    expect(firstIsLatest()).toBe(false);
    expect(secondIsLatest()).toBe(true);
  });
});
