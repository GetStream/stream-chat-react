import type { Channel, ChannelMemberResponse, UserResponse } from 'stream-chat';

import { DOES_NOT_EXIST_ERROR_CODE, NEW_DIRECT_MESSAGE_CAPABILITIES } from './constants';

type RequestHandler<Params, Response> = (
  params: Params,
  defaultRequest: (params: Params) => Promise<Response>,
) => Promise<Response>;

const isDoesNotExistError = (error: unknown) =>
  (error as { code?: number }).code === DOES_NOT_EXIST_ERROR_CODE;

export const directMessageExists = async (channel: Channel, otherUserId: string) => {
  const client = channel.getClient();
  const memberIds = [client.userId as string, otherUserId];

  try {
    await client.queryMembers({
      payload: {
        filter_conditions: {},
        limit: 1,
        members: memberIds.map((user_id) => ({ user_id })),
        type: channel.type,
      },
    });
    return true;
  } catch (error) {
    if (isDoesNotExistError(error)) return false;
    throw error;
  }
};

const toMember = (user: UserResponse, channel_role: string) =>
  ({ channel_role, user, user_id: user.id }) as ChannelMemberResponse;

const showAsEmptyDirectMessage = (channel: Channel, otherUser: UserResponse) => {
  const { messagePaginator, state } = channel;
  const client = channel.getClient();
  const ownUser = client.user as UserResponse;
  const otherUserWithPresence = client.state.users[otherUser.id] ?? otherUser;

  state.members = {
    [otherUser.id]: toMember(otherUserWithPresence, 'channel_member'),
    [ownUser.id]: toMember(ownUser, 'owner'),
  };
  channel.data = {
    ...channel.data,
    member_count: 2,
    own_capabilities: NEW_DIRECT_MESSAGE_CAPABILITIES,
  };
  messagePaginator.placeExternalQueryPage([], messagePaginator.pageSize);
};

const createAndListChannel = async (channel: Channel) => {
  const createdChannel = await channel.watch();
  channel.getClient().channelManager.ingestChannel(createdChannel);
};

const withChannelCreation =
  <Params, Response>(
    channel: Channel,
    handler: RequestHandler<Params, Response> = (params, defaultRequest) =>
      defaultRequest(params),
  ): RequestHandler<Params, Response> =>
  async (params, defaultRequest) => {
    if (channel.isProvisional) await createAndListChannel(channel);
    return await handler(params, defaultRequest);
  };

const createOnFirstMessage = (channel: Channel) => {
  const { requestHandlers = {} } = channel.configState.getLatestValue();
  const { retrySendMessageRequest, scheduleMessageRequest, sendMessageRequest } =
    requestHandlers;

  channel.configState.partialNext({
    requestHandlers: {
      ...requestHandlers,
      retrySendMessageRequest:
        retrySendMessageRequest && withChannelCreation(channel, retrySendMessageRequest),
      scheduleMessageRequest: withChannelCreation(channel, scheduleMessageRequest),
      sendMessageRequest: withChannelCreation(channel, sendMessageRequest),
    },
  });
};

export const prepareNewDirectMessage = (channel: Channel, otherUser: UserResponse) => {
  const isAlreadyPrepared = !!channel.messagePaginator.items;
  if (isAlreadyPrepared) return;

  showAsEmptyDirectMessage(channel, otherUser);
  createOnFirstMessage(channel);
};
