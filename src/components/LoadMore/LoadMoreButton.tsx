import React, { useEffect, useRef, useState } from 'react';
import { LoadingIndicator as DefaultLoadingIndicator } from '../Loading';
import { useComponentContext, useTranslationContext } from '../../context';
import { Button } from '../Button';
import { VisuallyHidden } from '../VisuallyHidden';
import { hasAccessibleText } from './utils';

export type LoadMoreButtonProps = {
  /**
   * Accessible name of the button, instead of the one its content gives. Without it, content with
   * no text of its own, such as an icon, is named with the translated "Load more".
   */
  'aria-label'?: string;
  /**
   * Content of the button. Defaults to the translated "Load more". Kept, visually hidden, while
   * loading, and its text names the button.
   */
  children?: React.ReactNode;
  /** Click handler; run the pagination logic here. Not called while `isLoading` is true. */
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  /**
   * Whether a load is in progress. Shows a loading indicator and marks the button busy and
   * `aria-disabled`, so it keeps focus and ignores activation until the load ends.
   */
  isLoading?: boolean;
};

const UnMemoizedLoadMoreButton = ({
  'aria-label': ariaLabel,
  children,
  isLoading,
  onClick,
}: LoadMoreButtonProps) => {
  const { t } = useTranslationContext();
  const { LoadingIndicator = DefaultLoadingIndicator } = useComponentContext();

  const buttonRef = useRef<HTMLButtonElement>(null);
  const [contentNamesButton, setContentNamesButton] = useState(true);

  const defaultLabel = t('loadMore.button.loadMore.label', 'Load more');
  const content = children ?? defaultLabel;

  useEffect(() => {
    if (buttonRef.current) setContentNamesButton(hasAccessibleText(buttonRef.current));
  }, [content, isLoading]);

  return (
    <div className='str-chat__load-more-button'>
      <Button
        appearance='ghost'
        aria-busy={isLoading || undefined}
        aria-disabled={isLoading || undefined}
        aria-label={ariaLabel ?? (contentNamesButton ? undefined : defaultLabel)}
        data-testid='load-more-button'
        onClick={isLoading ? undefined : onClick}
        ref={buttonRef}
        size='sm'
        variant='secondary'
      >
        {isLoading ? (
          <>
            <LoadingIndicator />
            <VisuallyHidden>{content}</VisuallyHidden>
          </>
        ) : (
          content
        )}
      </Button>
    </div>
  );
};

export const LoadMoreButton = React.memo(
  UnMemoizedLoadMoreButton,
) as typeof UnMemoizedLoadMoreButton;
