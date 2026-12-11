import React from 'react';

import { LoadingIndicator as DefaultLoadingIndicator } from '../Loading/LoadingIndicator';
import { useComponentContext } from '../../context/ComponentContext';

export type VirtualizedMessageListPositioningUIProps = {
  /**
   * True while react-virtuoso keeps the list hidden to position it: when the list opens (a channel
   * or thread, a channel switch) and after a jump to a message or to the latest messages, for about
   * a quarter of a second. False otherwise, so a component can animate the change (fade the list
   * in, say).
   */
  isPositioning: boolean;
};

/**
 * Rendered over `VirtualizedMessageList` at all times (`MessageList` does not render it), told
 * whether the list is being positioned. The list renders it in a container that covers the list,
 * centers its content and lets pointer and wheel input through to the list (`pointer-events:
 * none`); a custom component that needs input sets `pointer-events: auto` on its own elements.
 *
 * The default shows the `LoadingIndicator` while the list is positioned; a `LoadingIndicator` set
 * to `null` turns it off. Replace it through the `VirtualizedMessageListPositioningUI` key of
 * `WithComponents`, or set that key to `null` to render nothing.
 */
export const VirtualizedMessageListPositioningUI = ({
  isPositioning,
}: VirtualizedMessageListPositioningUIProps) => {
  // The default applies only to an unset key, so `null` stays `null` and hides the spinner.
  const { LoadingIndicator = DefaultLoadingIndicator } = useComponentContext();
  if (!isPositioning || !LoadingIndicator) return null;
  return <LoadingIndicator />;
};
