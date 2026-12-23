import { renderHook, waitFor } from '@testing-library/react';

import { useAnnounceSearchSectionCounts } from '../hooks/useAnnounceSearchSectionCounts';
import { useInteractionAnnouncements } from '../../Accessibility';

vi.mock('../../Accessibility');

const makeContainer = (optionCount: number) => {
  const container = document.createElement('div');
  for (let i = 0; i < optionCount; i++) {
    const option = document.createElement('button');
    option.setAttribute('role', 'option');
    container.appendChild(option);
  }
  document.body.appendChild(container);
  return container;
};

describe('useAnnounceSearchSectionCounts', () => {
  const announceInteraction = vi.fn();
  const cancelInteraction = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useInteractionAnnouncements).mockReturnValue({
      announceInteraction,
      cancelInteraction,
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  const sectionsOf = (
    sections: Array<{ count: number; more: boolean; title: string }>,
    settled = true,
    failed = false,
  ) => ({
    getSections: () => sections,
    isSettled: () => settled,
    showsFailedSection: () => failed,
  });

  it('announces each shown section with its count once they settle', () => {
    const container = makeContainer(5);
    renderHook(() =>
      useAnnounceSearchSectionCounts(
        { current: container },
        true,
        sectionsOf([
          { count: 2, more: false, title: 'Channels' },
          { count: 3, more: true, title: 'Messages' },
        ]),
      ),
    );

    expect(announceInteraction).toHaveBeenCalledWith('search.sectionsResultCount', {
      allResultsLoaded: false,
      sections: [
        { count: 2, more: false, title: 'Channels' },
        { count: 3, more: true, title: 'Messages' },
      ],
    });
    expect(cancelInteraction).toHaveBeenCalledWith('search.resultCount');
  });

  it('reports allResultsLoaded when no shown section has more', () => {
    const container = makeContainer(2);
    renderHook(() =>
      useAnnounceSearchSectionCounts(
        { current: container },
        true,
        sectionsOf([{ count: 2, more: false, title: 'People' }]),
      ),
    );

    expect(announceInteraction).toHaveBeenCalledWith('search.sectionsResultCount', {
      allResultsLoaded: true,
      sections: [{ count: 2, more: false, title: 'People' }],
    });
  });

  it('announces nothing while a shown section loads, and cancels both pending types', () => {
    const container = makeContainer(2);
    renderHook(() =>
      useAnnounceSearchSectionCounts(
        { current: container },
        true,
        sectionsOf([{ count: 2, more: false, title: 'People' }], false),
      ),
    );

    expect(announceInteraction).not.toHaveBeenCalled();
    expect(cancelInteraction).toHaveBeenCalledWith('search.resultCount');
    expect(cancelInteraction).toHaveBeenCalledWith('search.sectionsResultCount');
  });

  it('announces no results when no section shows a row', () => {
    const container = makeContainer(0);
    renderHook(() =>
      useAnnounceSearchSectionCounts({ current: container }, true, sectionsOf([])),
    );

    expect(announceInteraction).toHaveBeenCalledWith('search.resultCount', {
      count: 0,
    });
    expect(cancelInteraction).toHaveBeenCalledWith('search.sectionsResultCount');
  });

  it('announces again only when a count changes', async () => {
    const container = makeContainer(2);
    let sections = [{ count: 2, more: false, title: 'People' }];
    const options = {
      getSections: () => sections,
      isSettled: () => true,
      showsFailedSection: () => false,
    };
    renderHook(() =>
      useAnnounceSearchSectionCounts({ current: container }, true, options),
    );
    expect(announceInteraction).toHaveBeenCalledTimes(1);

    container.appendChild(document.createElement('span'));
    await waitFor(() => expect(announceInteraction).toHaveBeenCalledTimes(1));

    sections = [{ count: 3, more: false, title: 'People' }];
    const option = document.createElement('button');
    option.setAttribute('role', 'option');
    container.appendChild(option);
    await waitFor(() => expect(announceInteraction).toHaveBeenCalledTimes(2));
  });

  it('does not announce while inactive, and cancels both types when it becomes inactive', () => {
    const container = makeContainer(2);
    const options = {
      getSections: () => [{ count: 2, more: false, title: 'People' }],
      isSettled: () => true,
      showsFailedSection: () => false,
    };
    const { rerender } = renderHook(
      ({ active }) =>
        useAnnounceSearchSectionCounts({ current: container }, active, options),
      { initialProps: { active: false } },
    );
    expect(announceInteraction).not.toHaveBeenCalled();

    rerender({ active: true });
    expect(announceInteraction).toHaveBeenCalledTimes(1);

    rerender({ active: false });
    expect(cancelInteraction).toHaveBeenCalledWith('search.resultCount');
    expect(cancelInteraction).toHaveBeenCalledWith('search.sectionsResultCount');
  });

  it('does not announce no results while a shown section failed', () => {
    const container = makeContainer(0);
    renderHook(() =>
      useAnnounceSearchSectionCounts(
        { current: container },
        true,
        sectionsOf([], true, true),
      ),
    );

    expect(announceInteraction).not.toHaveBeenCalled();
    expect(cancelInteraction).toHaveBeenCalledWith('search.resultCount');
  });
});
