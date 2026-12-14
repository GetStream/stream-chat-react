import clsx from 'clsx';
import { displayDuration } from '../../Attachment';

export type RecordingTimerProps = {
  durationSeconds: number;
};

export const RecordingTimer = ({ durationSeconds }: RecordingTimerProps) => (
  <div
    className={clsx('str-chat__recording-timer', {
      'str-chat__recording-timer--hours': durationSeconds >= 3600,
    })}
  >
    {displayDuration(durationSeconds)}
  </div>
);
