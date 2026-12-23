import React, { useCallback, useRef } from 'react';
import type { PropsWithChildren } from 'react';

import { Portal } from './Portal';
import type { PortalProps } from './Portal';

const COLUMN_SELECTOR = '.str-chat__channel, .str-chat__thread, .str-chat';

type ColumnPortalProps = Partial<PortalProps>;

/**
 * Renders a composer dialog in the channel or thread column it is opened from, so a custom `Modal`
 * slot that does not portal by itself has the whole column to lay out in.
 */
export const ColumnPortal = ({
  children,
  getPortalDestination,
  isOpen,
}: PropsWithChildren<ColumnPortalProps>) => {
  const anchorRef = useRef<HTMLSpanElement>(null);

  const getClosestColumn = useCallback(
    () => anchorRef.current?.closest(COLUMN_SELECTOR) ?? document.body,
    [],
  );

  return (
    <>
      {isOpen && <span hidden ref={anchorRef} />}
      <Portal
        getPortalDestination={getPortalDestination ?? getClosestColumn}
        isOpen={isOpen}
      >
        {children}
      </Portal>
    </>
  );
};
