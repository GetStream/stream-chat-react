import { useEffect } from 'react';

import { useChatViewContext } from './ChatView';
import { useSlotThreads } from './hooks';
import { useReportSlotDrawing } from './layout/SlotDrawingReportContext';
import { Thread, type ThreadProps } from '../../components/Thread';
import { WorkspacePanelProvider } from '../../context/WorkspaceNavigationContext';

import type { PropsWithChildren, ReactNode } from 'react';
import type { SlotName } from './layoutController/layoutControllerTypes';

export type ThreadSlotProps = PropsWithChildren<
  Omit<ThreadProps, 'thread'> & {
    fallback?: ReactNode;
    hideIfEmpty?: boolean;
    slot?: SlotName;
  }
>;

export const ThreadSlot = ({
  children,
  fallback = null,
  hideIfEmpty = true,
  slot,
  ...threadProps
}: ThreadSlotProps) => {
  const { layoutController } = useChatViewContext();
  const [drawn] = useSlotThreads({ slot });
  const thread = drawn?.thread;
  useReportSlotDrawing('base', drawn?.slot);

  useEffect(() => {
    if (!slot || !hideIfEmpty) return;
    if (thread) layoutController.unhide(slot);
    else layoutController.hide(slot);
  }, [hideIfEmpty, layoutController, slot, thread]);

  if (!drawn) return <>{fallback}</>;

  return (
    <WorkspacePanelProvider panel={drawn.slot}>
      <Thread {...threadProps} thread={drawn.thread}>
        {children}
      </Thread>
    </WorkspacePanelProvider>
  );
};
