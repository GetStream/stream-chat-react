import clsx from 'clsx';
import type { PropsWithChildren } from 'react';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { useDialogIsOpen, useOpenedDialogCount } from '../hooks';
import { Portal } from '../../Portal/Portal';
import {
  modalDialogManagerId,
  useDialogManager,
  useNearestDialogManagerContext,
} from '../../../context';

const shouldCloseOnOutsideClick = ({
  dialog,
  managerCloseOnClickOutside,
}: {
  dialog: { closeOnClickOutside?: boolean };
  managerCloseOnClickOutside: boolean;
}) => dialog.closeOnClickOutside ?? managerCloseOnClickOutside;

export type DialogPortalDestinationProps = {
  captureOutsideClicks?: boolean;
  className?: string;
};

export const DialogPortalDestination = ({
  captureOutsideClicks,
  className,
}: DialogPortalDestinationProps) => {
  const { dialogManager } = useNearestDialogManagerContext() ?? {};
  const openedDialogCount = useOpenedDialogCount({ dialogManagerId: dialogManager?.id });
  const [destinationRoot, setDestinationRoot] = useState<HTMLDivElement | null>(null);

  // Clicks on the overlay itself or outside it close open dialogs; clicks on dialog contents or
  // inside another portal are ignored.
  useEffect(() => {
    if (!destinationRoot || !dialogManager) return;

    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedOverlay = (target as HTMLElement).closest?.(
        '[data-str-chat__portal-id]',
      );
      if (clickedOverlay && clickedOverlay !== destinationRoot) return;
      if (target !== destinationRoot && destinationRoot.contains(target)) return;
      // Deferred so the click handlers of the target (e.g. a toggle button) run first.
      setTimeout(() => {
        Object.values(dialogManager.state.getLatestValue().dialogsById).forEach(
          (dialog) => {
            if (!dialog.isOpen) return;
            if (
              !shouldCloseOnOutsideClick({
                dialog,
                managerCloseOnClickOutside: dialogManager.closeOnClickOutside,
              })
            )
              return;
            dialogManager.close(dialog.id);
          },
        );
      }, 0);
    };

    document.addEventListener('click', handleDocumentClick, { capture: true });

    return () => {
      document.removeEventListener('click', handleDocumentClick, { capture: true });
    };
  }, [destinationRoot, dialogManager]);

  if (!openedDialogCount) return null;

  const isModalDialogManager = dialogManager?.id === modalDialogManagerId;

  return (
    <div
      className={clsx(
        'str-chat__dialog-overlay',
        {
          'str-chat__dialog-overlay--modal': isModalDialogManager,
          'str-chat__dialog-overlay--with-outside-click-capture': captureOutsideClicks,
        },
        className,
      )}
      data-str-chat__portal-id={dialogManager?.id}
      data-testid='str-chat__dialog-overlay'
      ref={setDestinationRoot}
      style={
        {
          '--str-chat__dialog-overlay-height': openedDialogCount > 0 ? '100%' : '0',
        } as React.CSSProperties
      }
    />
  );
};

type DialogPortalEntryProps = {
  dialogId: string;
  dialogManagerId?: string;
};

export const DialogPortalEntry = ({
  children,
  dialogId,
  dialogManagerId,
}: PropsWithChildren<DialogPortalEntryProps>) => {
  const { dialogManager } = useDialogManager({ dialogId, dialogManagerId });
  const dialogIsOpen = useDialogIsOpen(dialogId, dialogManagerId);

  const getPortalDestination = useCallback(
    () => document.querySelector(`div[data-str-chat__portal-id="${dialogManager.id}"]`),
    [dialogManager.id],
  );

  return (
    <Portal getPortalDestination={getPortalDestination} isOpen={dialogIsOpen}>
      {children}
    </Portal>
  );
};
