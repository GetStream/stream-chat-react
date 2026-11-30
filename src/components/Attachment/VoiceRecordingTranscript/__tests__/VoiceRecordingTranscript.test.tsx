import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import type { AttachmentTranscriptResponse } from 'stream-chat';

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
import type { VoiceRecordingTranscriptProps } from '../types';

const TRANSCRIPT_TEST_ID = 'voice-recording-transcript';
const SHORT_TEXT = 'Running ten minutes late, start without me.';
const MEDIUM_TEXT = 'm'.repeat(200);
const LONG_TEXT = 'l'.repeat(600);
const TEXT_CLASS_NAME = 'str-chat__message-attachment__voice-recording-transcript__text';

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

const getToggle = () => screen.getByRole('button', { name: 'Transcript' });
const getText = (text: string) => screen.getByText(text);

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

  it('renders nothing when the transcription failed', () => {
    renderTranscript({ error: 'unsupported_format' });

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
  });

  it('renders nothing when the recording has no speech', () => {
    renderTranscript({});

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
  });

  it('renders nothing when the transcript is only whitespace', () => {
    renderTranscript({ text: '  \n ' });

    expect(screen.queryByTestId(TRANSCRIPT_TEST_ID)).not.toBeInTheDocument();
  });

  describe('short transcript', () => {
    it('shows the full text without a toggle', () => {
      renderTranscript({ text: SHORT_TEXT });

      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(getText(SHORT_TEXT)).not.toHaveClass(`${TEXT_CLASS_NAME}--clamped`);
    });

    it('shows the detected language', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: SHORT_TEXT });

      expect(screen.getByText('Transcribed in English')).toBeInTheDocument();
    });

    it('names the first of several detected languages', () => {
      renderTranscript({ languages: [{ code: 'fr' }, { code: 'en' }], text: SHORT_TEXT });

      expect(screen.getByText('Transcribed in French')).toBeInTheDocument();
    });

    it('omits the language line when no language was detected', () => {
      renderTranscript({ text: SHORT_TEXT });

      expect(screen.queryByText(/Transcribed in/)).not.toBeInTheDocument();
    });
  });

  describe('collapsible transcript', () => {
    it('starts collapsed with the text clamped and the language hidden', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: MEDIUM_TEXT });

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
      expect(getText(MEDIUM_TEXT)).toHaveClass(`${TEXT_CLASS_NAME}--clamped`);
      expect(screen.queryByText('Transcribed in English')).not.toBeInTheDocument();
    });

    it('controls the transcript content', () => {
      renderTranscript({ text: MEDIUM_TEXT });

      const controlledId = getToggle().getAttribute('aria-controls');

      expect(controlledId).toBeTruthy();
      expect(getText(MEDIUM_TEXT).parentElement).toHaveAttribute('id', controlledId);
    });

    it('expands to the full text and the language, without the full transcript link', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: MEDIUM_TEXT });

      fireEvent.click(getToggle());

      expect(getToggle()).toHaveAttribute('aria-expanded', 'true');
      expect(getText(MEDIUM_TEXT)).not.toHaveClass(`${TEXT_CLASS_NAME}--clamped`);
      expect(getText(MEDIUM_TEXT)).not.toHaveClass(`${TEXT_CLASS_NAME}--capped`);
      expect(screen.getByText('Transcribed in English')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'View full transcript' }),
      ).not.toBeInTheDocument();
    });

    it('collapses again', () => {
      renderTranscript({ text: MEDIUM_TEXT });

      fireEvent.click(getToggle());
      fireEvent.click(getToggle());

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
      expect(getText(MEDIUM_TEXT)).toHaveClass(`${TEXT_CLASS_NAME}--clamped`);
    });

    it('takes custom character limits', () => {
      renderTranscript({ text: SHORT_TEXT }, { collapsedCharacterLimit: 10 });

      expect(getToggle()).toHaveAttribute('aria-expanded', 'false');
    });
  });

  describe('long transcript', () => {
    it('caps the expanded text and offers the full transcript', () => {
      renderTranscript({ text: LONG_TEXT });

      expect(
        screen.queryByRole('button', { name: 'View full transcript' }),
      ).not.toBeInTheDocument();

      fireEvent.click(getToggle());

      expect(getText(LONG_TEXT)).toHaveClass(`${TEXT_CLASS_NAME}--capped`);
      expect(
        screen.getByRole('button', { name: 'View full transcript' }),
      ).toBeInTheDocument();
    });

    it('opens and closes the full transcript in a modal', () => {
      renderTranscript({ languages: [{ code: 'en' }], text: LONG_TEXT });

      fireEvent.click(getToggle());
      fireEvent.click(screen.getByRole('button', { name: 'View full transcript' }));

      const dialog = screen.getByRole('dialog');

      expect(dialog).toHaveTextContent(LONG_TEXT);
      expect(dialog).toHaveTextContent('Transcribed in English');

      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('has no accessibility violations when collapsed', async () => {
    const { container } = renderTranscript({
      languages: [{ code: 'en' }],
      text: MEDIUM_TEXT,
    });

    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no accessibility violations when expanded', async () => {
    const { container } = renderTranscript({
      languages: [{ code: 'en' }],
      text: LONG_TEXT,
    });

    fireEvent.click(getToggle());

    expect(await axe(container)).toHaveNoViolations();
  });
});
