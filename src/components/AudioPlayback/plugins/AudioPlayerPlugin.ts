import type { AudioPlayer, RegisterAudioPlayerErrorParams } from '../AudioPlayer';

export type AudioPlayerPluginContext = {
  player: AudioPlayer;
};

export type AudioPlayerPlugin = {
  id: string;
  onInit?(ctx: AudioPlayerPluginContext): void;
  onError?(ctx: AudioPlayerPluginContext & RegisterAudioPlayerErrorParams): void;
  /**
   * Called as playback advances, after any download and buffering, until it returns `true`. A
   * start it does not handle is reported again on the next progress. One that throws is logged and
   * not called again.
   */
  onPlaybackStarted?(ctx: AudioPlayerPluginContext): boolean;
  onRemove?(ctx: AudioPlayerPluginContext): void;
};
