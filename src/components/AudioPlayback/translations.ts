import type { StreamTFunction } from '../../i18n/types';

export const translateAudioPlayerError = (t: StreamTFunction, errCode: unknown) => {
  switch (errCode) {
    case 'failed-to-start':
      return t(
        'audioPlayback.audioPlayerNotifications.failedPlayRecording.label',
        'Failed to play the recording',
      );
    case 'not-playable':
      return t(
        'audioPlayback.audioPlayerNotifications.recordingFormatNotSupported.label',
        'Recording format is not supported and cannot be reproduced',
      );
    case 'seek-not-supported':
      return t(
        'audioPlayback.audioPlayerNotifications.cannotSeekRecording.label',
        'Cannot seek in the recording',
      );
    default:
      return t('notification.audioPlaybackError', 'Error reproducing the recording');
  }
};
