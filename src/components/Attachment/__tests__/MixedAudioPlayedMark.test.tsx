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
import type { HandlePlaybackStarted } from '../../AudioPlayback/plugins/MessagePlayedMarkPlugin';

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

  const renderMessage = (handlePlaybackStarted?: HandlePlaybackStarted) => {
    const markMessagePlayed = vi.fn().mockResolvedValue(null);
    const message = generateMessage({
      attachments: [voiceRecording, zipFile, audioFile],
      id: 'mixed-message',
      user: { id: 'other-user' },
    }) as LocalMessage;
    render(
      <ChatProvider value={mockChatContext({ handlePlaybackStarted })}>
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

  it('passes the played attachment, so an app can mark only on the voice recording', async () => {
    const handlePlaybackStarted = vi.fn<HandlePlaybackStarted>(
      ({ attachment, markPlayed }) => {
        if (attachment.type === 'voiceRecording') markPlayed();
        return true;
      },
    );
    const { markMessagePlayed } = renderMessage(handlePlaybackStarted);

    await play('audioFile');
    expect(handlePlaybackStarted).toHaveBeenCalledTimes(1);
    expect(handlePlaybackStarted.mock.calls[0][0].attachment.title).toBe('song.mp3');
    expect(markMessagePlayed).not.toHaveBeenCalled();

    await play('voiceRecording');
    expect(handlePlaybackStarted).toHaveBeenCalledTimes(2);
    expect(handlePlaybackStarted.mock.calls[1][0].attachment.type).toBe('voiceRecording');
    expect(markMessagePlayed).toHaveBeenCalledTimes(1);
    expect(markMessagePlayed).toHaveBeenCalledWith('mixed-message');
  });
});
