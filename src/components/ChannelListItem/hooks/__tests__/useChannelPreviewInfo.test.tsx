import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Event } from 'stream-chat';

import { ChatContext } from '../../../../context/ChatContext';
import type { ChatContextValue } from '../../../../context/ChatContext';
import { TranslationProvider } from '../../../../context/TranslationContext';
import {
  generateChannel,
  generateMember,
  generateUser,
  getOrCreateChannelApi,
  getTestClientWithUser,
  mockTranslationContextValue,
  useMockedApis,
} from '../../../../mock-builders';
import type { ChannelDisplayState } from '../../channelDisplayState';
import { useChannelPreviewInfo } from '../useChannelPreviewInfo';

const clientUser = generateUser({ id: 'current-user' });

const getClientAndChannel = async (channelOverrides = {}) => {
  const client = await getTestClientWithUser(clientUser);
  const mockedChannel = generateChannel({
    members: [
      generateMember({ user: clientUser }),
      generateMember({ user: generateUser() }),
    ],
    ...channelOverrides,
  });

  // eslint-disable-next-line react-hooks/rules-of-hooks
  useMockedApis(client, [getOrCreateChannelApi(mockedChannel)]);

  const channel = client.channel('messaging', mockedChannel.channel.id);
  await channel.watch();

  return { channel, client };
};

const fallbackOther = generateUser({
  id: 'fallback-other',
  image: 'fallback-other.jpg',
  name: 'Fallback Other',
});

const directMessageFallback: ChannelDisplayState = {
  data: { custom: {} },
  members: {
    [clientUser.id]: generateMember({ user: clientUser }),
    [fallbackOther.id]: generateMember({ user: fallbackOther }),
  },
};

const createWrapper = (client) =>
  function Wrapper({ children }) {
    return (
      <ChatContext.Provider
        value={fromPartial<ChatContextValue>({
          client,
          theme: 'messaging light',
        })}
      >
        <TranslationProvider value={mockTranslationContextValue()}>
          {children}
        </TranslationProvider>
      </ChatContext.Provider>
    );
  };

describe('useChannelPreviewInfo', () => {
  describe('without channel', () => {
    it('returns undefined displayTitle and displayImage, empty groupChannelDisplayInfo', () => {
      const client = { off: vi.fn(), on: vi.fn() };
      const { result } = renderHook(() => useChannelPreviewInfo({}), {
        wrapper: createWrapper(client),
      });

      expect(result.current.displayTitle).toBeUndefined();
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.isGroupChannel).toBe(false);
      expect(result.current.displayImage).toBeUndefined();
      expect(result.current.groupChannelDisplayInfo).toEqual({
        members: [],
        overflowCount: undefined,
      });
      expect(client.on).not.toHaveBeenCalled();
    });
  });

  describe('with fallbackDisplayState', () => {
    it('draws the title and image from the fallback without a channel', async () => {
      const client = await getTestClientWithUser(clientUser);

      const { result } = renderHook(
        () => useChannelPreviewInfo({ fallbackDisplayState: directMessageFallback }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('Fallback Other');
      expect(result.current.displayImage).toBe('fallback-other.jpg');
    });

    it('draws the group members from the fallback', async () => {
      const client = await getTestClientWithUser(clientUser);
      const groupFallback: ChannelDisplayState = {
        data: { custom: {} },
        members: {
          a: generateMember({
            user: generateUser({ id: 'a', image: 'a.jpg', name: 'A' }),
          }),
          b: generateMember({
            user: generateUser({ id: 'b', image: 'b.jpg', name: 'B' }),
          }),
          [clientUser.id]: generateMember({ user: clientUser }),
        },
      };

      const { result } = renderHook(
        () => useChannelPreviewInfo({ fallbackDisplayState: groupFallback }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('A, B');
      expect(result.current.groupChannelDisplayInfo.members).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ imageUrl: 'a.jpg', userName: 'A' }),
          expect.objectContaining({ imageUrl: 'b.jpg', userName: 'B' }),
        ]),
      );
    });

    it('draws from the fallback while the channel is not loaded', async () => {
      const client = await getTestClientWithUser(clientUser);
      const channel = client.channel('messaging', 'not-loaded');

      const { result } = renderHook(
        () =>
          useChannelPreviewInfo({ channel, fallbackDisplayState: directMessageFallback }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('Fallback Other');
      expect(result.current.displayImage).toBe('fallback-other.jpg');
    });

    it('draws a loaded channel from its own state, not the fallback', async () => {
      const other = generateUser({ id: 'other', image: 'own.jpg', name: 'Own Other' });
      const { channel, client } = await getClientAndChannel({
        members: [generateMember({ user: clientUser }), generateMember({ user: other })],
      });

      const { result } = renderHook(
        () =>
          useChannelPreviewInfo({ channel, fallbackDisplayState: directMessageFallback }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('Own Other');
      expect(result.current.displayImage).toBe('own.jpg');
    });

    it('keeps the overrides over the fallback', async () => {
      const client = await getTestClientWithUser(clientUser);

      const { result } = renderHook(
        () =>
          useChannelPreviewInfo({
            fallbackDisplayState: directMessageFallback,
            overrideImage: 'override.jpg',
            overrideTitle: 'Override',
          }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('Override');
      expect(result.current.displayImage).toBe('override.jpg');
    });
  });

  describe('with channel', () => {
    it('returns displayTitle from channel (via useChannelDisplayName)', async () => {
      const channelName = 'Test Channel';
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { name: channelName } },
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.displayTitle).toBe(channelName);
    });

    it('returns displayImage from channel.data.custom.image', async () => {
      const imageUrl = 'https://channel-image.jpg';
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { image: imageUrl } },
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.displayImage).toBe(imageUrl);
    });

    it('returns groupChannelDisplayInfo with empty members for 2-member channel', async () => {
      const { channel, client } = await getClientAndChannel();

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.groupChannelDisplayInfo).toEqual({
        members: [],
        overflowCount: undefined,
      });
    });

    it('returns groupChannelDisplayInfo with members for 3+ member channel', async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: generateUser({ image: 'a.jpg', name: 'A' }) }),
          generateMember({ user: generateUser({ image: 'b.jpg', name: 'B' }) }),
          generateMember({ user: clientUser }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(
        result.current.groupChannelDisplayInfo.members.length,
      ).toBeGreaterThanOrEqual(2);
      expect(
        result.current.groupChannelDisplayInfo.members.every(
          (m) => 'imageUrl' in m && 'userName' in m,
        ),
      ).toBe(true);
    });

    it('does not re-render a group channel when a user outside it is updated', async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: generateUser({ image: 'a.jpg', name: 'A' }) }),
          generateMember({ user: generateUser({ image: 'b.jpg', name: 'B' }) }),
          generateMember({ user: clientUser }),
        ],
      });
      let renders = 0;
      const { result } = renderHook(
        () => {
          renders += 1;
          return useChannelPreviewInfo({ channel });
        },
        { wrapper: createWrapper(client) },
      );
      const before = result.current;
      const rendersBefore = renders;

      act(() => {
        client.dispatchEvent(
          fromPartial<Event>({
            type: 'user.updated',
            user: generateUser({ id: 'outsider', name: 'Outsider' }),
          }),
        );
      });

      expect(renders).toBe(rendersBefore);
      expect(result.current).toBe(before);
    });

    it('uses overrideTitle over channel display title', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { name: 'Channel Name' } },
      });

      const { result } = renderHook(
        () => useChannelPreviewInfo({ channel, overrideTitle: 'Custom Title' }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayTitle).toBe('Custom Title');
    });

    it('uses overrideTitle as the avatar name', async () => {
      const { channel, client } = await getClientAndChannel();

      const { result } = renderHook(
        () => useChannelPreviewInfo({ channel, overrideTitle: 'Custom Title' }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.avatarName).toBe('Custom Title');
    });

    it('names the avatar after the channel name', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { name: 'Design Review' } },
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.avatarName).toBe('Design Review');
      expect(result.current.isGroupChannel).toBe(false);
    });

    it("names a DM avatar after the other member's name", async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ name: 'Anne Smith' }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.avatarName).toBe('Anne Smith');
    });

    it('leaves the avatar name unset for a DM whose other member has no name', async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ id: 'SmithAnne', name: undefined }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      // The title keeps its placeholder; the avatar never takes its or the ID's initials.
      expect(result.current.displayTitle).toBe('Direct message');
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.isGroupChannel).toBe(false);
    });

    it('leaves displayTitle undefined for a channel without a name', async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ name: undefined }) }),
          generateMember({ user: generateUser({ name: undefined }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      // The views add the "Unnamed channel" fallback when they render, so an app's own `??` applies.
      expect(result.current.displayTitle).toBeUndefined();
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.isGroupChannel).toBe(true);
    });

    it('leaves the avatar name unset for a group without a name', async () => {
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ name: 'Anne' }) }),
          generateMember({ user: generateUser({ name: 'Bob' }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      // The title is built from member names; the avatar shows the members, then the people icon.
      expect(result.current.displayTitle).toBe('Anne, Bob');
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.isGroupChannel).toBe(true);
    });

    it('counts a group by its member_count when only two members are loaded', async () => {
      // queryChannels with a member limit: a 10-member group arrives with two members loaded.
      const { channel, client } = await getClientAndChannel({
        channel: { member_count: 10 },
        members: [
          generateMember({ user: clientUser }),
          generateMember({
            user: generateUser({ image: 'https://anne.jpg', name: 'Anne Smith' }),
          }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      // Not a DM: no title, image or avatar name from Anne, and the group shows its loaded members.
      expect(result.current.isGroupChannel).toBe(true);
      expect(result.current.displayTitle).toBeUndefined();
      expect(result.current.displayImage).toBeUndefined();
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.groupChannelDisplayInfo.members).toEqual(
        expect.arrayContaining([expect.objectContaining({ userName: 'Anne Smith' })]),
      );
    });

    it('counts a member added after the query before member_count catches up', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { member_count: 2 },
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ name: 'Anne Smith' }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });
      expect(result.current.isGroupChannel).toBe(false);

      // `member.added` adds the member to `channel.state.members` but leaves `member_count` at 2.
      act(() => {
        client.dispatchEvent({
          channel_id: channel.id,
          channel_type: channel.type,
          cid: channel.cid,
          member: generateMember({ user: generateUser({ name: 'Bob Lee' }) }),
          type: 'member.added',
        } as Event);
      });

      expect(channel.state.member_count).toBe(2);
      expect(result.current.isGroupChannel).toBe(true);
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.displayTitle).toBe('Anne Smith, Bob Lee');
    });

    it('treats a channel with member_count 2 as a DM', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { member_count: 2 },
        members: [
          generateMember({ user: clientUser }),
          generateMember({ user: generateUser({ name: 'Anne Smith' }) }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.isGroupChannel).toBe(false);
      expect(result.current.displayTitle).toBe('Anne Smith');
      expect(result.current.avatarName).toBe('Anne Smith');
    });

    it('treats two members neither of whom is the current user as a group', async () => {
      // A moderator viewing a DM between Alice and Bob.
      const { channel, client } = await getClientAndChannel({
        channel: { member_count: 2 },
        members: [
          generateMember({
            user: generateUser({ id: 'alice', image: 'alice.jpg', name: 'Alice' }),
          }),
          generateMember({
            user: generateUser({ id: 'bob', image: undefined, name: 'Bob' }),
          }),
        ],
      });

      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      expect(result.current.isGroupChannel).toBe(true);
      expect(result.current.displayTitle).toBe('Alice, Bob');
      // Neither member's own name or image stands for the channel.
      expect(result.current.avatarName).toBeUndefined();
      expect(result.current.displayImage).toBeUndefined();
      expect(
        result.current.groupChannelDisplayInfo.members.map(({ userName }) => userName),
      ).toEqual(['Alice', 'Bob']);
    });

    it('uses overrideImage over channel display image', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { image: 'https://channel.jpg' } },
      });

      const { result } = renderHook(
        () => useChannelPreviewInfo({ channel, overrideImage: 'https://override.jpg' }),
        { wrapper: createWrapper(client) },
      );

      expect(result.current.displayImage).toBe('https://override.jpg');
    });

    it('shows an updated member in a DM title and image', async () => {
      const other = generateUser({ id: 'other', image: 'before.jpg', name: 'Before' });
      const { channel, client } = await getClientAndChannel({
        members: [generateMember({ user: clientUser }), generateMember({ user: other })],
      });
      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });
      expect(result.current.displayTitle).toBe('Before');
      expect(result.current.displayImage).toBe('before.jpg');

      act(() => {
        client.dispatchEvent(
          fromPartial<Event>({
            type: 'user.updated',
            user: { ...other, image: 'after.jpg', name: 'After' },
          }),
        );
      });

      expect(result.current.displayTitle).toBe('After');
      expect(result.current.displayImage).toBe('after.jpg');
    });

    it('shows an updated member in the group members', async () => {
      const a = generateUser({ id: 'a', image: 'a.jpg', name: 'A' });
      const { channel, client } = await getClientAndChannel({
        members: [
          generateMember({ user: a }),
          generateMember({ user: generateUser({ image: 'b.jpg', name: 'B' }) }),
          generateMember({ user: clientUser }),
        ],
      });
      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      act(() => {
        client.dispatchEvent(
          fromPartial<Event>({
            type: 'user.updated',
            user: { ...a, image: 'a2.jpg', name: 'A2' },
          }),
        );
      });

      expect(result.current.groupChannelDisplayInfo.members).toContainEqual(
        expect.objectContaining({ imageUrl: 'a2.jpg', userName: 'A2' }),
      );
    });

    it('keeps overrideImage when a member is updated', async () => {
      const other = generateUser({ id: 'other', image: 'before.jpg' });
      const { channel, client } = await getClientAndChannel({
        members: [generateMember({ user: clientUser }), generateMember({ user: other })],
      });
      const { result } = renderHook(
        () => useChannelPreviewInfo({ channel, overrideImage: 'https://override.jpg' }),
        { wrapper: createWrapper(client) },
      );

      act(() => {
        client.dispatchEvent(
          fromPartial<Event>({
            type: 'user.updated',
            user: { ...other, image: 'after.jpg' },
          }),
        );
      });

      expect(result.current.displayImage).toBe('https://override.jpg');
    });

    it('follows channel.data, e.g. after channel.updated', async () => {
      const { channel, client } = await getClientAndChannel({
        channel: { custom: { image: 'https://before.jpg' } },
      });
      const { result } = renderHook(() => useChannelPreviewInfo({ channel }), {
        wrapper: createWrapper(client),
      });

      act(() => {
        channel.data = { ...channel.data, custom: { image: 'https://after.jpg' } };
      });

      expect(result.current.displayImage).toBe('https://after.jpg');
    });
  });
});
