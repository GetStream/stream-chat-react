import {
  getNotificationTargetPanel,
  getNotificationTargetPanels,
  isNotificationForPanel,
  isNotificationTargetPanel,
} from '../notificationTarget';

import type { Notification } from 'stream-chat';

declare module '../notificationTarget' {
  interface CustomNotificationTargetPanels {
    'side-panel': true;
  }
}

const notification = (panel?: unknown) =>
  ({
    createdAt: Date.now(),
    id: 'n1',
    message: 'test',
    origin: {
      context: panel === undefined ? {} : { panel },
      emitter: 'test',
    },
    severity: 'info',
  }) as Notification;

const taggedNotification = (tag: string) =>
  ({
    createdAt: Date.now(),
    id: 'n2',
    message: 'test',
    origin: {
      context: {},
      emitter: 'test',
    },
    severity: 'info',
    tags: [tag],
  }) as Notification;

const multiTaggedNotification = (tags: string[]) =>
  ({
    createdAt: Date.now(),
    id: 'n3',
    message: 'test',
    origin: {
      context: {},
      emitter: 'test',
    },
    severity: 'info',
    tags,
  }) as Notification;

const composerNotification = (contextType?: unknown) =>
  ({
    createdAt: Date.now(),
    id: 'n1',
    message: 'test',
    origin: {
      // `stream-chat` puts the composer that raised an upload notification here; see
      // `AttachmentManager` and the attachment upload middleware.
      context: { composer: { contextType } },
      emitter: 'AttachmentManager',
    },
    severity: 'error',
  }) as Notification;

const contextNotification = (context: Record<string, unknown>) =>
  ({
    createdAt: Date.now(),
    id: 'n4',
    message: 'test',
    origin: { context, emitter: 'MessagePaginator.jumpToMessage' },
    severity: 'error',
  }) as Notification;

describe('notificationOrigin helpers', () => {
  it('recognizes supported panel values', () => {
    expect(isNotificationTargetPanel('channel')).toBe(true);
    expect(isNotificationTargetPanel('thread')).toBe(true);
    expect(isNotificationTargetPanel('channel-list')).toBe(true);
    expect(isNotificationTargetPanel('thread-list')).toBe(true);
    expect(isNotificationTargetPanel('modal')).toBe(true);
    expect(isNotificationTargetPanel('unknown')).toBe(false);
  });

  it('extracts panel from notification origin context', () => {
    expect(getNotificationTargetPanel(notification('thread-list'))).toBe('thread-list');
    expect(getNotificationTargetPanel(notification(''))).toBeUndefined();
    expect(getNotificationTargetPanel(notification(42))).toBeUndefined();
  });

  it('extracts panel from target tag when present', () => {
    expect(getNotificationTargetPanel(taggedNotification('target:channel-list'))).toBe(
      'channel-list',
    );
  });

  it('extracts all supported target panels from tags when present', () => {
    expect(
      getNotificationTargetPanels(
        multiTaggedNotification(['target:thread', 'target:channel-list', 'ignored']),
      ),
    ).toEqual(['thread', 'channel-list']);
  });

  it('lists each tagged panel once, in the order of its first tag', () => {
    expect(
      getNotificationTargetPanels(
        multiTaggedNotification([
          'target:thread',
          'target:channel-list',
          'target:thread',
        ]),
      ),
    ).toEqual(['thread', 'channel-list']);
  });

  it('falls back to channel panel when panel is missing', () => {
    expect(isNotificationForPanel(notification(), 'channel')).toBe(true);
    expect(isNotificationForPanel(notification(), 'thread')).toBe(false);
  });

  it('supports overriding the fallback panel', () => {
    expect(
      isNotificationForPanel(notification(), 'thread-list', {
        fallbackPanel: 'thread-list',
      }),
    ).toBe(true);
    expect(
      isNotificationForPanel(notification(), 'modal', {
        fallbackPanel: 'modal',
      }),
    ).toBe(true);
    expect(
      isNotificationForPanel(notification(), 'channel', {
        fallbackPanel: 'thread-list',
      }),
    ).toBe(false);
  });

  it('matches explicit target panel when present', () => {
    expect(isNotificationForPanel(notification('thread'), 'thread')).toBe(true);
    expect(isNotificationForPanel(notification('thread'), 'channel')).toBe(false);
  });

  it('ranks a target tag above origin.context.panel', () => {
    const taggedForThread = {
      ...taggedNotification('target:thread'),
      origin: { context: { panel: 'channel' }, emitter: 'test' },
    } as Notification;

    expect(getNotificationTargetPanels(taggedForThread)).toEqual(['thread']);
  });

  it('matches notification for any explicitly tagged target panel', () => {
    const notificationWithMultipleTargets = multiTaggedNotification([
      'target:thread',
      'target:channel-list',
    ]);

    expect(isNotificationForPanel(notificationWithMultipleTargets, 'thread')).toBe(true);
    expect(isNotificationForPanel(notificationWithMultipleTargets, 'channel-list')).toBe(
      true,
    );
    expect(isNotificationForPanel(notificationWithMultipleTargets, 'channel')).toBe(
      false,
    );
  });
});

describe('the panel implied by the raising composer', () => {
  it('routes a thread composer to the thread panel', () => {
    expect(getNotificationTargetPanel(composerNotification('thread'))).toBe('thread');
    expect(getNotificationTargetPanels(composerNotification('thread'))).toEqual([
      'thread',
    ]);
  });

  it('routes a channel composer to the channel panel', () => {
    expect(getNotificationTargetPanel(composerNotification('channel'))).toBe('channel');
  });

  it('implies no panel for a composition context that has none', () => {
    // `message` and `legacy_thread` are composition contexts without a surface of their own.
    expect(getNotificationTargetPanel(composerNotification('message'))).toBeUndefined();
    expect(getNotificationTargetPanel(composerNotification(undefined))).toBeUndefined();
    expect(getNotificationTargetPanels(composerNotification('message'))).toEqual([]);
  });

  it('is outranked by an explicit target', () => {
    const explicit = {
      ...composerNotification('thread'),
      tags: ['target:channel'],
    } as Notification;

    expect(getNotificationTargetPanel(explicit)).toBe('channel');
  });

  it('makes a composer-raised notification targeted, so it ignores a fallback panel', () => {
    // The composer context targets the notification at one panel; untargeted, any list would claim
    // it through its `fallbackPanel`.
    const raisedInThread = composerNotification('thread');

    expect(isNotificationForPanel(raisedInThread, 'thread')).toBe(true);
    expect(
      isNotificationForPanel(raisedInThread, 'channel', { fallbackPanel: 'channel' }),
    ).toBe(false);
  });
});

describe('getNotificationTargetPanel', () => {
  it('returns the first of several target panels', () => {
    expect(
      getNotificationTargetPanel(
        multiTaggedNotification(['target:channel', 'target:modal']),
      ),
    ).toBe('channel');
  });
});

describe('app-defined panels', () => {
  it('routes a target tag naming an app-defined panel to that panel', () => {
    expect(getNotificationTargetPanel(taggedNotification('target:side-panel'))).toBe(
      'side-panel',
    );
  });

  it('routes an app-defined origin.context.panel to that panel only', () => {
    const sidePanelNotification = notification('side-panel');

    expect(getNotificationTargetPanel(sidePanelNotification)).toBe('side-panel');
    expect(getNotificationTargetPanels(sidePanelNotification)).toEqual(['side-panel']);
    expect(isNotificationForPanel(sidePanelNotification, 'channel')).toBe(false);
  });

  it('ignores a target tag with no panel name', () => {
    expect(getNotificationTargetPanels(taggedNotification('target:'))).toEqual([]);
    expect(isNotificationForPanel(taggedNotification('target:'), 'channel')).toBe(true);
  });
});

describe('the panel implied by the list a notification comes from', () => {
  it('routes a notification raised for a thread to the thread panel', () => {
    const raisedInThread = contextNotification({
      channel: {},
      messageId: 'm1',
      thread: {},
    });

    expect(getNotificationTargetPanel(raisedInThread)).toBe('thread');
    expect(getNotificationTargetPanels(raisedInThread)).toEqual(['thread']);
    expect(isNotificationForPanel(raisedInThread, 'channel')).toBe(false);
  });

  it('routes a notification raised for a reply list to the thread panel', () => {
    const raisedForReplies = contextNotification({
      channel: {},
      messageId: 'm1',
      parentMessageId: 'p1',
    });

    expect(getNotificationTargetPanels(raisedForReplies)).toEqual(['thread']);
    expect(isNotificationForPanel(raisedForReplies, 'thread')).toBe(true);
  });

  it('implies no panel for an empty parentMessageId', () => {
    expect(
      getNotificationTargetPanels(contextNotification({ parentMessageId: '' })),
    ).toEqual([]);
  });

  it('implies no panel from a channel alone, so the fallback panel applies', () => {
    const raisedForChannel = contextNotification({ channel: {}, messageId: 'm1' });

    expect(getNotificationTargetPanel(raisedForChannel)).toBeUndefined();
    expect(getNotificationTargetPanels(raisedForChannel)).toEqual([]);
    expect(isNotificationForPanel(raisedForChannel, 'channel')).toBe(true);
    expect(
      isNotificationForPanel(raisedForChannel, 'channel-list', {
        fallbackPanel: 'channel-list',
      }),
    ).toBe(true);
  });

  it('is outranked by an explicit panel', () => {
    const explicit = contextNotification({ panel: 'channel', thread: {} });

    expect(getNotificationTargetPanels(explicit)).toEqual(['channel']);
  });

  it('is outranked by the composer that raised the notification', () => {
    const raisedByChannelComposer = contextNotification({
      composer: { contextType: 'channel' },
      parentMessageId: 'p1',
      thread: {},
    });

    expect(getNotificationTargetPanels(raisedByChannelComposer)).toEqual(['channel']);
    expect(isNotificationForPanel(raisedByChannelComposer, 'thread')).toBe(false);
  });

  it('implies no panel for a message composer, which can edit a reply shown in its channel', () => {
    const editingReply = contextNotification({
      composer: { contextType: 'message', threadId: 'p1' },
    });

    expect(getNotificationTargetPanels(editingReply)).toEqual([]);
  });
});
