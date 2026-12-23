import type { StreamChat } from 'stream-chat';

/**
 * Channel type configuration through a server-side client: list the app's channel types, read
 * one, and update it. The browser SDK has no channel-type methods, so these go through
 * `client.api.sendRequest`, like the other methods of this dialog.
 */

/** A channel type's configuration as the API returns it, minus the response's own bookkeeping. */
export type ChannelTypeConfig = Record<string, unknown>;

/** Returned with the configuration but not part of it. */
const RESPONSE_ONLY_KEYS = new Set(['duration', 'metadata']);

/** Part of the configuration, but the API does not take them in an update. */
export const READ_ONLY_CHANNEL_TYPE_KEYS = new Set(['created_at', 'name', 'updated_at']);

/**
 * Fields every update must carry. Sent with their current values when they did not change, so
 * an update can name only the fields that did.
 */
const REQUIRED_UPDATE_KEYS = ['automod', 'automod_behavior', 'max_message_length'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * The API returns `commands` as command objects but takes a list of command names, so the
 * editable configuration holds the names.
 */
const toCommandNames = (commands: unknown) =>
  Array.isArray(commands)
    ? commands.map((command) =>
        isRecord(command) && typeof command.name === 'string' ? command.name : command,
      )
    : commands;

const toChannelTypeConfig = (response: unknown): ChannelTypeConfig => {
  if (!isRecord(response)) throw new Error('The channel type response is not an object.');

  return Object.fromEntries(
    Object.entries(response)
      .filter(([key]) => !RESPONSE_ONLY_KEYS.has(key))
      .map(([key, value]) => [key, key === 'commands' ? toCommandNames(value) : value]),
  );
};

export const listChannelTypeNames = async (client: StreamChat) => {
  // Typed as `unknown` so `isRecord` narrows to a record rather than to `{ metadata }`.
  const response: unknown = await client.api.sendRequest<unknown>(
    'GET',
    '/api/v2/chat/channeltypes',
  );
  const channelTypes = isRecord(response) ? response.channel_types : undefined;

  return Object.keys(isRecord(channelTypes) ? channelTypes : {}).sort((left, right) =>
    left.localeCompare(right),
  );
};

export const getChannelTypeConfig = async (client: StreamChat, name: string) =>
  toChannelTypeConfig(
    await client.api.sendRequest<unknown>('GET', '/api/v2/chat/channeltypes/{name}', {
      name,
    }),
  );

/**
 * Sends `changes`, plus the fields every update must carry, then reads the channel type back, so
 * the caller gets the stored configuration in the same shape `getChannelTypeConfig` returns.
 */
export const updateChannelTypeConfig = async ({
  changes,
  client,
  current,
  name,
}: {
  changes: ChannelTypeConfig;
  client: StreamChat;
  current: ChannelTypeConfig;
  name: string;
}) => {
  const required = Object.fromEntries(
    REQUIRED_UPDATE_KEYS.filter((key) => key in current).map((key) => [
      key,
      current[key],
    ]),
  );

  await client.api.sendRequest<unknown>(
    'PUT',
    '/api/v2/chat/channeltypes/{name}',
    { name },
    undefined,
    { ...required, ...changes },
    'application/json',
  );

  return getChannelTypeConfig(client, name);
};
