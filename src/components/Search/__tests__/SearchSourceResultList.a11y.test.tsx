import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { fromPartial } from '@total-typescript/shoehorn';
import { UserSearchSource } from 'stream-chat';

import { axe } from '../../../../axe-helper';
import { SearchSourceResultList } from '../SearchResults';
import { SearchContextProvider } from '../SearchContext';
import type { SearchContextValue } from '../SearchContext';
import { SearchSourceResultsContextProvider } from '../SearchSourceResultsContext';
import { ChatProvider, TranslationProvider } from '../../../context';
import {
  generateUser,
  initClientWithChannels,
  mockChatContext,
  mockTranslationContextValue,
} from '../../../mock-builders';

const USER_COUNT = 3;

const renderUserResults = async ({ isLoading = false } = {}) => {
  const { client } = await initClientWithChannels();
  const searchSource = new UserSearchSource(client);
  searchSource.state.partialNext({
    hasNext: false,
    isActive: true,
    isLoading,
    items: Array.from({ length: USER_COUNT }, () => generateUser()),
  });

  const result = render(
    <TranslationProvider value={mockTranslationContextValue()}>
      <ChatProvider
        value={mockChatContext({ channelManager: client.channelManager, client })}
      >
        <SearchContextProvider
          value={fromPartial<SearchContextValue>({
            directMessagingChannelType: 'messaging',
          })}
        >
          <SearchSourceResultsContextProvider value={{ searchSource }}>
            <SearchSourceResultList />
          </SearchSourceResultsContextProvider>
        </SearchContextProvider>
      </ChatProvider>
    </TranslationProvider>,
  );
  return { ...result, searchSource };
};

describe('SearchSourceResultList accessibility', () => {
  it('places every user result option inside the source listbox', async () => {
    await renderUserResults();

    const listbox = screen.getByRole('listbox', { name: 'Search results: users' });
    const options = screen.getAllByRole('option');

    expect(options).toHaveLength(USER_COUNT);
    options.forEach((option) => {
      expect(option.closest('[role="listbox"]')).toBe(listbox);
    });
  });

  it('has no axe violations with user results', async () => {
    const { container } = await renderUserResults();

    expect(await axe(container)).toHaveNoViolations();
  });

  it('marks the source listbox busy while its source loads and clears it once loaded', async () => {
    const { searchSource } = await renderUserResults({ isLoading: true });

    const listbox = screen.getByRole('listbox', { name: 'Search results: users' });
    expect(listbox).toHaveAttribute('aria-busy', 'true');

    act(() => {
      searchSource.state.partialNext({ isLoading: false });
    });

    expect(listbox).not.toHaveAttribute('aria-busy');
  });
});
