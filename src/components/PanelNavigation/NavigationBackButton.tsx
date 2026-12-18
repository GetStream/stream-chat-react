import React, { useEffect, useRef } from 'react';

import { Button } from '../Button';
import {
  useActivePanelNavigationEntry,
  useComponentContextIcons,
  usePanelNavigationControl,
  useTranslationContext,
} from '../../context';

type PanelBackButtonProps = {
  /** Called on click. */
  onBack: () => void;
  /** The button's accessible name. Defaults to the translated "Back". */
  'aria-label'?: string;
  className?: string;
};

/**
 * An icon-only back button that moves focus to itself when it mounts: it appears when a view opens,
 * and the view's own control that opened it is gone. It registers itself as a control of the
 * panel's current view (`usePanelNavigationControl`). Internal; `NavigationBackButton` and the search
 * section's own back row render it.
 */
export const PanelBackButton = ({
  'aria-label': ariaLabel,
  className,
  onBack,
}: PanelBackButtonProps) => {
  const { IconArrowLeft } = useComponentContextIcons();
  const { t } = useTranslationContext();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  // A view elsewhere in the panel, such as the search, counts focus moving here as staying in it.
  usePanelNavigationControl(buttonRef);

  useEffect(() => {
    buttonRef.current?.focus();
  }, []);

  return (
    <Button
      appearance='ghost'
      aria-label={ariaLabel ?? t('navigation.back.ariaLabel', 'Back')}
      circular
      className={className}
      onClick={() => onBack()}
      ref={buttonRef}
      size='md'
      variant='secondary'
    >
      <IconArrowLeft />
    </Button>
  );
};

/**
 * The back button of a panel's header: leaves the panel's last nested view (its `onBack`), such as
 * a search section open in "See all". Its accessible name is the view's `backLabel`, else "Back".
 * Renders nothing when that view has no `onBack`, or outside a `PanelNavigationProvider`. It moves
 * focus to itself when it appears.
 *
 * `ChannelNavigation` passes it to `ChannelListHeader` as `StartContent` while a view is open. An
 * app with its own `StartContent` renders it there too, to keep the back button.
 */
export const NavigationBackButton = () => {
  const activeEntry = useActivePanelNavigationEntry();
  const onBack = activeEntry?.onBack;
  if (!onBack) return null;
  return (
    <PanelBackButton
      aria-label={activeEntry?.backLabel}
      className='str-chat__navigation-back-button'
      onBack={onBack}
    />
  );
};
