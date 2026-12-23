import type { AudioPlayerPlugin } from './AudioPlayerPlugin';
import { translateAudioPlayerError } from '../translations';
import type { AddNotification } from '../../Notifications/hooks/useNotificationApi';
import type { NotificationTargetPanel } from '../../Notifications/notificationTarget';
import type { StreamTFunction } from '../../../i18n/types';

const SEEK_NOT_SUPPORTED_NOTIFICATION_DEBOUNCE_INTERVAL_MS = 1000;

export const audioPlayerNotificationsPluginFactory = ({
  addNotification,
  panel = 'channel',
  t,
}: {
  addNotification: AddNotification;
  panel?: NotificationTargetPanel;
  t: StreamTFunction;
}): AudioPlayerPlugin => {
  let lastSeekNotSupportedNotificationAt: number | undefined;

  return {
    id: 'AudioPlayerNotificationsPlugin',
    onError: ({ errCode, error }) => {
      if (errCode === 'seek-not-supported') {
        const now = Date.now();

        if (
          typeof lastSeekNotSupportedNotificationAt === 'number' &&
          now - lastSeekNotSupportedNotificationAt <
            SEEK_NOT_SUPPORTED_NOTIFICATION_DEBOUNCE_INTERVAL_MS
        ) {
          return;
        }

        lastSeekNotSupportedNotificationAt = now;
      }

      addNotification({
        context: { errCode },
        emitter: 'AudioPlayer',
        error,
        message: translateAudioPlayerError(t, errCode),
        severity: 'error',
        targetPanels: [panel],
        type: 'browser:audio:playback:error',
      });
    },
  };
};
