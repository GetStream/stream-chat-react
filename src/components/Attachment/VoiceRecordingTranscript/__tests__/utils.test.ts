import { TranscriptDisplay, TranscriptStatus } from '../constants';
import {
  getTranscriptDisplay,
  getTranscriptLanguagesLabel,
  getTranscriptOverflow,
} from '../utils';

describe('getTranscriptDisplay', () => {
  it('shows nothing for a recording the server has not transcribed', () => {
    expect(getTranscriptDisplay(undefined)).toBe(TranscriptDisplay.None);
  });

  it('shows the text when there is one', () => {
    expect(getTranscriptDisplay({ text: 'Hello' })).toBe(TranscriptDisplay.Text);
  });

  it('reports a failed transcription', () => {
    expect(getTranscriptDisplay({ error: 'too_large' })).toBe(TranscriptDisplay.Failed);
  });

  it('reports no speech for a transcript without text or error', () => {
    expect(getTranscriptDisplay({})).toBe(TranscriptDisplay.NoSpeech);
    expect(getTranscriptDisplay({ text: ' \n ' })).toBe(TranscriptDisplay.NoSpeech);
  });

  it('prefers the text over an error', () => {
    expect(getTranscriptDisplay({ error: 'x', text: 'Hello' })).toBe(
      TranscriptDisplay.Text,
    );
  });

  it('shows nothing while the recording is still being transcribed', () => {
    expect(getTranscriptDisplay({ status: TranscriptStatus.Pending })).toBe(
      TranscriptDisplay.None,
    );
  });

  it('shows the text of a completed transcript', () => {
    expect(
      getTranscriptDisplay({ status: TranscriptStatus.Completed, text: 'Hello' }),
    ).toBe(TranscriptDisplay.Text);
  });

  it('reports no speech for a completed transcript without text', () => {
    expect(getTranscriptDisplay({ status: TranscriptStatus.Completed })).toBe(
      TranscriptDisplay.NoSpeech,
    );
  });

  it('reports a failed status as failed, with or without an error', () => {
    expect(getTranscriptDisplay({ status: TranscriptStatus.Failed })).toBe(
      TranscriptDisplay.Failed,
    );
    expect(
      getTranscriptDisplay({ error: 'unavailable', status: TranscriptStatus.Failed }),
    ).toBe(TranscriptDisplay.Failed);
  });
});

describe('getTranscriptOverflow', () => {
  it('is neither collapsible nor over the expanded limit for text within the collapsed limit', () => {
    expect(getTranscriptOverflow('a'.repeat(10), 10, 20)).toEqual({
      exceedsExpandedLimit: false,
      isCollapsible: false,
    });
  });

  it('is collapsible for text past the collapsed limit', () => {
    expect(getTranscriptOverflow('a'.repeat(11), 10, 20)).toEqual({
      exceedsExpandedLimit: false,
      isCollapsible: true,
    });
  });

  it('exceeds the expanded limit for text past it', () => {
    expect(getTranscriptOverflow('a'.repeat(21), 10, 20)).toEqual({
      exceedsExpandedLimit: true,
      isCollapsible: true,
    });
  });

  it('ignores leading and trailing whitespace', () => {
    expect(getTranscriptOverflow(`  ${'a'.repeat(10)}\n\n`, 10, 20)).toEqual({
      exceedsExpandedLimit: false,
      isCollapsible: false,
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

  it('falls back to the codes when one of them is invalid', () => {
    expect(getTranscriptLanguagesLabel(['en', 'not a code'], 'en')).toBe(
      'en, not a code',
    );
  });

  it('keeps the codes and joins them with commas for an invalid display language', () => {
    expect(getTranscriptLanguagesLabel(['en', 'de'], 'not a locale')).toBe('en, de');
  });
});
