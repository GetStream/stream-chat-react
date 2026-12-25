import type React from 'react';
import { renderHook } from '@testing-library/react';

import { useBaseMessageActionSetFilter } from '../hooks';
import type { MessageActionSetItem } from '../MessageActions';
import { MessageProvider } from '../../../context';
import {
  generateMessage,
  generateUser,
  initClientWithChannels,
  mockMessageContext,
} from '../../../mock-builders';
import { Channel } from '../../Channel';
import { Chat } from '../../Chat';

const me = generateUser({ id: 'me' });

const renderFilter = async (messageActionSet: MessageActionSetItem[]) => {
  const {
    channels: [channel],
    client,
  } = await initClientWithChannels({ customUser: me });
  const message = generateMessage({ user: me });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Chat client={client}>
      <Channel channel={channel}>
        <MessageProvider value={mockMessageContext({ isMyMessage: () => true, message })}>
          {children}
        </MessageProvider>
      </Channel>
    </Chat>
  );

  return renderHook(() => useBaseMessageActionSetFilter(messageActionSet), { wrapper });
};

describe('useBaseMessageActionSetFilter', () => {
  // `isVisible` runs on every render, so a rule that depends on the time (a message edit window)
  // applies when the menu opens. The result must still keep its reference while it is unchanged, or
  // everything downstream (the split into quick and dropdown actions) would redo its work.
  it('runs isVisible on every render and keeps the result while it is unchanged', async () => {
    let visible = true;
    const isVisible = vi.fn(() => visible);
    const Component = () => null;
    const messageActionSet: MessageActionSetItem[] = [
      { Component, isVisible, placement: 'dropdown', type: 'custom' },
      { Component, placement: 'dropdown', type: 'other' },
    ];

    const { rerender, result } = await renderFilter(messageActionSet);
    const first = result.current;
    expect(first.map((action) => 'type' in action && action.type)).toEqual([
      'custom',
      'other',
    ]);

    const callsBefore = isVisible.mock.calls.length;
    rerender();
    expect(isVisible.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(result.current).toBe(first);

    visible = false;
    rerender();
    expect(result.current).not.toBe(first);
    expect(result.current.map((action) => 'type' in action && action.type)).toEqual([
      'other',
    ]);

    const hidden = result.current;
    rerender();
    expect(result.current).toBe(hidden);
  });
});
