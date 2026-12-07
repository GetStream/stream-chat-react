import { act, renderHook } from '@testing-library/react';

import { useTranscriptDisclosure } from '../useTranscriptDisclosure';

const COLLAPSED_LIMIT = 10;
const EXPANDED_LIMIT = 20;

const SHORT_TEXT = 'a'.repeat(COLLAPSED_LIMIT);
const MEDIUM_TEXT = 'a'.repeat(COLLAPSED_LIMIT + 1);
const LONG_TEXT = 'a'.repeat(EXPANDED_LIMIT + 1);

const renderDisclosure = (text: string) =>
  renderHook(
    ({ text: currentText }) =>
      useTranscriptDisclosure(currentText, COLLAPSED_LIMIT, EXPANDED_LIMIT),
    { initialProps: { text } },
  );

describe('useTranscriptDisclosure', () => {
  it('neither clamps nor caps a text within the collapsed limit', () => {
    const { result } = renderDisclosure(SHORT_TEXT);

    expect(result.current).toMatchObject({
      exceedsExpandedLimit: false,
      isCapped: false,
      isClamped: false,
      isCollapsible: false,
      isExpanded: false,
    });
  });

  it('starts a text past the collapsed limit clamped', () => {
    const { result } = renderDisclosure(MEDIUM_TEXT);

    expect(result.current).toMatchObject({
      isCapped: false,
      isClamped: true,
      isCollapsible: true,
      isExpanded: false,
    });
  });

  it('unclamps on expand and clamps again on collapse', () => {
    const { result } = renderDisclosure(MEDIUM_TEXT);

    act(() => result.current.toggleExpanded());

    expect(result.current).toMatchObject({
      isCapped: false,
      isClamped: false,
      isExpanded: true,
    });

    act(() => result.current.toggleExpanded());

    expect(result.current).toMatchObject({ isClamped: true, isExpanded: false });
  });

  it('caps an expanded text past the expanded limit', () => {
    const { result } = renderDisclosure(LONG_TEXT);

    expect(result.current).toMatchObject({
      exceedsExpandedLimit: true,
      isCapped: false,
      isClamped: true,
    });

    act(() => result.current.toggleExpanded());

    expect(result.current).toMatchObject({ isCapped: true, isClamped: false });
  });

  it('opens and closes the full transcript', () => {
    const { result } = renderDisclosure(LONG_TEXT);

    expect(result.current.isFullTranscriptOpen).toBe(false);

    act(() => result.current.openFullTranscript());

    expect(result.current.isFullTranscriptOpen).toBe(true);

    act(() => result.current.closeFullTranscript());

    expect(result.current.isFullTranscriptOpen).toBe(false);
  });

  it('keeps its callbacks stable across renders', () => {
    const { rerender, result } = renderDisclosure(MEDIUM_TEXT);
    const { closeFullTranscript, openFullTranscript, toggleExpanded } = result.current;

    act(() => result.current.toggleExpanded());
    rerender({ text: LONG_TEXT });

    expect(result.current.toggleExpanded).toBe(toggleExpanded);
    expect(result.current.openFullTranscript).toBe(openFullTranscript);
    expect(result.current.closeFullTranscript).toBe(closeFullTranscript);
  });

  it('follows a text that grows past the limits while expanded', () => {
    const { rerender, result } = renderDisclosure(MEDIUM_TEXT);

    act(() => result.current.toggleExpanded());
    rerender({ text: LONG_TEXT });

    expect(result.current).toMatchObject({
      exceedsExpandedLimit: true,
      isCapped: true,
      isExpanded: true,
    });
  });
});
