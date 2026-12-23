import type { Notification } from 'stream-chat';

const BUILT_IN_NOTIFICATION_TARGET_PANELS = [
  'channel',
  'thread',
  'channel-list',
  'thread-list',
  'modal',
  'search',
] as const;

/** A panel the SDK renders a `NotificationList` for. */
type BuiltInNotificationTargetPanel =
  (typeof BUILT_IN_NOTIFICATION_TARGET_PANELS)[number];

/**
 * App-defined panel names, registered by augmenting this interface, e.g.
 * `declare module 'stream-chat-react' { interface CustomNotificationTargetPanels { 'side-panel': true } }`.
 * Each key becomes a `NotificationTargetPanel` that a `NotificationList` and a
 * `NotificationTargetProvider` accept.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled in by apps through declaration merging
export interface CustomNotificationTargetPanels {}

/**
 * Panel where a notification is consumed: one of the built-in panels or an app-defined panel name
 * registered in {@link CustomNotificationTargetPanels}, shown by a `NotificationList` with that
 * `panel`. Set it in a `target:` tag or in `origin.context.panel` to route by panel.
 */
export type NotificationTargetPanel =
  | BuiltInNotificationTargetPanel
  | Extract<keyof CustomNotificationTargetPanels, string>;

/** Whether `value` is one of the built-in panels. App-defined panel names are not. */
export const isNotificationTargetPanel = (
  value: unknown,
): value is BuiltInNotificationTargetPanel =>
  typeof value === 'string' &&
  (BUILT_IN_NOTIFICATION_TARGET_PANELS as readonly string[]).includes(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

/**
 * The panels a notification targets, from the first source that names any: its `target:` tags,
 * else `origin.context.panel`, else the panel implied by the composer or the thread that raised it.
 * Empty when none applies; a list then shows it only as its fallback panel.
 */
export const getNotificationTargetPanels = (
  notification: Notification,
): NotificationTargetPanel[] => {
  const targetTagPanels = (notification.tags ?? [])
    .filter((tag) => tag.startsWith('target:'))
    .map((tag) => tag.slice('target:'.length))
    .filter(isNonEmptyString) as NotificationTargetPanel[];
  if (targetTagPanels.length > 0) return Array.from(new Set(targetTagPanels));

  const { composer, panel, thread } = notification.origin.context ?? {};
  if (isNonEmptyString(panel)) return [panel as NotificationTargetPanel];

  const { contextType } = (composer ?? {}) as { contextType?: unknown };
  if (contextType === 'thread' || contextType === 'channel') return [contextType];

  if (thread) return ['thread'];

  return [];
};

/** The first panel of {@link getNotificationTargetPanels}, or undefined when it targets none. */
export const getNotificationTargetPanel = (
  notification: Notification,
): NotificationTargetPanel | undefined => getNotificationTargetPanels(notification)[0];

/** The `target:` tag that routes a notification to `panel`. */
export const getNotificationTargetTag = (
  panel: NotificationTargetPanel,
): `target:${NotificationTargetPanel}` => `target:${panel}`;

/** `tags` with the `target:` tag of `panel` in front, or `tags` alone when there is no panel. */
export const addNotificationTargetTag = (
  panel: NotificationTargetPanel | undefined,
  tags?: string[],
) => {
  if (!panel) return tags ?? [];
  return Array.from(new Set([getNotificationTargetTag(panel), ...(tags ?? [])]));
};

/**
 * Whether a list for `panel` shows the notification: one of its target panels, or, when it targets
 * none, the fallback panel (`'channel'` unless `fallbackPanel` says otherwise). Compares panel names
 * only: `useNotifications` also keeps a thread's notifications out of other threads.
 */
export const isNotificationForPanel = (
  notification: Notification,
  panel: NotificationTargetPanel,
  options?: { fallbackPanel?: NotificationTargetPanel },
) => {
  const explicitTargetPanels = getNotificationTargetPanels(notification);
  if (explicitTargetPanels.length > 0) {
    return explicitTargetPanels.includes(panel);
  }

  const resolvedPanel = options?.fallbackPanel ?? 'channel';
  return resolvedPanel === panel;
};
