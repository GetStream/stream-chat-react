import { getTranscriptLanguagesLabel, truncateTranscript } from '../utils';

describe('truncateTranscript', () => {
  it('keeps text within the limit whole', () => {
    expect(truncateTranscript('one two three', 13)).toEqual({
      isTruncated: false,
      text: 'one two three',
    });
  });

  it('cuts text past the limit at the last whole word and adds an ellipsis', () => {
    expect(truncateTranscript('one two three', 10)).toEqual({
      isTruncated: true,
      text: 'one two…',
    });
  });

  it('keeps the last word when the limit falls right after it', () => {
    expect(truncateTranscript('one two three', 7)).toEqual({
      isTruncated: true,
      text: 'one two…',
    });
  });

  it('cuts inside a word that has no space before the limit', () => {
    expect(truncateTranscript('unbreakable', 4)).toEqual({
      isTruncated: true,
      text: 'unbr…',
    });
  });

  it('drops the whitespace before the ellipsis', () => {
    expect(truncateTranscript('one,\ntwo three', 6)).toEqual({
      isTruncated: true,
      text: 'one,…',
    });
  });

  it('cuts text without spaces between words at a word boundary', () => {
    const japanese = `はい ${'今日は会議があります。'.repeat(100)}`;

    const { text } = truncateTranscript(japanese, 800);

    expect(text.length).toBeGreaterThan(780);
    expect(japanese.startsWith(text.slice(0, -1))).toBe(true);
  });

  it('never splits an emoji before the ellipsis', () => {
    const { text } = truncateTranscript(`${'x'.repeat(799)}😀${'x'.repeat(10)}`, 800);

    expect(text).not.toMatch(/[\uD800-\uDBFF]…$/);
  });

  describe('without Intl.Segmenter', () => {
    const { Segmenter } = Intl;

    beforeEach(() => {
      Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined });
    });

    afterEach(() => {
      Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: Segmenter });
    });

    it('cuts at the last space', () => {
      expect(truncateTranscript('one two three', 10)).toEqual({
        isTruncated: true,
        text: 'one two…',
      });
    });

    it('cuts inside a word that has no space before the limit, without splitting an emoji', () => {
      expect(truncateTranscript(`${'x'.repeat(3)}😀${'x'.repeat(3)}`, 4)).toEqual({
        isTruncated: true,
        text: 'xxx…',
      });
    });
  });

  it('ignores leading and trailing whitespace', () => {
    expect(truncateTranscript(`  ${'a'.repeat(10)}\n\n`, 10)).toEqual({
      isTruncated: false,
      text: 'a'.repeat(10),
    });
  });
});

describe('getTranscriptLanguagesLabel', () => {
  it('names a language in the display language', () => {
    expect(getTranscriptLanguagesLabel(['de'], 'en')).toBe('German');
    expect(getTranscriptLanguagesLabel(['de'], 'de')).toBe('Deutsch');
  });

  it('lists every detected language in order, without a conjunction', () => {
    expect(getTranscriptLanguagesLabel(['en', 'es', 'de'], 'en')).toBe(
      'English, Spanish, German',
    );
  });

  it('keeps the code of a language it cannot name and names the others', () => {
    expect(getTranscriptLanguagesLabel(['en', 'es', 'en_US'], 'en')).toBe(
      'English, Spanish, en_US',
    );
  });

  it('keeps the codes and joins them with commas for an invalid display language', () => {
    expect(getTranscriptLanguagesLabel(['en', 'de'], 'not a locale')).toBe('en, de');
  });
});
