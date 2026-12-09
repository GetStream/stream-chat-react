import { CORE_NOTIFICATION_TYPE, ScheduledMessageErrorReason } from 'stream-chat';
import type { Channel, MessageComposer } from 'stream-chat';

import {
  generateMember,
  generateScheduledMessage,
  generateScheduledMessageChannel,
  generateUser,
  getTestClientWithUser,
} from '../../../mock-builders';
import {
  formatTimeZoneOffset,
  fromInputValues,
  getChannelByCid,
  getChannelDisplayStateFromSummary,
  getDefaultScheduledAt,
  getFocusTargetAfterRowRemoval,
  getScheduleDialogId,
  getScheduleFailureNotification,
  getSchedulePresets,
  getScheduleSubmitError,
  getScheduleTimeBounds,
  getScheduleTimeError,
  isScheduledMessageEditSaved,
  isScheduledMessageRequestInFlight,
} from '../utils';

const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0);
const withLimits = (minLeadTimeSeconds: number, maxLeadTimeSeconds: number) =>
  ({
    serverConfig: {
      scheduled_messages_max_lead_time_seconds: maxLeadTimeSeconds,
      scheduled_messages_max_per_channel: 10,
      scheduled_messages_max_per_user: 100,
      scheduled_messages_min_lead_time_seconds: minLeadTimeSeconds,
    },
  }) as unknown as Channel;

describe('scheduled message utils', () => {
  it("returns the client's channel instance for a cid", async () => {
    const client = await getTestClientWithUser({ id: 'user-id' });
    const channel = client.channel('messaging', 'general');

    expect(getChannelByCid(client, 'messaging:general')).toBe(channel);
  });

  describe('channel display state from a scheduled message channel', () => {
    it('is undefined without a channel', () => {
      expect(getChannelDisplayStateFromSummary(undefined)).toBeUndefined();
    });

    it("takes the channel's name and image as its custom data", () => {
      const displayState = getChannelDisplayStateFromSummary(
        generateScheduledMessageChannel({ image: 'team.png', name: 'Team room' }),
      );

      expect(displayState?.data).toEqual({
        custom: { image: 'team.png', name: 'Team room' },
      });
    });

    it('keys the members by user ID', () => {
      const neil = generateUser({ id: 'neil', name: 'Neil Hannah' });
      const neilMember = generateMember({ user: neil });

      const displayState = getChannelDisplayStateFromSummary(
        generateScheduledMessageChannel({ members: [neilMember] }),
      );

      expect(displayState?.members).toEqual({ neil: neilMember });
    });

    it("takes the channel's member count, which can exceed the members it carries", () => {
      const displayState = getChannelDisplayStateFromSummary(
        generateScheduledMessageChannel({ member_count: 10 }),
      );

      expect(displayState?.memberCount).toBe(10);
    });
  });

  it('tells a scheduled message whose request is in flight from one whose request is queued', () => {
    const scheduledMessage = generateScheduledMessage();

    expect(isScheduledMessageRequestInFlight(scheduledMessage)).toBe(false);
    expect(
      isScheduledMessageRequestInFlight({
        ...scheduledMessage,
        localMetadata: { requestState: 'inFlight' },
      }),
    ).toBe(true);
    expect(
      isScheduledMessageRequestInFlight({
        ...scheduledMessage,
        localMetadata: { requestState: 'queued' },
      }),
    ).toBe(false);
  });

  describe('time bounds', () => {
    it('starts a minute after the minimum lead time and ends at the maximum', () => {
      const now = at(28, 10);

      const { earliest, latest } = getScheduleTimeBounds(withLimits(60, 3600), now);

      expect(earliest).toEqual(new Date(now.getTime() + 2 * 60 * 1000));
      expect(latest).toEqual(new Date(now.getTime() + 3600 * 1000));
    });

    it('leaves the latest time open for a channel without limits', () => {
      expect(getScheduleTimeBounds({} as Channel, at(28, 10)).latest).toBeUndefined();
    });

    it('reports a time outside the bounds', () => {
      const bounds = { earliest: at(28, 10), latest: at(29, 10) };

      expect(getScheduleTimeError(at(28, 9), bounds)).toBe(
        ScheduledMessageErrorReason.TooSoon,
      );
      expect(getScheduleTimeError(at(30, 9), bounds)).toBe(
        ScheduledMessageErrorReason.TooFar,
      );
      expect(getScheduleTimeError(at(28, 12), bounds)).toBeUndefined();
    });

    it('defaults to the next full hour after the earliest time', () => {
      expect(getDefaultScheduledAt({ earliest: new Date(2026, 9, 28, 10, 25) })).toEqual(
        at(28, 11),
      );
    });

    it('picks the first whole minute allowed when the next full hour is too late', () => {
      expect(
        getDefaultScheduledAt({
          earliest: new Date(2026, 9, 28, 10, 25, 30),
          latest: new Date(2026, 9, 28, 10, 50),
        }),
      ).toEqual(new Date(2026, 9, 28, 10, 26));
    });
  });

  describe('presets', () => {
    const open = { earliest: new Date(0) };

    it('offers tomorrow morning and afternoon and next Monday morning', () => {
      // a Wednesday
      expect(getSchedulePresets(at(28, 10), open)).toEqual([
        at(29, 9),
        at(29, 13),
        new Date(2026, 10, 2, 9, 0),
      ]);
    });

    it('leaves out next Monday when it is tomorrow', () => {
      // a Sunday
      expect(getSchedulePresets(new Date(2026, 10, 1, 10, 0), open)).toHaveLength(2);
    });

    it('leaves out a preset outside the bounds', () => {
      expect(getSchedulePresets(at(28, 10), { earliest: at(29, 12) })).toEqual([
        at(29, 13),
        new Date(2026, 10, 2, 9, 0),
      ]);
    });
  });

  it('reads the date and time inputs, rejecting an invalid value', () => {
    expect(fromInputValues('2026-10-28', '14:30')).toEqual(new Date(2026, 9, 28, 14, 30));
    expect(fromInputValues('2026-10-28')).toEqual(at(28, 0));
    expect(fromInputValues('', '14:30')).toBeUndefined();
    expect(fromInputValues('not-a-date', '14:30')).toBeUndefined();
  });

  it('formats the time zone offset', () => {
    expect(formatTimeZoneOffset(new Date(2026, 9, 28, 10, 0))).toMatch(/^GMT(\+0)?$/);
  });

  it('names the time dialog after the composer channel and thread', () => {
    const channel = { cid: 'messaging:general' } as Channel;
    const channelComposer = { channel, threadId: null } as MessageComposer;
    const threadComposer = { channel, threadId: 'parent-id' } as MessageComposer;

    expect(getScheduleDialogId(channelComposer)).toBe(
      'schedule-message-dialog-messaging:general',
    );
    expect(getScheduleDialogId(threadComposer)).toBe(
      'schedule-message-dialog-messaging:general-parent-id',
    );
  });
});

describe('getScheduleSubmitError', () => {
  it.each(['scheduled', 'sent'] as const)(
    'returns nothing once the message is %s',
    (status) => {
      expect(getScheduleSubmitError({ status })).toBeUndefined();
    },
  );

  it('returns the error of a failed request', () => {
    const error = new Error('failed');

    expect(getScheduleSubmitError({ error, status: 'failed' })).toBe(error);
  });

  it.each(['blocked', 'nothing-to-send'] as const)(
    'returns an error naming the %s status',
    (status) => {
      expect(getScheduleSubmitError({ status })).toEqual(
        new Error(`Message not scheduled: ${status}`),
      );
    },
  );
});

describe('isScheduledMessageEditSaved', () => {
  it('recognises a scheduled message saved by updateScheduledMessage', () => {
    expect(isScheduledMessageEditSaved({ status: 'scheduled' })).toBe(true);
  });

  it.each(['blocked', 'failed', 'nothing-to-send', 'sent'] as const)(
    'does not count a %s scheduled message result',
    (status) => {
      expect(isScheduledMessageEditSaved({ status })).toBe(false);
    },
  );

  it.each(['failed', 'nothing-to-send', 'sent'] as const)(
    'does not count a %s message send or edit',
    (submitResult) => {
      expect(isScheduledMessageEditSaved(submitResult)).toBe(false);
    },
  );
});

describe('getScheduleFailureNotification', () => {
  it('reports a failed request as an error carrying the original error', () => {
    const error = new Error('failed');

    expect(getScheduleFailureNotification({ error, status: 'failed' })).toEqual(
      expect.objectContaining({
        error,
        severity: 'error',
        type: CORE_NOTIFICATION_TYPE.scheduledMessageCreateFailed,
      }),
    );
  });

  it('leaves out an original error that is not an Error', () => {
    expect(getScheduleFailureNotification({ error: 'failed', status: 'failed' })).toEqual(
      expect.objectContaining({ error: undefined }),
    );
  });

  it('reports a blocked message as a warning', () => {
    expect(getScheduleFailureNotification({ status: 'blocked' })).toEqual(
      expect.objectContaining({
        severity: 'warning',
        type: CORE_NOTIFICATION_TYPE.scheduledMessageBlocked,
      }),
    );
  });

  it.each(['scheduled', 'sent', 'nothing-to-send'] as const)(
    'reports nothing when the message is %s',
    (status) => {
      expect(getScheduleFailureNotification({ status })).toBeUndefined();
    },
  );
});

describe('getFocusTargetAfterRowRemoval', () => {
  const ACTION_BUTTON_CLASS = 'str-chat__scheduled-message-actions-button';

  const renderRows = (rowCount: number, { inDialog = true } = {}) => {
    const root = document.createElement('div');
    if (inDialog) root.setAttribute('role', 'dialog');
    const list = document.createElement('ul');
    const rows = Array.from({ length: rowCount }, () => {
      const listItem = document.createElement('li');
      const row = document.createElement('div');
      const actionButton = document.createElement('button');
      actionButton.className = ACTION_BUTTON_CLASS;
      row.appendChild(actionButton);
      listItem.appendChild(row);
      list.appendChild(listItem);
      return { actionButton, row };
    });
    root.appendChild(list);
    return { root, rows };
  };

  it("returns the next row's action button", () => {
    const { rows } = renderRows(3);

    expect(getFocusTargetAfterRowRemoval(rows[1].row)).toBe(rows[2].actionButton);
  });

  it("returns the previous row's action button for the last row", () => {
    const { rows } = renderRows(2);

    expect(getFocusTargetAfterRowRemoval(rows[1].row)).toBe(rows[0].actionButton);
  });

  it('returns the dialog the only row is in', () => {
    const { root, rows } = renderRows(1);

    expect(getFocusTargetAfterRowRemoval(rows[0].row)).toBe(root);
  });

  it('returns nothing for the only row outside a dialog', () => {
    const { rows } = renderRows(1, { inDialog: false });

    expect(getFocusTargetAfterRowRemoval(rows[0].row)).toBeNull();
  });
});
