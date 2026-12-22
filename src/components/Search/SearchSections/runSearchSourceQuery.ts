import type { SearchSource } from 'stream-chat';

/** A search source that runs a query at once, without the debounce of `search()`. */
type SearchSourceWithImmediateQuery = SearchSource & {
  executeQuery: (searchQuery?: string) => Promise<void> | void;
};

const runsQueriesAtOnce = (
  source: SearchSource,
): source is SearchSourceWithImmediateQuery =>
  typeof (source as Partial<SearchSourceWithImmediateQuery>).executeQuery === 'function';

/**
 * Runs the source's first page for its text again, at once when the source can (`executeQuery`),
 * else through `search()`, which waits for the typing pause.
 */
export const runFirstPageQueryAgain = (source: SearchSource) => {
  const { searchQuery } = source;
  return Promise.resolve(
    runsQueriesAtOnce(source)
      ? source.executeQuery(searchQuery)
      : source.search(searchQuery),
  );
};

/**
 * Loads the source's next page at once when the source can (`executeQuery()` without a text uses
 * the cursor), else through `search()`.
 */
export const loadNextPageNow = (source: SearchSource) =>
  Promise.resolve(runsQueriesAtOnce(source) ? source.executeQuery() : source.search());
