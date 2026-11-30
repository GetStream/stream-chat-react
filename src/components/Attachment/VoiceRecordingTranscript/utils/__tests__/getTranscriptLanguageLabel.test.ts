import { getTranscriptLanguageLabel } from '../getTranscriptLanguageLabel';

describe('getTranscriptLanguageLabel', () => {
  it('names the language in the display language', () => {
    expect(
      getTranscriptLanguageLabel({ displayLanguage: 'en', languageCode: 'de' }),
    ).toBe('German');
    expect(
      getTranscriptLanguageLabel({ displayLanguage: 'de', languageCode: 'de' }),
    ).toBe('Deutsch');
  });

  it('falls back to the language code when the code is invalid', () => {
    expect(
      getTranscriptLanguageLabel({ displayLanguage: 'en', languageCode: 'not a code' }),
    ).toBe('not a code');
  });

  it('falls back to the language code when the display language is invalid', () => {
    expect(
      getTranscriptLanguageLabel({ displayLanguage: 'not a locale', languageCode: 'de' }),
    ).toBe('de');
  });
});
