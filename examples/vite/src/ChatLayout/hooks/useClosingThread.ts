import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { Thread } from 'stream-chat';

/**
 * The reply thread a panel showed before it closed, kept until the panel's close transition ends
 * (or 400ms pass), so the panel animates closed with the thread in it instead of empty.
 *
 * `thread` is the reply thread the panel shows on top, and `isOpen` whether it shows anything. A
 * thread is kept only when the panel closes from showing it, not when it switches to other content.
 */
export const useClosingThread = (
  thread: Thread | undefined,
  isOpen: boolean,
  panelRef: RefObject<HTMLElement | null>,
) => {
  const [closingThread, setClosingThread] = useState<Thread>();
  const previousThreadRef = useRef(thread);
  const finishClosing = useCallback(() => setClosingThread(undefined), []);

  useLayoutEffect(() => {
    const previousThread = previousThreadRef.current;
    previousThreadRef.current = thread;
    if (thread || isOpen || !previousThread) {
      setClosingThread(undefined);
      return;
    }
    setClosingThread(previousThread);
    const timeout = setTimeout(finishClosing, 400);
    return () => clearTimeout(timeout);
  }, [finishClosing, isOpen, thread]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !closingThread) return;
    const finishOnPanelTransition = (event: TransitionEvent) => {
      if (event.target === panel) finishClosing();
    };
    panel.addEventListener('transitionend', finishOnPanelTransition);
    return () => panel.removeEventListener('transitionend', finishOnPanelTransition);
  }, [closingThread, finishClosing, panelRef]);

  return closingThread;
};
