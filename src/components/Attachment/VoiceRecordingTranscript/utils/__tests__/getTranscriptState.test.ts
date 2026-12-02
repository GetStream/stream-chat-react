import { TranscriptState } from '../../constants';
import { getTranscriptState } from '../getTranscriptState';

describe('getTranscriptState', () => {
  it('has no state for a recording the server has not transcribed', () => {
    expect(getTranscriptState({ voiceTranscript: undefined })).toBe(TranscriptState.None);
  });

  it('shows the text when there is one', () => {
    expect(getTranscriptState({ voiceTranscript: { text: 'Hello' } })).toBe(
      TranscriptState.Text,
    );
  });

  it('reports a failed transcription', () => {
    expect(getTranscriptState({ voiceTranscript: { error: 'too_large' } })).toBe(
      TranscriptState.Failed,
    );
  });

  it('reports no speech for a transcript without text or error', () => {
    expect(getTranscriptState({ voiceTranscript: {} })).toBe(TranscriptState.NoSpeech);
    expect(getTranscriptState({ voiceTranscript: { text: ' \n ' } })).toBe(
      TranscriptState.NoSpeech,
    );
  });

  it('prefers the text over an error', () => {
    expect(getTranscriptState({ voiceTranscript: { error: 'x', text: 'Hello' } })).toBe(
      TranscriptState.Text,
    );
  });
});
