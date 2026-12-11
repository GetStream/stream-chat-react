import { useMemo } from 'react';

import type { ChatContextValue } from '../../../context/ChatContext';

export const useCreateChatContext = (value: ChatContextValue) => {
  const {
    channelManager,
    client,
    customClasses,
    getAppSettings,
    handlePlaybackStarted,
    isMessageAIGenerated,
    mutes,
    searchController,
    theme,
    useImageFlagEmojisOnWindows,
  } = value;

  const clientValues = `${client.clientID}${client.channelManager.values().length}${
    Object.keys(client.listeners).length
  }${client.mutedChannels.length}
  ${client.user?.id}`;
  const mutedUsersLength = mutes.length;

  const chatContext: ChatContextValue = useMemo(
    () => ({
      channelManager,
      client,
      customClasses,
      getAppSettings,
      handlePlaybackStarted,
      isMessageAIGenerated,
      mutes,
      searchController,
      theme,
      useImageFlagEmojisOnWindows,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      channelManager,
      clientValues,
      getAppSettings,
      searchController,
      mutedUsersLength,
      isMessageAIGenerated,
      handlePlaybackStarted,
    ],
  );

  return chatContext;
};
