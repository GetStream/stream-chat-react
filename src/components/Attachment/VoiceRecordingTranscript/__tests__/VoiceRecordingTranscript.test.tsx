import React from 'react';
import type { AttachmentTranscriptResponse } from 'stream-chat';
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
import { TranscriptDisplay, TranscriptStatus } from '../constants';
import { VoiceRecordingTranscript } from '../VoiceRecordingTranscript';
import type {
  FullTranscriptViewerProps,
  VoiceRecordingTranscriptHeaderProps,
  VoiceRecordingTranscriptLanguageProps,
  VoiceRecordingTranscriptProps,
  VoiceRecordingTranscriptStatusProps,
} from '../types';

const TRANSCRIPT_TEST_ID = 'voice-recording-transcript';
const SHORT_TEXT = 'Running ten minutes late, start without me.';
const MEDIUM_TEXT = 'm'.repeat(200);
const LONG_TEXT = 'l'.repeat(600);
const ROOT_CLASS_NAME = 'str-chat__message-attachment__voice-recording-transcript';
const CLAMPED_CLASS_NAME = `${ROOT_CLASS_NAME}--clamped`;
const CAPPED_CLASS_NAME = `${ROOT_CLASS_NAME}--capped`;
const EXPANDED_CLASS_NAME = `${ROOT_CLASS_NAME}--expanded`;

const NoopNotificationList: React.ComponentType<NotificationListProps> = () => null;

const renderTranscript = (
  voiceTranscript?: AttachmentTranscriptResponse,
  props: Partial<VoiceRecordingTranscriptProps> = {},
) =>
  render(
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
    </ChatProvider>,
  );

const getRoot = () => screen.getByTestId(TRANSCRIPT_TEST_ID);
const getToggle = () => screen.getByRole('button', { name: 'Transcript' });
const getText = (text: string) => screen.getByText(text);
const queryViewFull = () =>
  screen.queryByRole('button', { name: 'View full transcript' });

describe('VoiceRecordingTranscript', () => {
  it('renders the title and the transcript text', () => {
    renderTranscript({ text: SHORT_TEXT });

    expect(screen.getByTestId(TRANSCRIPT_TEST_ID)).toBeInTheDocument();
    expect(screen.getByText('Transcript')).toBeInTheDocument();
    expect(getText(SHORT_TEXT)).toBeInTheDocument();
  });

  it('renders nothing before the recording is transcribed', () => {
    renderTranscript();

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
  });

  it('renders nothing while the transcript is pending', () => {
    renderTranscript({ status: TranscriptStatus.Pending });

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
    expect(screen.queryByText('No speech detected')).not.toBeInTheDocument();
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

  describe('short transcript', () => {
    it('shows the full text without a toggle', () => {
      renderTranscript({ text: SHORT_TEXT });

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(getRoot()).not.toHaveClass(CLAMPED_CLASS_NAME);
    });
  });

  describe('collapsible transcript', () => {
    it('starts collapsed, marking the root as clamped for the styles to hide the language', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: MEDIUM_TEXT },
        { showLanguage: true },
      );

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
      expect(getRoot()).toHaveClass(CLAMPED_CLASS_NAME);
      expect(getRoot()).not.toHaveClass(EXPANDED_CLASS_NAME);
      expect(screen.getByText('Transcribed in English')).toBeInTheDocument();
    });

    it('controls the transcript content', () => {
      renderTranscript({ text: MEDIUM_TEXT });

      const controlledId = getToggle().getAttribute('aria-controls');

      expect(controlledId).toBeTruthy();
      expect(getText(MEDIUM_TEXT).parentElement).toHaveAttribute('id', controlledId);
    });

    it('expands to the full text and the language, without the full transcript link', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: MEDIUM_TEXT },
        { showLanguage: true },
      );

      fireEvent.click(getToggle());

      expect(getToggle()).toHaveAttribute('aria-expanded', 'true');
      expect(getRoot()).toHaveClass(EXPANDED_CLASS_NAME);
      expect(getRoot()).not.toHaveClass(CLAMPED_CLASS_NAME);
      expect(getRoot()).not.toHaveClass(CAPPED_CLASS_NAME);
      expect(screen.getByText('Transcribed in English')).toBeInTheDocument();
      expect(queryViewFull()).not.toBeInTheDocument();
    });

    it('collapses again', () => {
      renderTranscript({ text: MEDIUM_TEXT });

      fireEvent.click(getToggle());
      fireEvent.click(getToggle());

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
      expect(getRoot()).toHaveClass(CLAMPED_CLASS_NAME);
      expect(getRoot()).not.toHaveClass(EXPANDED_CLASS_NAME);
    });

    it('takes custom character limits', () => {
      renderTranscript({ text: SHORT_TEXT }, { collapsedCharacterLimit: 10 });

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('long transcript', () => {
    it('caps the expanded text and offers the full transcript', () => {
      renderTranscript({ text: LONG_TEXT });

      expect(queryViewFull()).not.toBeInTheDocument();

      fireEvent.click(getToggle());

      expect(getRoot()).toHaveClass(CAPPED_CLASS_NAME);
      expect(queryViewFull()).toBeInTheDocument();
    });

    it('opens and closes the full transcript in a modal', () => {
      renderTranscript(
        { languages: [{ code: 'en' }], text: LONG_TEXT },
        { showLanguage: true },
      );

      fireEvent.click(getToggle());
      fireEvent.click(screen.getByRole('button', { name: 'View full transcript' }));

      const dialog = screen.getByRole('dialog');

      expect(dialog).toHaveTextContent(LONG_TEXT);
      expect(dialog).toHaveTextContent('Transcribed in English');

      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('leaves the language out of the modal unless it is turned on', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: LONG_TEXT });

      fireEvent.click(getToggle());
      fireEvent.click(screen.getByRole('button', { name: 'View full transcript' }));

      expect(screen.getByRole('dialog')).not.toHaveTextContent('Transcribed in');
    });
  });

  describe('custom parts', () => {
    const CustomHeader = ({
      isExpanded,
      onToggle,
    }: VoiceRecordingTranscriptHeaderProps) => (
      <button onClick={onToggle} type='button'>
        {isExpanded ? 'Hide transcript' : 'Show transcript'}
      </button>
    );
    const CustomLanguage = ({ languageCodes }: VoiceRecordingTranscriptLanguageProps) => (
      <p>Spoken in {languageCodes.join(' and ')}</p>
    );
    const CustomStatus = ({ display }: VoiceRecordingTranscriptStatusProps) => (
      <p>{display === TranscriptDisplay.Failed ? 'Could not transcribe' : 'Silence'}</p>
    );
    const CustomFullTranscript = ({
      Language,
      languageCodes = [],
      text,
    }: FullTranscriptViewerProps) => (
      <div>
        <p>Full: {text.length} characters</p>
        {Language && <Language languageCodes={languageCodes} />}
      </div>
    );

    it('renders a custom header that toggles the transcript', () => {
      renderTranscript({ text: MEDIUM_TEXT }, { Header: CustomHeader });

      fireEvent.click(screen.getByRole('button', { name: 'Show transcript' }));

      expect(screen.getByRole('button', { name: 'Hide transcript' })).toBeInTheDocument();
      expect(getRoot()).not.toHaveClass(CLAMPED_CLASS_NAME);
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

      fireEvent.click(getToggle());
      fireEvent.click(screen.getByRole('button', { name: 'View full transcript' }));

      const dialog = screen.getByRole('dialog');

      expect(dialog).toHaveTextContent(`Full: ${LONG_TEXT.length} characters`);
      expect(dialog).toHaveTextContent('Spoken in en');
    });
  });

  it('has no accessibility violations when collapsed', async () => {
    const { container } = renderTranscript(
      { languages: [{ code: 'en' }], text: MEDIUM_TEXT },
      { showLanguage: true },
    );

    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no accessibility violations when expanded', async () => {
    const { container } = renderTranscript(
      { languages: [{ code: 'en' }], text: LONG_TEXT },
      { showLanguage: true },
    );

    fireEvent.click(getToggle());

    expect(await axe(container)).toHaveNoViolations();
  });
});
