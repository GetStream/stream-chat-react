import { getTranscriptLanguagesLabel } from '../getTranscriptLanguagesLabel';

describe('getTranscriptLanguagesLabel', () => {
  it('names a single language', () => {
    expect(
      getTranscriptLanguagesLabel({ displayLanguage: 'en', languageCodes: ['es'] }),
    ).toBe('Spanish');
  });

  it('lists every detected language in order, without a conjunction', () => {
    expect(
      getTranscriptLanguagesLabel({
        displayLanguage: 'en',
        languageCodes: ['en', 'es', 'de'],
      }),
    ).toBe('English, Spanish, German');
  });

  it('names the languages in the display language', () => {
    expect(
      getTranscriptLanguagesLabel({ displayLanguage: 'de', languageCodes: ['en', 'de'] }),
    ).toBe('Englisch, Deutsch');
  });

  it('keeps codes it cannot name and falls back to commas for an invalid display language', () => {
    expect(
      getTranscriptLanguagesLabel({
        displayLanguage: 'not a locale',
        languageCodes: ['en', 'de'],
      }),
    ).toBe('en, de');
  });
});
