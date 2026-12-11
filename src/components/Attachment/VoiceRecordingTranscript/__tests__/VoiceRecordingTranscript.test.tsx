import React from 'react';
import type { AttachmentTranscriptResponse } from 'stream-chat';
import { VOICE_TRANSCRIPT_SERVER_STATUS, VOICE_TRANSCRIPT_STATUS } from 'stream-chat';
import { fireEvent, render, screen } from '@testing-library/react';
import { axe } from '../../../../../axe-helper';
import {
  ChatProvider,
  ComponentProvider,
  ModalDialogManagerProvider,
} from '../../../../context';
import {
  generateVoiceRecordingAttachment,
  mockChatContext,
} from '../../../../mock-builders';
import type { NotificationListProps } from '../../../Notifications';
import { VoiceRecordingTranscript } from '../VoiceRecordingTranscript';
import type {
  VoiceRecordingTranscriptLanguageProps,
  VoiceRecordingTranscriptProps,
  VoiceRecordingTranscriptStatusProps,
  VoiceRecordingTranscriptViewerProps,
} from '../types';

const TRANSCRIPT_TEST_ID = 'voice-recording-transcript';
const SHORT_TEXT = 'Running ten minutes late, start without me.';
const LONG_TEXT = 'word '.repeat(200).trim();
const LONG_TEXT_SHOWN = `${'word '.repeat(160).trim()}…`;

const NoopNotificationList: React.ComponentType<NotificationListProps> = () => null;

const tree = (
  voiceTranscript?: AttachmentTranscriptResponse,
  props: Partial<VoiceRecordingTranscriptProps> = {},
) => (
  <ChatProvider value={mockChatContext()}>
    <ComponentProvider value={{ NotificationList: NoopNotificationList }}>
      <ModalDialogManagerProvider>
        <VoiceRecordingTranscript
          attachment={generateVoiceRecordingAttachment(
            voiceTranscript ? { voice_transcript: voiceTranscript } : {},
          )}
          {...props}
        />
      </ModalDialogManagerProvider>
    </ComponentProvider>
  </ChatProvider>
);

const renderTranscript = (
  voiceTranscript?: AttachmentTranscriptResponse,
  props: Partial<VoiceRecordingTranscriptProps> = {},
) => render(tree(voiceTranscript, props));

const queryViewFull = () =>
  screen.queryByRole('button', { name: 'View full transcript' });
const openFullTranscript = () =>
  fireEvent.click(screen.getByRole('button', { name: 'View full transcript' }));

describe('VoiceRecordingTranscript', () => {
  it('renders the title and the transcript text', () => {
    renderTranscript({ text: SHORT_TEXT });

    expect(screen.getByTestId(TRANSCRIPT_TEST_ID)).toBeInTheDocument();
    expect(screen.getByText('Transcript')).toBeInTheDocument();
    expect(screen.getByText(SHORT_TEXT)).toBeInTheDocument();
  });

  it('renders nothing before the recording is transcribed', () => {
    renderTranscript();

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
  });

  it('renders nothing while the transcript is pending', () => {
    renderTranscript({ status: VOICE_TRANSCRIPT_SERVER_STATUS.Pending });

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
    expect(screen.queryByText('No speech detected')).not.toBeInTheDocument();
  });

  describe('with a null transcript text', () => {
    const withNullText = (status: string) =>
      ({ status, text: null }) as unknown as AttachmentTranscriptResponse;

    it('renders nothing while the transcript is pending', () => {
      renderTranscript(withNullText(VOICE_TRANSCRIPT_SERVER_STATUS.Pending));

      expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
    });

    it('reports no speech for a completed transcript', () => {
      renderTranscript(withNullText(VOICE_TRANSCRIPT_SERVER_STATUS.Completed));

      expect(screen.getByText('No speech detected')).toBeInTheDocument();
    });
  });

  describe('without a transcript text', () => {
    it('reports a failed transcription', () => {
      renderTranscript({ error: 'unsupported_format' });

      expect(screen.getByText('Transcript unavailable')).toBeInTheDocument();
      expect(screen.queryByText('Transcript')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('reports a recording without speech', () => {
      renderTranscript({});

      expect(screen.getByText('No speech detected')).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('treats a whitespace-only transcript as no speech', () => {
      renderTranscript({ text: '  \n ' });

      expect(screen.getByText('No speech detected')).toBeInTheDocument();
    });

    it('has no accessibility violations', async () => {
      const { container } = renderTranscript({ error: 'too_large' });

      expect(await axe(container)).toHaveNoViolations();
    });
  });

  describe('language', () => {
    it('is hidden by default', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: SHORT_TEXT });

      expect(screen.queryByText(/Transcribed in/)).not.toBeInTheDocument();
    });

    it('shows the detected language when turned on', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: SHORT_TEXT },
        { showLanguage: true },
      );

      expect(screen.getByText('Transcribed in English')).toBeInTheDocument();
    });

    it('lists every detected language', () => {
      renderTranscript(
        { languages: [{ code: 'en' }, { code: 'es' }, { code: 'de' }], text: SHORT_TEXT },
        { showLanguage: true },
      );

      expect(
        screen.getByText('Transcribed in English, Spanish, German'),
      ).toBeInTheDocument();
    });

    it('is omitted when no language was detected', () => {
      renderTranscript({ text: SHORT_TEXT }, { showLanguage: true });

      expect(screen.queryByText(/Transcribed in/)).not.toBeInTheDocument();
    });
  });

  describe('transcript within the character limit', () => {
    it('shows the whole text without a button', () => {
      renderTranscript({ text: SHORT_TEXT });

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('transcript past the character limit', () => {
    it('cuts the text at the last whole word and offers the full transcript', () => {
      renderTranscript({ text: LONG_TEXT });

      expect(screen.getByText(LONG_TEXT_SHOWN)).toBeInTheDocument();
      expect(queryViewFull()).toHaveAttribute('aria-haspopup', 'dialog');
    });

    it('takes a custom character limit', () => {
      renderTranscript({ text: SHORT_TEXT }, { characterLimit: 10 });

      expect(screen.getByText('Running…')).toBeInTheDocument();
      expect(queryViewFull()).toBeInTheDocument();
    });

    it('opens and closes the full transcript in a modal', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: LONG_TEXT },
        { showLanguage: true },
      );

      openFullTranscript();

      const dialog = screen.getByRole('dialog');

      expect(dialog).toHaveTextContent(LONG_TEXT);
      expect(dialog).toHaveTextContent('Transcribed in English');

      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('leaves the language out of the modal unless it is turned on', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: LONG_TEXT });

      openFullTranscript();

      expect(screen.getByRole('dialog')).not.toHaveTextContent('Transcribed in');
    });

    it('keeps the open modal until it is closed when the text changes', () => {
      const { rerender } = renderTranscript({ text: LONG_TEXT });

      openFullTranscript();
      rerender(tree({ text: SHORT_TEXT }));

      expect(screen.getByRole('dialog')).toHaveTextContent(SHORT_TEXT);

      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
      rerender(tree({ text: LONG_TEXT }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('custom parts', () => {
    const CustomHeader = () => <p>Speech to text</p>;
    const CustomLanguage = ({ languageCodes }: VoiceRecordingTranscriptLanguageProps) => (
      <p>Spoken in {languageCodes.join(' and ')}</p>
    );
    const CustomStatus = ({ status }: VoiceRecordingTranscriptStatusProps) => (
      <p>
        {status === VOICE_TRANSCRIPT_STATUS.Unavailable
          ? 'Could not transcribe'
          : 'Silence'}
      </p>
    );
    const CustomFullTranscript = ({
      Language,
      languageCodes = [],
      text,
    }: VoiceRecordingTranscriptViewerProps) => (
      <div>
        <p>Full: {text.length} characters</p>
        {Language && <Language languageCodes={languageCodes} />}
      </div>
    );

    it('renders a custom header', () => {
      renderTranscript({ text: SHORT_TEXT }, { Header: CustomHeader });

      expect(screen.getByText('Speech to text')).toBeInTheDocument();
      expect(screen.queryByText('Transcript')).not.toBeInTheDocument();
    });

    it('renders a custom language line', () => {
      renderTranscript(
        { languages: [{ code: 'en' }, { code: 'es' }], text: SHORT_TEXT },
        { Language: CustomLanguage, showLanguage: true },
      );

      expect(screen.getByText('Spoken in en and es')).toBeInTheDocument();
    });

    it('renders a custom status for a failed and a silent recording', () => {
      const { unmount } = renderTranscript(
        { error: 'too_large' },
        { Status: CustomStatus },
      );

      expect(screen.getByText('Could not transcribe')).toBeInTheDocument();

      unmount();
      renderTranscript({}, { Status: CustomStatus });

      expect(screen.getByText('Silence')).toBeInTheDocument();
    });

    it('renders a custom full transcript with the custom language line', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: LONG_TEXT },
        {
          FullTranscript: CustomFullTranscript,
          Language: CustomLanguage,
          showLanguage: true,
        },
      );

      openFullTranscript();

      const dialog = screen.getByRole('dialog');

      expect(dialog).toHaveTextContent(`Full: ${LONG_TEXT.length} characters`);
      expect(dialog).toHaveTextContent('Spoken in en');
    });
  });

  it('has no accessibility violations for a cut transcript', async () => {
    const { container } = renderTranscript(
      { languages: [{ code: 'en' }], text: LONG_TEXT },
      { showLanguage: true },
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
