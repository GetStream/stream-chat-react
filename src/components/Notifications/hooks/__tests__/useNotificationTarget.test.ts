import React from 'react';
import type { PropsWithChildren } from 'react';
import { renderHook } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';

import { useChannelListContext, useWorkspaceNavigation } from '../../../../context';
import { useChannelInstanceContext } from '../../../../context/ChannelInstanceContext';
import { useIsWithinChannelListItem } from '../../../../context/ChannelListItemContext';
import { useNotificationTarget } from '../useNotificationTarget';
import {
  HostNotificationTargetProvider,
  NotificationTargetProvider,
} from '../../NotificationTargetContext';
import type { NotificationTargetPanel } from '../../notificationTarget';
import { useThreadContext } from '../../../Threads/ThreadContext';
import { useLegacyThreadContext } from '../../../Thread';

declare module '../../notificationTarget' {
  interface CustomNotificationTargetPanels {
    'side-panel': true;
  }
}

// The hook reads channel scope from `useChannelInstanceContext().channel`, channel-list scope from
// `useChannelListContext().paginator` and the active view from
// `useWorkspaceNavigation().isThreadsView`.
vi.mock('../../../../context', () => ({
  useChannelListContext: vi.fn(),
  useWorkspaceNavigation: vi.fn(),
}));

vi.mock('../../../../context/ChannelInstanceContext', () => ({
  useChannelInstanceContext: vi.fn(),
}));

vi.mock('../../../../context/ChannelListItemContext', () => ({
  useIsWithinChannelListItem: vi.fn(),
}));

vi.mock('../../../Threads/ThreadContext', () => ({
  useThreadContext: vi.fn(),
}));

vi.mock('../../../Thread', () => ({
  useLegacyThreadContext: vi.fn(),
}));

const mockedUseChannelListContext = vi.mocked(useChannelListContext);
const mockedUseChannelInstanceContext = vi.mocked(useChannelInstanceContext);
const mockedUseIsWithinChannelListItem = vi.mocked(useIsWithinChannelListItem);
const mockedUseWorkspaceNavigation = vi.mocked(useWorkspaceNavigation);
const mockedUseLegacyThreadContext = vi.mocked(useLegacyThreadContext);
const mockedUseThreadContext = vi.mocked(useThreadContext);

const withProviders =
  (...panels: NotificationTargetPanel[]) =>
  ({ children }: PropsWithChildren) =>
    panels.reduceRight<React.ReactNode>(
      (subtree, panel) =>
        React.createElement(NotificationTargetProvider, { panel }, subtree),
      children,
    );

const withHostProvider = ({ children }: PropsWithChildren) =>
  React.createElement(HostNotificationTargetProvider, null, children);

describe('useNotificationTarget', () => {
  beforeEach(() => {
    mockedUseChannelListContext.mockReturnValue(fromPartial({}));
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({}));
    mockedUseIsWithinChannelListItem.mockReturnValue(false);
    mockedUseWorkspaceNavigation.mockReturnValue(fromPartial({ isThreadsView: false }));
    mockedUseLegacyThreadContext.mockReturnValue(fromPartial({}));
    mockedUseThreadContext.mockReturnValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('returns channel when channel context exists', () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('channel');
  });

  it('returns thread when thread context exists', () => {
    mockedUseThreadContext.mockReturnValue(fromPartial({}));

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('thread');
  });

  it('returns channel-list for channels view without thread or channel context', () => {
    mockedUseWorkspaceNavigation.mockReturnValue(fromPartial({ isThreadsView: false }));
    mockedUseChannelListContext.mockReturnValue(fromPartial({ paginator: {} }));

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('channel-list');
  });

  it('returns channel-list inside a channel-list row without a channel list context', () => {
    mockedUseIsWithinChannelListItem.mockReturnValue(true);

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('channel-list');
  });

  it('returns channel-list inside a channel-list row in the threads view', () => {
    mockedUseWorkspaceNavigation.mockReturnValue(fromPartial({ isThreadsView: true }));
    mockedUseIsWithinChannelListItem.mockReturnValue(true);

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('channel-list');
  });

  it('returns channel inside a Channel subtree even within a channel-list row', () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));
    mockedUseIsWithinChannelListItem.mockReturnValue(true);

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('channel');
  });

  it('returns thread-list for threads view without thread or channel context', () => {
    mockedUseWorkspaceNavigation.mockReturnValue(fromPartial({ isThreadsView: true }));

    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBe('thread-list');
  });

  it('returns undefined when no context providers are available', () => {
    const { result } = renderHook(() => useNotificationTarget());

    expect(result.current).toBeUndefined();
  });

  it('returns the provider panel over the threads view', () => {
    mockedUseWorkspaceNavigation.mockReturnValue(fromPartial({ isThreadsView: true }));
    mockedUseChannelListContext.mockReturnValue(fromPartial({ paginator: {} }));

    const { result } = renderHook(() => useNotificationTarget(), {
      wrapper: withProviders('channel-list'),
    });

    expect(result.current).toBe('channel-list');
  });

  it('names the thread panel inside a host provider in a thread', () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));
    mockedUseThreadContext.mockReturnValue(fromPartial({}));

    const { result } = renderHook(() => useNotificationTarget(), {
      wrapper: withHostProvider,
    });

    expect(result.current).toBe('thread');
  });

  it('names the channel panel inside a host provider outside a thread', () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));

    const { result } = renderHook(() => useNotificationTarget(), {
      wrapper: withHostProvider,
    });

    expect(result.current).toBe('channel');
  });

  it("keeps an app's explicit thread panel outside a thread", () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));

    const { result } = renderHook(() => useNotificationTarget(), {
      wrapper: withProviders('thread'),
    });

    expect(result.current).toBe('thread');
  });

  it('returns an app-defined provider panel over the channel and thread contexts', () => {
    mockedUseChannelInstanceContext.mockReturnValue(fromPartial({ channel: {} }));
    mockedUseThreadContext.mockReturnValue(fromPartial({}));

    const { result } = renderHook(() => useNotificationTarget(), {
      wrapper: withProviders('channel', 'side-panel'),
    });

    expect(result.current).toBe('side-panel');
  });
});
