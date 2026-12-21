import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel, LocalMessage } from 'stream-chat';

import {
  generateAudioAttachment,
  generateFileAttachment,
  generateMessage,
  generateVoiceRecordingAttachment,
  mockChatContext,
  mockMessageContext,
} from '../../../mock-builders';
import { Attachment } from '../Attachment';
import { ChannelInstanceProvider, ChatProvider, MessageProvider } from '../../../context';
import { WithAudioPlayback } from '../../AudioPlayback';

vi.mock('../../Notifications', () => ({
  useNotificationApi: () => ({
    addNotification: vi.fn(),
    addSystemNotification: vi.fn(),
  }),
  useNotificationTarget: () => 'channel',
}));

const voiceRecording = generateVoiceRecordingAttachment({ title: 'voice-note.aac' });
const audioFile = generateAudioAttachment({ title: 'song.mp3' });
const zipFile = generateFileAttachment({ title: 'archive.zip' });

describe('played mark on a message with a voice recording and an audio file', () => {
  let createdAudios: HTMLAudioElement[];

  beforeEach(() => {
    createdAudios = [];
    const RealAudio = window.Audio;
    vi.spyOn(window, 'Audio').mockImplementation(function AudioMock(...args) {
      const el = new RealAudio(...args);
      createdAudios.push(el);
      return el;
    });
    vi.spyOn(window.HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    vi.spyOn(window.HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(
      () => undefined,
    );
  });
  afterEach(() => vi.restoreAllMocks());

  const renderMessage = () => {
    const markMessagePlayed = vi.fn().mockResolvedValue(null);
    const message = generateMessage({
      attachments: [voiceRecording, zipFile, audioFile],
      id: 'mixed-message',
      user: { id: 'other-user' },
    }) as LocalMessage;
    render(
      <ChatProvider value={mockChatContext()}>
        <ChannelInstanceProvider
          value={{ channel: fromPartial<Channel>({ markMessagePlayed }) }}
        >
          <MessageProvider value={mockMessageContext({ message })}>
            <WithAudioPlayback>
              <Attachment attachments={message.attachments ?? []} />
            </WithAudioPlayback>
          </MessageProvider>
        </ChannelInstanceProvider>
      </ChatProvider>,
    );
    return { markMessagePlayed };
  };

  const play = async (which: 'audioFile' | 'voiceRecording') => {
    const widget = screen.getByTestId(
      which === 'voiceRecording' ? 'voice-recording-widget' : 'audio-widget',
    );
    await act(() =>
      Promise.resolve(fireEvent.click(within(widget).getByTestId('play-audio'))),
    );
    const audio = createdAudios[createdAudios.length - 1];
    vi.spyOn(audio, 'currentTime', 'get').mockReturnValue(1);
    fireEvent.timeUpdate(audio);
  };

  it('marks the whole message when only the audio file is played', async () => {
    const { markMessagePlayed } = renderMessage();

    await play('audioFile');

    expect(markMessagePlayed).toHaveBeenCalledTimes(1);
    expect(markMessagePlayed).toHaveBeenCalledWith('mixed-message');
  });

  it('marks the same message from both its voice recording and its audio file', async () => {
    const { markMessagePlayed } = renderMessage();

    await play('voiceRecording');
    await play('audioFile');

    expect(markMessagePlayed).toHaveBeenCalledTimes(2);
    expect(markMessagePlayed).toHaveBeenNthCalledWith(1, 'mixed-message');
    expect(markMessagePlayed).toHaveBeenNthCalledWith(2, 'mixed-message');
  });
});
