import type React from 'react';
import { useTranslationContext } from '../../context';

export type ChannelListHeaderProps = {
  /** Rendered at the end of the header, after the title. No default. */
  EndContent?: React.ComponentType;
  /** Rendered at the start of the header, before the title. No default. */
  StartContent?: React.ComponentType;
  /**
   * The header's title. Defaults to the translated "Chats". `ChannelNavigation` passes the title of
   * a view open in the panel, such as "Search".
   */
  title?: string;
};

/** Header of the channel list: the "Chats" title, with optional start and end content. */
export const ChannelListHeader = ({
  EndContent,
  StartContent,
  title,
}: ChannelListHeaderProps) => {
  const { t } = useTranslationContext();
  return (
    <div className='str-chat__channel-list__header'>
      {StartContent && <StartContent />}
      <div className='str-chat__channel-list__header__title'>
        {title ?? t('channelList.header.chats.text', 'Chats')}
      </div>
      {EndContent && <EndContent />}
    </div>
  );
};
