import clsx from 'clsx';
import React from 'react';
import { handleProgressBarKeyboardSeek } from './keyboardSeek';
import { getAudioTrackSliderAriaValueText } from './progressBarA11y';
import { useInteractiveProgressBar } from './useInteractiveProgressBar';
import type { SeekFn as AudioPlayerSeekFn } from '../AudioPlayer';
import { useTranslationContext } from '../../../context';

type SeekParams = Parameters<AudioPlayerSeekFn>[0];

export type ProgressBarProps = {
  /** Progress as a number from 0 to 100. */
  progress: number;
  /** Total track duration in seconds. */
  durationSeconds?: number;
  /** Current elapsed position in seconds. */
  secondsElapsed?: number;
  /**
   * Called with the position to seek to on click, drag and key press. `clientX` is measured from
   * the left edge of the track in every layout direction, so `(clientX - left) / width` is the
   * position in the audio. In RTL, where the track is drawn from the right edge, it is therefore the
   * mirrored pointer position.
   */
  seek: (params: SeekParams) => void;
} & Pick<React.ComponentProps<'div'>, 'className'>;

export const ProgressBar = ({
  className,
  durationSeconds,
  progress,
  secondsElapsed,
  seek,
}: ProgressBarProps) => {
  const { t } = useTranslationContext();
  const {
    handleClick,
    handleDrag,
    handleDragStart,
    handleDragStop,
    indicatorLeft,
    setProgressIndicator,
    setRoot,
  } = useInteractiveProgressBar({ progress, seek });
  const normalizedProgress = Math.max(0, Math.min(100, progress));
  const ariaValueText = getAudioTrackSliderAriaValueText({
    durationSeconds,
    progress: normalizedProgress,
    secondsElapsed,
    t,
  });

  return (
    <div
      aria-label={t(
        'audioPlayback.progressBar.seekAudioPosition.ariaLabel',
        'Seek audio position',
      )}
      aria-orientation='horizontal'
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={Math.round(normalizedProgress)}
      aria-valuetext={ariaValueText}
      className={clsx(
        'str-chat__message-attachment-audio-widget--progress-track',
        className,
      )}
      data-progress={normalizedProgress}
      data-testid='audio-progress'
      onClick={handleClick}
      onKeyDown={(event) =>
        handleProgressBarKeyboardSeek({ event, progress: normalizedProgress, seek })
      }
      onPointerDown={handleDragStart}
      onPointerMove={handleDrag}
      onPointerUp={handleDragStop}
      ref={setRoot}
      role='slider'
      style={
        {
          '--str-chat__message-attachment-audio-widget-progress':
            normalizedProgress + '%',
        } as React.CSSProperties
      }
      tabIndex={0}
    >
      <div
        aria-hidden='true'
        className='str-chat__message-attachment-audio-widget--progress-indicator'
        ref={setProgressIndicator}
        style={{ insetInlineStart: `${indicatorLeft}px` }}
      />
    </div>
  );
};
