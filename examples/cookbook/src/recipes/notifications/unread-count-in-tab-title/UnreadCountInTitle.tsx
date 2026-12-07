import { useEffect } from 'react';
import { useChatContext, useStateStore } from 'stream-chat-react';

export type UnreadCountInTitleProps = {
  /** The page title without a count, for example the app's name. */
  appTitle: string;
};

/**
 * Puts the user's unread message count in front of the page title, as "(3) My app", and shows
 * the plain title while nothing is unread. Renders nothing; place it anywhere inside Chat.
 */
export const UnreadCountInTitle = ({ appTitle }: UnreadCountInTitleProps) => {
  const { client } = useChatContext();
  const { totalUnreadCount } = useStateStore(
    client.globalUnreadCounts,
    ({ totalUnreadCount }) => ({ totalUnreadCount }),
  );

  useEffect(() => {
    document.title =
      totalUnreadCount > 0 ? `(${totalUnreadCount}) ${appTitle}` : appTitle;
  }, [appTitle, totalUnreadCount]);

  // Leaves the plain title behind when this component unmounts.
  useEffect(
    () => () => {
      document.title = appTitle;
    },
    [appTitle],
  );

  return null;
};
