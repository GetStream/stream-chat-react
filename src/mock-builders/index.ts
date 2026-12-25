import { fromPartial } from '@total-typescript/shoehorn';
import { StreamChat } from 'stream-chat';
import type { TokenManager, UserResponse } from 'stream-chat';
import { nanoid } from 'nanoid';

const apiKey = 'API_KEY';
const token = 'dummy_token';

const connectUser = (client: StreamChat, user: Partial<UserResponse>) =>
  new Promise<void>((resolve) => {
    // Set before the socket is marked up, as the real `connectUser` does, for store subscribers.
    client.user = { ...user, mutes: [] } as UserResponse;
    client['_user'] = { ...user } as UserResponse;
    // `userID` is a getter derived from `client.user?.id` (set above), so it is not assigned.
    // Marks the socket up: `channel.watch()` and `client.queryChannels()` wait for a live
    // connection instead of degrading to `watch: false`. Written through the public store, not the
    // internal `_setStatus`; `lastHealthyAt` is stamped since a real socket never goes online
    // without it.
    client.wsConnection.state.partialNext({
      isHealthy: true,
      lastHealthyAt: new Date(),
    });
    // The request layer holds any watching request until a connection ID exists, so omitting this
    // makes every mocked `watch()` wait forever.
    client.connectionIdManager.resolveConnectionId('dummy_connection_id');
    client.wsPromise = Promise.resolve() as StreamChat['wsPromise'];
    resolve();
  });

interface MockClientOverrides {
  getAppSettings?: StreamChat['getAppSettings'];
  queryReactions?: StreamChat['queryReactions'];
  queryScheduledMessages?: StreamChat['queryScheduledMessages'];
}

function mockClient(client: StreamChat, mocks: MockClientOverrides = {}) {
  vi.spyOn(client, '_setToken').mockResolvedValue();
  vi.spyOn(client, 'openConnection').mockReturnValue(undefined);
  vi.spyOn(client, 'getAppSettings').mockImplementation(
    mocks.getAppSettings ?? ((() => Promise.resolve({})) as StreamChat['getAppSettings']),
  );
  vi.spyOn(client, 'queryReactions').mockImplementation(
    mocks.queryReactions ??
      ((() => Promise.resolve({})) as unknown as StreamChat['queryReactions']),
  );
  vi.spyOn(client, 'queryScheduledMessages').mockImplementation(
    mocks.queryScheduledMessages ??
      ((() =>
        Promise.resolve({
          duration: '',
          scheduled_messages: [],
        })) as unknown as StreamChat['queryScheduledMessages']),
  );
  client.tokenManager = fromPartial<TokenManager>({
    getToken: vi.fn(() => token),
    tokenReady: vi.fn(() => true),
  });
  vi.spyOn(client, 'connectUser').mockImplementation(
    (_user) => connectUser(client, _user) as any,
  );
  return client;
}

export const getTestClient = (mocks?: MockClientOverrides) =>
  mockClient(new StreamChat(apiKey), mocks);

export const getTestClientWithUser = async (
  user: Partial<UserResponse> = { id: nanoid() },
) => {
  const client = mockClient(new StreamChat(apiKey));
  await connectUser(client, user);
  return client;
};

export const getRandomInt = (min: number, max: number) => {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min)) + min; // The maximum is exclusive and the minimum is inclusive
};

export * from './api';
export * from './event';
export * from './generator';
export * from './context';
export * from './translator';
export * from './utils';
