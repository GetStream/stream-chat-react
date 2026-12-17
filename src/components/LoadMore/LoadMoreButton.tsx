import React from 'react';
import { LoadingIndicator as DefaultLoadingIndicator } from '../Loading';
import { useComponentContext, useTranslationContext } from '../../context';
import { Button } from '../Button';
import { VisuallyHidden } from '../VisuallyHidden';

export type LoadMoreButtonProps = {
  /**
   * Content of the button and its accessible name. Defaults to the translated "Load more". Kept,
   * visually hidden, while loading; icon-only content needs visually hidden text.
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
  children,
  isLoading,
  onClick,
}: LoadMoreButtonProps) => {
  const { t } = useTranslationContext();
  const { LoadingIndicator = DefaultLoadingIndicator } = useComponentContext();

  const childrenOrDefaultString =
    children ?? t('loadMore.button.loadMore.label', 'Load more');

  return (
    <div className='str-chat__load-more-button'>
      <Button
        appearance='ghost'
        aria-busy={isLoading || undefined}
        aria-disabled={isLoading || undefined}
        data-testid='load-more-button'
        onClick={isLoading ? undefined : onClick}
        size='sm'
        variant='secondary'
      >
        {isLoading ? (
          <>
            <LoadingIndicator />
            <VisuallyHidden>{childrenOrDefaultString}</VisuallyHidden>
          </>
        ) : (
          childrenOrDefaultString
        )}
      </Button>
    </div>
  );
};

export const LoadMoreButton = React.memo(
  UnMemoizedLoadMoreButton,
) as typeof UnMemoizedLoadMoreButton;
