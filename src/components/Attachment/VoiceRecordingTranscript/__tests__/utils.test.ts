import { TranscriptState, TranscriptStatus } from '../constants';
import {
  getTranscriptLanguagesLabel,
  getTranscriptOverflow,
  getTranscriptState,
} from '../utils';

describe('getTranscriptState', () => {
  it('has no state for a recording the server has not transcribed', () => {
    expect(getTranscriptState(undefined)).toBe(TranscriptState.None);
  });

  it('shows the text when there is one', () => {
    expect(getTranscriptState({ text: 'Hello' })).toBe(TranscriptState.Text);
  });

  it('reports a failed transcription', () => {
    expect(getTranscriptState({ error: 'too_large' })).toBe(TranscriptState.Failed);
  });

  it('reports no speech for a transcript without text or error', () => {
    expect(getTranscriptState({})).toBe(TranscriptState.NoSpeech);
    expect(getTranscriptState({ text: ' \n ' })).toBe(TranscriptState.NoSpeech);
  });

  it('prefers the text over an error', () => {
    expect(getTranscriptState({ error: 'x', text: 'Hello' })).toBe(TranscriptState.Text);
  });

  it('has no state while the recording is still being transcribed', () => {
    expect(getTranscriptState({ status: TranscriptStatus.Pending })).toBe(
      TranscriptState.None,
    );
  });

  it('shows the text of a completed transcript', () => {
    expect(
      getTranscriptState({ status: TranscriptStatus.Completed, text: 'Hello' }),
    ).toBe(TranscriptState.Text);
  });

  it('reports no speech for a completed transcript without text', () => {
    expect(getTranscriptState({ status: TranscriptStatus.Completed })).toBe(
      TranscriptState.NoSpeech,
    );
  });

  it('reports a failed status as failed, with or without an error', () => {
    expect(getTranscriptState({ status: TranscriptStatus.Failed })).toBe(
      TranscriptState.Failed,
    );
    expect(
      getTranscriptState({ error: 'unavailable', status: TranscriptStatus.Failed }),
    ).toBe(TranscriptState.Failed);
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
