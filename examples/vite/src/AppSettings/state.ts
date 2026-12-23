import { StateStore } from '@stream-io/state-store';
import {
  defaultMessageBubbleContentSet,
  defaultMessageComposerPreviewSet,
  useStateStore,
} from 'stream-chat-react';

import { DEFAULT_LANGUAGE, streamI18n } from '../i18n';
import type { UploadDestination, UploadFailureMode } from '../SendWhilePendingUploads';

export type ReactionsSettingsState = {
  flipHorizontalPosition: boolean;
  verticalPosition: 'top' | 'bottom';
  visualStyle: 'clustered' | 'segmented';
};

export type ChatViewSettingsState = {
  iconOnly: boolean;
};

/** Dev-only affordances that would not ship in an application. */
export type DevToolsSettingsState = {
  /** Shows the panel that drives the network and WebSocket facts independently. */
  connectionPanel: boolean;
};

export type ThemeSettingsState = {
  direction: 'ltr' | 'rtl';
  mode: 'dark' | 'light';
};

export type NotificationsSettingsState = {
  verticalAlignment: 'bottom' | 'top';
};

/**
 * Which search results the sidebar's search draws: `unified` uses the search-only rows
 * (`SearchSectionUserItem`, `SearchSectionChannelItem`, `SearchSectionMessageItem`) with their
 * opening snackbars; `original` keeps today's result items.
 */
export type SearchSettingsState = {
  ui: 'original' | 'unified';
};

export type LanguageSettingsState = {
  code: string;
};

export type MessageActionSurface = 'channel' | 'thread';

export type CustomMessageActionToggles = {
  delete: {
    enableOptionConfiguration: boolean;
  };
  /**
   * `MessageActionSetItem['type']`s to drop from the set for this surface. Held as what is turned
   * *off* so a newly shipped default action appears without a settings migration.
   */
  disabledActionTypes: string[];
  inlineEdit: boolean;
  markOwnUnread: boolean;
  viewMessageInfo: boolean;
};

export type MessageActionsSettingsState = {
  customMessageActions: Record<MessageActionSurface, CustomMessageActionToggles>;
};

export type ChannelMembersHeaderActionForm = 'dropdown' | 'quick';
export type ChannelMembersHeaderActionId = 'addMembers' | 'removeMembers';

export type ChannelDetailSettingsState = {
  modal: {
    channelMembersView: {
      headerActions: Record<
        ChannelMembersHeaderActionId,
        {
          enabled: boolean;
          form: ChannelMembersHeaderActionForm;
        }
      >;
    };
  };
};

export const LEFT_PANEL_MIN_WIDTH = 260;
export const THREAD_PANEL_MIN_WIDTH = 260;

export type LeftPanelLayoutSettingsState = {
  collapsed: boolean;
  previousWidth: number;
  width: number;
};

export type ThreadPanelLayoutSettingsState = {
  width: number;
};

export type PanelLayoutSettingsState = {
  leftPanel: LeftPanelLayoutSettingsState;
  threadPanel: ThreadPanelLayoutSettingsState;
};

export type MessageBubbleSettingsState = {
  /**
   * `MessageBubbleContentSetItem['type']`s in render order. A default type missing from it is
   * appended (see `resolveBubbleContentOrder`).
   */
  contentOrder: string[];
};

export type MessageListSettingsState = {
  type: 'standard' | 'virtualized';
};

export type LayoutSettingsState = {
  /** The single-channel modal renders a bare `<Channel>` (customer-support scenario) floating over
   *  the full app. It's open exactly when this holds a channel CID; closing the modal clears it.
   *  There's no separate "layout mode" — the modal is an overlay, not a full-view swap. */
  channelCid?: string;
};

export type ComposerSettingsState = {
  /**
   * Passed to every `<MessageComposer/>` as `asyncMessagesMultiSendEnabled`: a finished voice
   * recording is attached to the message being composed instead of being sent on its own.
   */
  asyncMessagesMultiSendEnabled: boolean;
  /** Passed to every `<MessageComposer/>` as `audioRecordingEnabled`: shows the voice recorder. */
  audioRecordingEnabled: boolean;
  /** The CDN upload endpoint used while `uploadDestination` is `custom-url`. */
  customCdnUrl: string;
  /** Passed to every `<MessageComposer/>` as `maxRows`; unset keeps the SDK default (10). */
  maxRows?: number;
  /** Passed to every `<MessageComposer/>` as `minRows`; unset keeps the SDK default (one row). */
  minRows?: number;
  /**
   * `MessageComposerPreviewSetItem['type']`s left out of the composer. Held as what is turned
   * *off* so a newly shipped default preview appears without a settings migration. Removing one
   * also removes the composer's way into it (e.g. `attachments` drops the selector's File option).
   */
  disabledPreviewSections: string[];
  /**
   * The composer's preview sections in render order. A default preview missing from it is
   * appended (see `resolvePreviewSectionOrder`).
   */
  previewSectionOrder: string[];
  /**
   * Allow sending a message while its attachments are still uploading.
   */
  sendMessagesWithPendingUploads: boolean;
  /**
   * Dev harness: which uploads should fail instead of completing. `prefixed` fails only files
   * whose name starts with `fail-`, which is how a partial failure (and the retry that follows)
   * can be reproduced.
   */
  failUploads: UploadFailureMode;
  /** Delay (ms) applied to every upload while `slowUploads` is on. */
  slowUploadMs: number;
  /**
   * Dev harness, independent of `sendMessagesWithPendingUploads`: stretches every upload over
   * `slowUploadMs` so the in-flight and confirmation-pending windows last long enough to observe.
   * Useful for watching the default blocked behaviour too.
   */
  slowUploads: boolean;
  /**
   * Where attachments are uploaded: Stream's storage, the dev server's mock CDN, or the CDN at
   * `customCdnUrl`. Either CDN marks the composer's uploads `customCdn`, so Stream's upload
   * permission and the channel type's `uploads` flag no longer apply.
   */
  uploadDestination: UploadDestination;
};

export type AppSettingsState = {
  channelDetail: ChannelDetailSettingsState;
  chatView: ChatViewSettingsState;
  composer: ComposerSettingsState;
  devTools: DevToolsSettingsState;
  language: LanguageSettingsState;
  layout: LayoutSettingsState;
  messageActions: MessageActionsSettingsState;
  messageBubble: MessageBubbleSettingsState;
  messageList: MessageListSettingsState;
  notifications: NotificationsSettingsState;
  panelLayout: PanelLayoutSettingsState;
  reactions: ReactionsSettingsState;
  search: SearchSettingsState;
  theme: ThemeSettingsState;
};

const panelLayoutStorageKey = 'stream-chat-react:example-panel-layout';
const themeStorageKey = 'stream-chat-react:example-theme-mode';
const directionStorageKey = 'stream-chat-react:example-direction';
const searchUiStorageKey = 'stream-chat-react:example-search-ui';
const searchUiUrlParam = 'search_ui';
const themeUrlParam = 'theme';
const languageUrlParam = 'language';

const clamp = (value: number, min: number, max?: number) => {
  const minClampedValue = Math.max(min, value);

  if (typeof max !== 'number') return minClampedValue;

  return Math.min(max, minClampedValue);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const defaultAppSettingsState: AppSettingsState = {
  devTools: {
    connectionPanel: false,
  },
  channelDetail: {
    modal: {
      channelMembersView: {
        headerActions: {
          addMembers: {
            enabled: true,
            form: 'quick',
          },
          removeMembers: {
            enabled: false,
            form: 'dropdown',
          },
        },
      },
    },
  },
  chatView: {
    iconOnly: true,
  },
  composer: {
    asyncMessagesMultiSendEnabled: true,
    audioRecordingEnabled: true,
    customCdnUrl: '',
    disabledPreviewSections: [],
    failUploads: 'off',
    previewSectionOrder: defaultMessageComposerPreviewSet.map(({ type }) => type),
    sendMessagesWithPendingUploads: false,
    slowUploadMs: 20000,
    slowUploads: false,
    uploadDestination: 'stream',
  },
  language: {
    code: DEFAULT_LANGUAGE,
  },
  layout: {},
  messageActions: {
    customMessageActions: {
      channel: {
        delete: {
          enableOptionConfiguration: false,
        },
        disabledActionTypes: [],
        inlineEdit: false,
        markOwnUnread: false,
        viewMessageInfo: false,
      },
      thread: {
        delete: {
          enableOptionConfiguration: false,
        },
        disabledActionTypes: [],
        inlineEdit: false,
        markOwnUnread: false,
        viewMessageInfo: false,
      },
    },
  },
  messageBubble: {
    contentOrder: defaultMessageBubbleContentSet.map(({ type }) => type),
  },
  messageList: {
    type: 'standard',
  },
  notifications: {
    verticalAlignment: 'bottom',
  },
  panelLayout: {
    leftPanel: {
      collapsed: false,
      previousWidth: LEFT_PANEL_MIN_WIDTH,
      width: LEFT_PANEL_MIN_WIDTH,
    },
    threadPanel: {
      width: THREAD_PANEL_MIN_WIDTH,
    },
  },
  reactions: {
    flipHorizontalPosition: false,
    verticalPosition: 'top',
    visualStyle: 'clustered',
  },
  search: {
    ui: 'unified',
  },
  theme: {
    direction: 'ltr',
    mode: 'light',
  },
};

const isSearchUi = (value: unknown): value is SearchSettingsState['ui'] =>
  value === 'original' || value === 'unified';

/** `?search_ui=original|unified` wins over the stored choice, so a link can pick the UI. */
const getInitialSearchUi = (): SearchSettingsState['ui'] | undefined => {
  if (typeof window === 'undefined') return undefined;

  const fromUrl = new URLSearchParams(window.location.search).get(searchUiUrlParam);
  if (isSearchUi(fromUrl)) return fromUrl;

  try {
    const stored = window.localStorage.getItem(searchUiStorageKey);
    if (isSearchUi(stored)) return stored;
  } catch {
    return undefined;
  }

  return undefined;
};

// Kept in step with the setting, so a reload doesn't bring back a choice the URL held before.
const persistSearchUiInUrl = (ui: SearchSettingsState['ui']) => {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);

  if (url.searchParams.get(searchUiUrlParam) === ui) return;

  url.searchParams.set(searchUiUrlParam, ui);

  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
};

const persistSearchUi = (ui: SearchSettingsState['ui']) => {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(searchUiStorageKey, ui);
  } catch {
    // ignore persistence failures in environments where localStorage is unavailable
  }
};

const getStoredDirection = (): ThemeSettingsState['direction'] | undefined => {
  if (typeof window === 'undefined') return;

  try {
    const stored = window.localStorage.getItem(directionStorageKey);

    if (stored === 'ltr' || stored === 'rtl') {
      return stored;
    }
  } catch {
    return;
  }

  return undefined;
};

const getStoredThemeMode = (): ThemeSettingsState['mode'] | undefined => {
  if (typeof window === 'undefined') return;

  let storedThemeMode: string | null = null;

  try {
    storedThemeMode = window.localStorage.getItem(themeStorageKey);
  } catch {
    return;
  }

  if (storedThemeMode === 'dark' || storedThemeMode === 'light') {
    return storedThemeMode;
  }

  return undefined;
};

const normalizePanelLayoutSettings = (
  value: unknown,
): PanelLayoutSettingsState | undefined => {
  if (!isRecord(value)) return;

  const leftPanel = isRecord(value.leftPanel) ? value.leftPanel : undefined;
  const threadPanel = isRecord(value.threadPanel) ? value.threadPanel : undefined;

  const leftPanelWidth = clamp(
    typeof leftPanel?.width === 'number'
      ? leftPanel.width
      : defaultAppSettingsState.panelLayout.leftPanel.width,
    LEFT_PANEL_MIN_WIDTH,
  );
  const leftPanelPreviousWidth = clamp(
    typeof leftPanel?.previousWidth === 'number'
      ? leftPanel.previousWidth
      : leftPanelWidth,
    LEFT_PANEL_MIN_WIDTH,
  );
  const threadPanelWidth = clamp(
    typeof threadPanel?.width === 'number'
      ? threadPanel.width
      : defaultAppSettingsState.panelLayout.threadPanel.width,
    THREAD_PANEL_MIN_WIDTH,
  );

  return {
    leftPanel: {
      collapsed: leftPanel?.collapsed === true,
      previousWidth: leftPanelPreviousWidth,
      width: leftPanelWidth,
    },
    threadPanel: {
      width: threadPanelWidth,
    },
  };
};

const getStoredPanelLayoutSettings = (): PanelLayoutSettingsState | undefined => {
  if (typeof window === 'undefined') return;

  try {
    const storedPanelLayout = window.localStorage.getItem(panelLayoutStorageKey);

    if (!storedPanelLayout) return;

    return normalizePanelLayoutSettings(JSON.parse(storedPanelLayout));
  } catch {
    return;
  }
};

const getThemeModeFromUrl = (): ThemeSettingsState['mode'] | undefined => {
  if (typeof window === 'undefined') return;

  const themeMode = new URLSearchParams(window.location.search).get(themeUrlParam);

  if (themeMode === 'dark' || themeMode === 'light') {
    return themeMode;
  }

  return undefined;
};

const getLanguageFromUrl = (): string | undefined => {
  if (typeof window === 'undefined') return;

  return new URLSearchParams(window.location.search).get(languageUrlParam) ?? undefined;
};

/** The store is the source of truth; this pushes the choice into the SDK. */
const applyLanguage = (code: string) => {
  void streamI18n.setLanguage(code);
};

const persistLanguageInUrl = (code: string) => {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);

  if (url.searchParams.get(languageUrlParam) === code) return;

  if (code === DEFAULT_LANGUAGE) {
    url.searchParams.delete(languageUrlParam);
  } else {
    url.searchParams.set(languageUrlParam, code);
  }

  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
};

const persistDirection = (direction: ThemeSettingsState['direction']) => {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(directionStorageKey, direction);
  } catch {
    // ignore persistence failures in environments where localStorage is unavailable
  }
};

const applyDirection = (direction: ThemeSettingsState['direction']) => {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('dir', direction);
};

const persistThemeMode = (themeMode: ThemeSettingsState['mode']) => {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(themeStorageKey, themeMode);
  } catch {
    // ignore persistence failures in environments where localStorage is unavailable
  }
};

const persistPanelLayoutSettings = (panelLayout: PanelLayoutSettingsState) => {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.setItem(panelLayoutStorageKey, JSON.stringify(panelLayout));
  } catch {
    // ignore persistence failures in environments where localStorage is unavailable
  }
};

const persistThemeModeInUrl = (themeMode: ThemeSettingsState['mode']) => {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);

  if (url.searchParams.get(themeUrlParam) === themeMode) return;

  url.searchParams.set(themeUrlParam, themeMode);

  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${url.search}${url.hash}`,
  );
};

const initialAppSettingsState: AppSettingsState = {
  ...defaultAppSettingsState,
  language: {
    code: getLanguageFromUrl() ?? defaultAppSettingsState.language.code,
  },
  panelLayout: getStoredPanelLayoutSettings() ?? defaultAppSettingsState.panelLayout,
  search: {
    ui: getInitialSearchUi() ?? defaultAppSettingsState.search.ui,
  },
  theme: {
    ...defaultAppSettingsState.theme,
    direction: getStoredDirection() ?? defaultAppSettingsState.theme.direction,
    mode:
      getThemeModeFromUrl() ?? getStoredThemeMode() ?? defaultAppSettingsState.theme.mode,
  },
};

export const appSettingsStore = new StateStore<AppSettingsState>(initialAppSettingsState);

appSettingsStore.subscribeWithSelector(
  ({ theme }) => ({ mode: theme.mode }),
  ({ mode }) => {
    persistThemeMode(mode);
    persistThemeModeInUrl(mode);
  },
);

appSettingsStore.subscribeWithSelector(
  ({ theme }) => ({ direction: theme.direction }),
  ({ direction }) => {
    persistDirection(direction);
    applyDirection(direction);
  },
);

// The switcher writes to the store; this is what makes the UI change language. `streamI18n` was
// constructed with the initial code already, so the immediate invocation is a no-op.
appSettingsStore.subscribeWithSelector(
  ({ language }) => ({ code: language.code }),
  ({ code }) => {
    applyLanguage(code);
    persistLanguageInUrl(code);
  },
);

appSettingsStore.subscribeWithSelector(
  ({ search }) => ({ ui: search.ui }),
  ({ ui }) => {
    persistSearchUi(ui);
    persistSearchUiInUrl(ui);
  },
);

// Apply initial direction on load
applyDirection(initialAppSettingsState.theme.direction);

appSettingsStore.subscribeWithSelector(
  ({ panelLayout }) => panelLayout,
  (panelLayout) => {
    persistPanelLayoutSettings(panelLayout);
  },
);

export const updatePanelLayoutSettings = (
  updater: (panelLayout: PanelLayoutSettingsState) => PanelLayoutSettingsState,
) => {
  appSettingsStore.partialNext({
    panelLayout: updater(appSettingsStore.getLatestValue().panelLayout),
  });
};

export const useAppSettingsSelector = <
  T extends Readonly<Record<string, unknown> | Readonly<unknown[]>>,
>(
  selector: (state: AppSettingsState) => T,
): T => useStateStore(appSettingsStore, selector) ?? selector(initialAppSettingsState);

export const useAppSettingsState = () =>
  useAppSettingsSelector((nextValue: AppSettingsState) => nextValue);
