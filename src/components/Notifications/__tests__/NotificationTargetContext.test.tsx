import React from 'react';
import type { PropsWithChildren } from 'react';
import { renderHook } from '@testing-library/react';

import {
  NotificationTargetProvider,
  useNotificationTargetContext,
} from '../NotificationTargetContext';
import { ThreadProvider } from '../../Threads/ThreadContext';

describe('NotificationTargetProvider', () => {
  it('keeps the enclosing panel when given none', () => {
    const { result } = renderHook(() => useNotificationTargetContext(), {
      wrapper: ({ children }: PropsWithChildren) => (
        <NotificationTargetProvider panel='channel-list'>
          <NotificationTargetProvider>{children}</NotificationTargetProvider>
        </NotificationTargetProvider>
      ),
    });

    expect(result.current).toBe('channel-list');
  });

  it('names no panel when given none outside another provider', () => {
    const { result } = renderHook(() => useNotificationTargetContext(), {
      wrapper: ({ children }: PropsWithChildren) => (
        <NotificationTargetProvider>{children}</NotificationTargetProvider>
      ),
    });

    expect(result.current).toBeUndefined();
  });
});

describe('ThreadProvider', () => {
  it('keeps the enclosing panel without a thread', () => {
    const { result } = renderHook(() => useNotificationTargetContext(), {
      wrapper: ({ children }: PropsWithChildren) => (
        <NotificationTargetProvider panel='channel'>
          <ThreadProvider thread={undefined}>{children}</ThreadProvider>
        </NotificationTargetProvider>
      ),
    });

    expect(result.current).toBe('channel');
  });
});
