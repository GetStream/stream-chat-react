import { render, screen, within } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import React from 'react';

import { SearchSourceResultList } from '../SearchResults';
import { useSearchSourceResultsContext } from '../SearchSourceResultsContext';
import { useComponentContext, useTranslationContext } from '../../../context';
import { useStateStore } from '../../../store';
import { mockT } from '../../../mock-builders/translator';
import type { InfiniteScrollPaginatorProps } from '../../InfiniteScrollPaginator/InfiniteScrollPaginator';

vi.mock('../SearchSourceResultsContext');
vi.mock('../../../context');
vi.mock('../../../store');
vi.mock('../../../components/InfiniteScrollPaginator/InfiniteScrollPaginator', () => {
  const InfiniteScrollPaginator = ({
    children,
    contentProps,
    loadNextDebounceMs,
    loadNextOnScrollToBottom,
    threshold,
    ...rest
  }: InfiniteScrollPaginatorProps) => (
    <div
      data-debounce-ms={loadNextDebounceMs}
      data-testid='infinite-scroll'
      data-threshold={threshold}
      onClick={() => loadNextOnScrollToBottom?.()}
      {...rest}
    >
      <div data-testid='infinite-scroll-content' {...contentProps}>
        {children}
      </div>
    </div>
  );
  return {
    InfiniteScrollPaginator,
  };
});

const INFINITE_SCROLL_PAGINATOR_MOCK_TEST_ID = 'infinite-scroll';

describe('SearchSourceResultList', () => {
  const mockItems = [
    { id: '1', name: 'Item 1' },
    { id: '2', name: 'Item 2' },
  ];

  const mockSearchSource = {
    search: vi.fn(),
    state: {},
    type: 'users',
  };

  const MockResultItem = ({ item }) => (
    <div data-testid='mock-result-item'>{item.name}</div>
  );

  const DefaultSearchResultItems = {
    channels: MockResultItem,
    messages: MockResultItem,
    users: MockResultItem,
  };

  const MockFooter = () => <div data-testid='mock-footer'>Footer</div>;

  beforeEach(() => {
    vi.clearAllMocks();

    useSearchSourceResultsContext['mockReturnValue']({
      searchSource: mockSearchSource,
    });

    useComponentContext['mockReturnValue']({
      SearchSourceResultListFooter: MockFooter,
    });

    useStateStore['mockReturnValue']({
      isLoading: false,
      items: mockItems,
    });

    vi.mocked(useTranslationContext).mockReturnValue(fromPartial({ t: mockT }));
  });

  it('renders nothing when SearchResultItem is not found for source type', () => {
    useSearchSourceResultsContext['mockReturnValue']({
      searchSource: { ...mockSearchSource, type: 'unknown' },
    });

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(
      screen.queryByTestId(INFINITE_SCROLL_PAGINATOR_MOCK_TEST_ID),
    ).not.toBeInTheDocument();
  });

  it('renders list with items and footer', () => {
    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(
      screen.getByTestId(INFINITE_SCROLL_PAGINATOR_MOCK_TEST_ID),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('mock-result-item')).toHaveLength(mockItems.length);
    expect(screen.getByTestId('mock-footer')).toBeInTheDocument();
  });

  it('uses custom SearchResultItems when provided', () => {
    const CustomResultItem = ({ item }) => (
      <div data-testid='custom-result-item'>{item.name}</div>
    );

    const customSearchResultItems = {
      users: CustomResultItem,
    };

    render(<SearchSourceResultList SearchResultItems={customSearchResultItems} />);

    expect(screen.getAllByTestId('custom-result-item')).toHaveLength(mockItems.length);
  });

  it('passes correct props to InfiniteScrollPaginator', () => {
    const customLoadMoreThresholdPx = 100;
    const customLoadMoreDebounceMs = 200;

    render(
      <SearchSourceResultList
        loadMoreDebounceMs={customLoadMoreDebounceMs}
        loadMoreThresholdPx={customLoadMoreThresholdPx}
        SearchResultItems={DefaultSearchResultItems}
      />,
    );

    const infiniteScroll = screen.getByTestId(INFINITE_SCROLL_PAGINATOR_MOCK_TEST_ID);
    expect(infiniteScroll).toBeInTheDocument();
    expect(infiniteScroll).toHaveAttribute(
      'data-debounce-ms',
      customLoadMoreDebounceMs.toString(),
    );
    expect(infiniteScroll).toHaveAttribute(
      'data-threshold',
      customLoadMoreThresholdPx.toString(),
    );
  });

  it('handles empty items array', () => {
    useStateStore['mockReturnValue']({ items: [] });

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(screen.queryByTestId('mock-result-item')).not.toBeInTheDocument();
    expect(screen.getByTestId('mock-footer')).toBeInTheDocument();
  });

  it('uses default props when not provided', () => {
    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    const infiniteScroll = screen.getByTestId(INFINITE_SCROLL_PAGINATOR_MOCK_TEST_ID);
    expect(infiniteScroll).toHaveAttribute('data-debounce-ms', '100');
    expect(infiniteScroll).toHaveAttribute('data-threshold', '80');
  });

  it('renders items with correct keys', () => {
    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    const items = screen.getAllByTestId('mock-result-item');
    items.forEach((item, index) => {
      expect(item).toHaveTextContent(mockItems[index].name);
    });
  });

  it('uses custom footer component when provided through context', () => {
    const CustomFooter = () => <div data-testid='custom-footer'>Custom Footer</div>;
    useComponentContext['mockReturnValue']({
      SearchSourceResultListFooter: CustomFooter,
    });

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(screen.getByTestId('custom-footer')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-footer')).not.toBeInTheDocument();
  });

  it('renders no footer when SearchSourceResultListFooter is set to null', () => {
    useComponentContext['mockReturnValue']({
      // Apps turn the footer off with `null`, which the key's type does not name.
      SearchSourceResultListFooter: null,
    });

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(screen.getAllByTestId('mock-result-item')).toHaveLength(mockItems.length);
    expect(screen.queryByTestId('mock-footer')).not.toBeInTheDocument();
  });

  it('renders the results as a listbox named after the source', () => {
    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    const listbox = screen.getByRole('listbox', { name: 'Search results: users' });
    expect(within(listbox).getAllByTestId('mock-result-item')).toHaveLength(
      mockItems.length,
    );
    expect(screen.getByTestId('infinite-scroll-content')).toHaveAttribute(
      'role',
      'presentation',
    );
  });

  it('names a custom source listbox after the source type', () => {
    vi.mocked(useSearchSourceResultsContext).mockReturnValue(
      fromPartial({
        searchSource: { ...mockSearchSource, type: 'reminders' },
      }),
    );

    render(
      <SearchSourceResultList
        SearchResultItems={{ ...DefaultSearchResultItems, reminders: MockResultItem }}
      />,
    );

    expect(
      screen.getByRole('listbox', { name: 'Search results: reminders' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['channels', 'Kanäle'],
    ['messages', 'Nachrichten'],
    ['users', 'Benutzer'],
  ])('names the %s listbox after the translated source label', (type, label) => {
    const germanCopy: Record<string, string> = {
      [`search.resultsHeader.filterSource.${type}`]: label,
      'search.sourceResultList.ariaLabel': 'Suchergebnisse: {{ source }}',
    };
    vi.mocked(useSearchSourceResultsContext).mockReturnValue(
      fromPartial({
        searchSource: { ...mockSearchSource, type },
      }),
    );
    vi.mocked(useTranslationContext).mockReturnValue(
      fromPartial({
        t: (key: string, defaultValue?: string, options?: Record<string, unknown>) =>
          mockT(key, germanCopy[key] ?? defaultValue, options),
      }),
    );

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(
      screen.getByRole('listbox', { name: `Suchergebnisse: ${label}` }),
    ).toBeInTheDocument();
  });

  it('names a custom source listbox after its translated label', () => {
    const customCopy: Record<string, string> = {
      'search-results-header-filter-source-button-label--reminders': 'Erinnerungen',
    };
    vi.mocked(useSearchSourceResultsContext).mockReturnValue(
      fromPartial({
        searchSource: { ...mockSearchSource, type: 'reminders' },
      }),
    );
    vi.mocked(useTranslationContext).mockReturnValue(
      fromPartial({
        t: (key: string, defaultValue?: string, options?: Record<string, unknown>) =>
          mockT(key, customCopy[key] ?? defaultValue, options),
      }),
    );

    render(
      <SearchSourceResultList
        SearchResultItems={{ ...DefaultSearchResultItems, reminders: MockResultItem }}
      />,
    );

    expect(
      screen.getByRole('listbox', { name: 'Search results: Erinnerungen' }),
    ).toBeInTheDocument();
  });

  it('marks the listbox busy while the source loads', () => {
    vi.mocked(useStateStore).mockReturnValue(fromPartial({ isLoading: true, items: [] }));

    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-busy', 'true');
  });

  it('does not mark the listbox busy once the source has loaded', () => {
    render(<SearchSourceResultList SearchResultItems={DefaultSearchResultItems} />);

    expect(screen.getByRole('listbox')).not.toHaveAttribute('aria-busy');
  });
});
