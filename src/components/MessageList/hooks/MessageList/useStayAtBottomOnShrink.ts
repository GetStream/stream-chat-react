import { useEffect } from 'react';

export type UseStayAtBottomOnShrinkParams = {
  isPaused: () => boolean;
  listElement: HTMLElement | null;
  scrolledUpThreshold: number;
};

const getDistanceFromBottom = (listElement: HTMLElement, clientHeight: number) =>
  listElement.scrollHeight - listElement.scrollTop - clientHeight;

export const useStayAtBottomOnShrink = ({
  isPaused,
  listElement,
  scrolledUpThreshold,
}: UseStayAtBottomOnShrinkParams) => {
  useEffect(() => {
    if (!listElement || typeof ResizeObserver === 'undefined') return;

    let previousClientHeight = listElement.clientHeight;

    const keepDistanceFromBottom = () => {
      const { clientHeight } = listElement;
      const shrinkage = previousClientHeight - clientHeight;
      const distanceFromBottomBeforeShrink = getDistanceFromBottom(
        listElement,
        previousClientHeight,
      );
      previousClientHeight = clientHeight;

      const wasNearBottom = distanceFromBottomBeforeShrink < scrolledUpThreshold;
      if (shrinkage <= 0 || !wasNearBottom || isPaused()) return;

      listElement.scrollTop += shrinkage;
    };

    const resizeObserver = new ResizeObserver(keepDistanceFromBottom);
    resizeObserver.observe(listElement);

    return () => resizeObserver.disconnect();
  }, [isPaused, listElement, scrolledUpThreshold]);
};
