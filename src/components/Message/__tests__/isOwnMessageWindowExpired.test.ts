import type { Channel, LocalMessage } from 'stream-chat';

import {
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';
import { isOwnMessageWindowExpired, type OwnMessageWindowAction } from '../utils';
import { isMessageWindowExpiredError } from '../messageWindowExpiredError';

const WINDOW_SECONDS = 60;
const NOW = new Date('2026-12-18T12:00:00.000Z');
const me = generateUser({ id: 'me' });
const someoneElse = generateUser({ id: 'someone-else' });

const setupChannel = async ({
  capabilities = ['update-own-message', 'delete-own-message'],
  deleteWindow = WINDOW_SECONDS,
  editWindow = WINDOW_SECONDS,
}: {
  capabilities?: string[];
  deleteWindow?: number;
  editWindow?: number;
} = {}) => {
  const {
    channels: [channel],
  } = await initClientWithChannels({
    channelsData: [
      {
        channel: {
          config: {
            message_delete_window: deleteWindow,
            message_edit_window: editWindow,
          },
          own_capabilities: capabilities,
        },
      },
    ],
    customUser: me,
  });
  return channel;
};

const sentSecondsAgo = (seconds: number, overrides: Partial<LocalMessage> = {}) =>
  generateMessage({
    timestamp: new Date(NOW.getTime() - seconds * 1000),
    user: me,
    ...overrides,
  });

const expectBoth = (
  channel: Channel,
  message: LocalMessage,
  expected: Record<OwnMessageWindowAction, boolean>,
) =>
  expect({
    delete: isOwnMessageWindowExpired(channel, message, 'delete'),
    edit: isOwnMessageWindowExpired(channel, message, 'edit'),
  }).toEqual(expected);

describe('isOwnMessageWindowExpired', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is false inside the window', async () => {
    const channel = await setupChannel();
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS - 1), {
      delete: false,
      edit: false,
    });
  });

  it('is false exactly at the end of the window, as on the server', async () => {
    const channel = await setupChannel();
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS), { delete: false, edit: false });
  });

  it('is true past the window', async () => {
    const channel = await setupChannel();
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1), { delete: true, edit: true });
  });

  it('reads the edit and delete windows independently', async () => {
    const channel = await setupChannel({ deleteWindow: 3600 });
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1), {
      delete: false,
      edit: true,
    });
  });

  it('is false when the channel type sets no window (0)', async () => {
    const channel = await setupChannel({ deleteWindow: 0, editWindow: 0 });
    expectBoth(channel, sentSecondsAgo(86_400), { delete: false, edit: false });
  });

  it('is false for a user who may edit or delete any message', async () => {
    const channel = await setupChannel({
      capabilities: ['update-own-message', 'update-any-message', 'delete-own-message'],
    });
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1), {
      delete: true,
      edit: false,
    });

    const moderatorChannel = await setupChannel({
      capabilities: ['delete-own-message', 'delete-any-message'],
    });
    expectBoth(moderatorChannel, sentSecondsAgo(WINDOW_SECONDS + 1), {
      delete: false,
      edit: true,
    });
  });

  it('is false before the channel has been queried (no server config)', async () => {
    const channel = await setupChannel();
    vi.spyOn(channel, 'serverConfig', 'get').mockReturnValue(undefined);
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1), {
      delete: false,
      edit: false,
    });
  });

  it('is false for a message without created_at', async () => {
    const channel = await setupChannel();
    const message = {
      ...sentSecondsAgo(WINDOW_SECONDS + 1),
      created_at: undefined,
    } as unknown as LocalMessage;
    expectBoth(channel, message, { delete: false, edit: false });
  });

  it("is false for another user's message", async () => {
    const channel = await setupChannel();
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1, { user: someoneElse }), {
      delete: false,
      edit: false,
    });
  });

  it.each([
    ['a message still sending', { status: 'sending' }],
    ['a send that failed', { status: 'failed' }],
    ['a bounced message', { type: 'error' as const }],
  ])('is false for %s, which exists only on this device', async (_, overrides) => {
    const channel = await setupChannel();
    expectBoth(channel, sentSecondsAgo(WINDOW_SECONDS + 1, overrides), {
      delete: false,
      edit: false,
    });
  });

  it('is true for a failed edit of a message the server has', async () => {
    const channel = await setupChannel();
    const message = sentSecondsAgo(WINDOW_SECONDS + 1, {
      message_text_updated_at: sentSecondsAgo(0).created_at,
      status: 'failed',
    });
    expectBoth(channel, message, { delete: true, edit: true });
  });
});

describe('isMessageWindowExpiredError', () => {
  it.each([
    ['an API error with code 142', { code: 142 }, true],
    [
      'an unwrapped HTTP error with code 142 in its body',
      { code: 'ERR_BAD_REQUEST', response: { data: { code: 142 } } },
      true,
    ],
    ['an API error with another code', { code: 17 }, false],
    ['an error without a code', new Error('Network Error'), false],
    ['nothing', undefined, false],
  ])('recognises %s: %s', (_, error, expected) => {
    expect(isMessageWindowExpiredError(error)).toBe(expected);
  });
});
