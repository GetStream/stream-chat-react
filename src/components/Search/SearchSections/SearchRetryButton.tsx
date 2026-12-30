import type React from 'react';

import { Button } from '../../Button';
import { LoadingIndicator } from '../../Loading/LoadingIndicator';
import { useTranslationContext } from '../../../context';

export type SearchRetryButtonProps = {
  /** A retry is running: the button shows a spinner and keeps focus. */
  isRetrying?: boolean;
  /** Runs the failed search again. */
  retry: () => void;
} & Pick<React.ComponentProps<'button'>, 'aria-label' | 'className'>;

/** The sections view's outline "Try again" button, with a spinner while the retry runs. */
export const SearchRetryButton = ({
  'aria-label': ariaLabel,
  className,
  isRetrying,
  retry,
}: SearchRetryButtonProps) => {
  const { t } = useTranslationContext();
  return (
    // aria-disabled, not disabled: a disabled button would lose focus.
    <Button
      appearance='outline'
      aria-busy={isRetrying}
      aria-disabled={isRetrying}
      aria-label={ariaLabel}
      className={className}
      onClick={() => {
        if (!isRetrying) retry();
      }}
      size='sm'
      variant='secondary'
    >
      {isRetrying && <LoadingIndicator />}
      {t('common.tryAgain.label', 'Try again')}
    </Button>
  );
};
