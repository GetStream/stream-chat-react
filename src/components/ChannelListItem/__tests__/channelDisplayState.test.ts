import { generateMember, generateUser } from '../../../mock-builders';
import { resolveChannelDisplayState } from '../channelDisplayState';
import type { ChannelDisplayState } from '../channelDisplayState';

const emptyChannelDisplayState: ChannelDisplayState = { data: undefined, members: {} };

const fallbackDisplayState: ChannelDisplayState = {
  data: { custom: { name: 'Fallback' } },
  members: {},
};

describe('resolveChannelDisplayState', () => {
  it("keeps the channel's own state when it has data", () => {
    const channelDisplayState: ChannelDisplayState = {
      data: { custom: { name: 'Own' } },
      members: {},
    };

    expect(resolveChannelDisplayState(channelDisplayState, fallbackDisplayState)).toBe(
      channelDisplayState,
    );
  });

  it("keeps the channel's own state when it has members only", () => {
    const user = generateUser();
    const channelDisplayState: ChannelDisplayState = {
      data: undefined,
      members: { [user.id]: generateMember({ user }) },
    };

    expect(resolveChannelDisplayState(channelDisplayState, fallbackDisplayState)).toBe(
      channelDisplayState,
    );
  });

  it("uses the fallback while the channel's state has neither data nor members", () => {
    expect(
      resolveChannelDisplayState(emptyChannelDisplayState, fallbackDisplayState),
    ).toBe(fallbackDisplayState);
  });

  it("uses the fallback while the channel's data is empty, as before it is loaded", () => {
    expect(
      resolveChannelDisplayState({ data: {}, members: {} }, fallbackDisplayState),
    ).toBe(fallbackDisplayState);
  });

  it('uses the fallback without a channel state', () => {
    expect(resolveChannelDisplayState(undefined, fallbackDisplayState)).toBe(
      fallbackDisplayState,
    );
  });

  it("keeps the channel's empty state without a fallback", () => {
    expect(resolveChannelDisplayState(emptyChannelDisplayState, undefined)).toBe(
      emptyChannelDisplayState,
    );
  });

  it('resolves to nothing without either', () => {
    expect(resolveChannelDisplayState(undefined, undefined)).toBeUndefined();
  });
});
