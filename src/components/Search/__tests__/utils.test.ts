import { fromPartial } from '@total-typescript/shoehorn';
import type { Channel } from 'stream-chat';

import {
  generateChannel,
  generateUser,
  getTestClientWithUser,
} from '../../../mock-builders';
import { isDmChannel } from '../../../utils/isDmChannel';
import { directMessageExists, prepareNewDirectMessage } from '../utils';

const me = generateUser({ id: 'me' });
const mateo = generateUser({ id: 'mateo' });
const createdChannel = { id: '!members-dm', type: 'messaging' };

const setup = async () => {
  const client = await getTestClientWithUser(me);
  const channel = client.channel('messaging', {
    members: [{ user_id: me.id }, { user_id: mateo.id }],
  });
  const create = vi
    .spyOn(client, 'getOrCreateDistinctChannel')
    .mockResolvedValue(fromPartial(generateChannel({ channel: createdChannel })));
  const ingest = vi.spyOn(client.channelManager, 'ingestChannel');
  const sendMessage = vi
    .spyOn(client, 'sendMessage')
    .mockImplementation((_path, { message }) =>
      Promise.resolve(fromPartial({ message: message as object })),
    );

  return { channel, client, create, ingest, sendMessage };
};

const compose = async (channel: Channel, text: string) => {
  channel.messageComposer.textComposer.setText(text);
  const composition = await channel.messageComposer.compose();
  channel.messageComposer.clear();
  return composition as NonNullable<typeof composition>;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('directMessageExists', () => {
  it('looks the channel up by exactly the two members', async () => {
    const { channel, client, create } = await setup();
    const lookUp = vi.spyOn(client, 'queryMembers').mockResolvedValue(fromPartial({}));

    expect(await directMessageExists(channel, mateo.id)).toBe(true);
    expect(lookUp).toHaveBeenCalledWith({
      payload: {
        filter_conditions: {},
        limit: 1,
        members: [{ user_id: me.id }, { user_id: mateo.id }],
        type: 'messaging',
      },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('is false when the server answers that the channel does not exist', async () => {
    const { channel, client } = await setup();
    vi.spyOn(client, 'queryMembers').mockRejectedValue({ code: 16 });

    expect(await directMessageExists(channel, mateo.id)).toBe(false);
  });

  it('throws any other error', async () => {
    const { channel, client } = await setup();
    vi.spyOn(client, 'queryMembers').mockRejectedValue(new Error('network down'));

    await expect(directMessageExists(channel, mateo.id)).rejects.toThrow('network down');
  });
});

describe('prepareNewDirectMessage', () => {
  it('shows both members and an empty message list without creating the channel', async () => {
    const { channel, create } = await setup();

    prepareNewDirectMessage(channel, mateo);

    expect(channel.state.members).toMatchObject({
      [mateo.id]: { channel_role: 'channel_member', user: mateo },
      [me.id]: { channel_role: 'owner', user: { id: me.id } },
    });
    expect(isDmChannel({ channel, ownUserId: me.id })).toBe(true);
    expect(channel.messagePaginator.items).toEqual([]);
    expect(create).not.toHaveBeenCalled();
  });

  it("prefers the client's copy of the other user", async () => {
    const { channel, client } = await setup();
    const onlineMateo = { ...mateo, online: true };
    client.state.updateUser(onlineMateo);

    prepareNewDirectMessage(channel, { ...mateo, online: false });

    expect(channel.state.members[mateo.id].user).toEqual(onlineMateo);
  });

  it('creates and lists the channel once for two first messages', async () => {
    const { channel, create, ingest, sendMessage } = await setup();
    prepareNewDirectMessage(channel, mateo);
    const first = await compose(channel, 'one');
    const second = await compose(channel, 'two');

    await Promise.all([
      channel.messageOperations.send(first),
      channel.messageOperations.send(second),
    ]);

    expect(create).toHaveBeenCalledOnce();
    expect(ingest).toHaveBeenCalledWith(channel);
    expect(
      sendMessage.mock.calls.map(([path, { message }]) => [path.id, message?.text]),
    ).toEqual([
      [createdChannel.id, 'one'],
      [createdChannel.id, 'two'],
    ]);
  });

  it('creates the channel with a scheduled first message', async () => {
    const { channel, create, sendMessage } = await setup();
    const scheduledAt = new Date('2030-01-01');
    prepareNewDirectMessage(channel, mateo);
    channel.messageComposer.textComposer.setText('later');

    await channel.messageComposer.scheduleMessage(scheduledAt);

    expect(create).toHaveBeenCalledOnce();
    expect(sendMessage).toHaveBeenCalledWith(
      createdChannel,
      expect.objectContaining({ scheduled_at: scheduledAt }),
      undefined,
    );
  });

  it('creates the channel when a failed first message is sent again', async () => {
    const { channel, create, sendMessage } = await setup();
    create.mockRejectedValueOnce(new Error('network down'));
    prepareNewDirectMessage(channel, mateo);
    const composition = await compose(channel, 'hello');

    await expect(channel.messageOperations.send(composition)).rejects.toThrow(
      'network down',
    );
    expect(sendMessage).not.toHaveBeenCalled();
    const [failedMessage] = channel.messagePaginator.items ?? [];
    expect(failedMessage.status).toBe('failed');
    await channel.messageOperations.retry({ localMessage: failedMessage });

    expect(create).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenCalledOnce();
  });

  it("runs the app's own retry request after creating the channel", async () => {
    const { channel, client, create } = await setup();
    const retrySendMessageRequest = vi.fn((params, defaultRequest) =>
      defaultRequest(params),
    );
    client.config.set({ channel: { requestHandlers: { retrySendMessageRequest } } });
    create.mockRejectedValueOnce(new Error('network down'));
    prepareNewDirectMessage(channel, mateo);
    const composition = await compose(channel, 'hello');
    await expect(channel.messageOperations.send(composition)).rejects.toThrow(
      'network down',
    );
    const [failedMessage] = channel.messagePaginator.items ?? [];

    await channel.messageOperations.retry({ localMessage: failedMessage });

    expect(retrySendMessageRequest).toHaveBeenCalledOnce();
    expect(create.mock.invocationCallOrder[1]).toBeLessThan(
      retrySendMessageRequest.mock.invocationCallOrder[0],
    );
  });

  it("runs the app's own send request after creating the channel", async () => {
    const { channel, client, create, sendMessage } = await setup();
    const sendMessageRequest = vi.fn((params, defaultRequest) => defaultRequest(params));
    client.config.set({ channel: { requestHandlers: { sendMessageRequest } } });
    prepareNewDirectMessage(channel, mateo);

    await channel.messageOperations.send(await compose(channel, 'hello'));

    expect(sendMessageRequest).toHaveBeenCalledOnce();
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(
      sendMessageRequest.mock.invocationCallOrder[0],
    );
    expect(sendMessage).toHaveBeenCalledOnce();
  });
});
