import { getTranscriptOverflow } from '../getTranscriptOverflow';

const limits = { collapsedCharacterLimit: 10, expandedCharacterLimit: 20 };

describe('getTranscriptOverflow', () => {
  it('is neither collapsible nor over the expanded limit for text within the collapsed limit', () => {
    expect(getTranscriptOverflow({ ...limits, text: 'a'.repeat(10) })).toEqual({
      exceedsExpandedLimit: false,
      isCollapsible: false,
    });
  });

  it('is collapsible for text past the collapsed limit', () => {
    expect(getTranscriptOverflow({ ...limits, text: 'a'.repeat(11) })).toEqual({
      exceedsExpandedLimit: false,
      isCollapsible: true,
    });
  });

  it('exceeds the expanded limit for text past it', () => {
    expect(getTranscriptOverflow({ ...limits, text: 'a'.repeat(21) })).toEqual({
      exceedsExpandedLimit: true,
      isCollapsible: true,
    });
  });

  it('ignores leading and trailing whitespace', () => {
    expect(getTranscriptOverflow({ ...limits, text: `  ${'a'.repeat(10)}\n\n` })).toEqual(
      {
        exceedsExpandedLimit: false,
        isCollapsible: false,
      },
    );
  });
});
