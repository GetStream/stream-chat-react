/// <reference types="node" />
import path from 'node:path';
import React from 'react';
import { act, render } from '@testing-library/react';
import { fromPartial } from '@total-typescript/shoehorn';
import { compile } from 'sass';
import type { Channel, StreamChat } from 'stream-chat';

import { Message } from '../Message';
import type { MessageProps } from '../types';
import { Chat } from '../../Chat';
import { Channel as ChannelComponent } from '../../Channel';
import type { GroupStyle } from '../../MessageList/utils';
import {
  generateMember,
  generateMessage,
  generateUser,
  initClientWithChannels,
} from '../../../mock-builders';

const css = compile(path.resolve(__dirname, '../styling/index.scss')).css;

const ownUser = generateUser({ id: 'own-user' });
const otherUser = generateUser({ id: 'other-user' });

const displayOf = (container: HTMLElement, selector: string) => {
  const element = container.querySelector(selector);
  return element && getComputedStyle(element).display;
};

describe('played mark on grouped messages', () => {
  let channel: Channel;
  let client: StreamChat;
  let style: HTMLStyleElement;

  beforeAll(() => {
    style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  });

  afterAll(() => style.remove());

  beforeEach(async () => {
    ({
      channels: [channel],
      client,
    } = await initClientWithChannels({
      channelsData: [
        {
          channel: { config: { mark_types: ['played'] } },
          members: [ownUser, otherUser].map((user) => generateMember({ user })),
        },
      ],
      customUser: ownUser,
    }));
  });

  const renderGroupedMessage = async (groupStyle: GroupStyle, playedCount: number) => {
    const message = generateMessage({
      mark_groups: playedCount ? { played: { count: playedCount, latest_by: [] } } : {},
      user: ownUser,
    });
    let container!: HTMLElement;
    await act(() => {
      ({ container } = render(
        <Chat client={client}>
          <ChannelComponent channel={channel}>
            <ul>
              <li className={`str-chat__li str-chat__li--${groupStyle}`}>
                <Message
                  {...fromPartial<MessageProps>({ groupStyles: [groupStyle], message })}
                />
              </li>
            </ul>
          </ChannelComponent>
        </Chat>,
      ));
    });
    return container;
  };

  it.each([['top'], ['middle']] as const)(
    'shows only the mark, without its separator, on a played %s group message',
    async (groupStyle) => {
      const container = await renderGroupedMessage(groupStyle, 1);

      expect(displayOf(container, '.str-chat__message-metadata')).toBe('flex');
      expect(displayOf(container, '.str-chat__message-mark')).toBe('flex');
      expect(displayOf(container, '.str-chat__message-mark__separator')).toBe('none');
      expect(displayOf(container, '.str-chat__message-status')).toBe('none');
      expect(displayOf(container, '.str-chat__message-metadata__timestamp')).toBe('none');
    },
  );

  it.each([['top'], ['middle']] as const)(
    'hides the metadata of an unplayed %s group message',
    async (groupStyle) => {
      const container = await renderGroupedMessage(groupStyle, 0);

      expect(container.querySelector('.str-chat__message-mark')).not.toBeInTheDocument();
      expect(displayOf(container, '.str-chat__message-metadata')).toBe('none');
    },
  );

  it.each([['top'], ['middle']] as const)(
    'keeps the status and the time of an unplayed %s group message whose metadata an app shows again',
    async (groupStyle) => {
      const appOverride = document.createElement('style');
      appOverride.textContent = `.str-chat .str-chat__li--${groupStyle} .str-chat__message .str-chat__message-metadata { display: flex; }`;
      document.head.appendChild(appOverride);

      const container = await renderGroupedMessage(groupStyle, 0);

      expect(displayOf(container, '.str-chat__message-metadata')).toBe('flex');
      expect(displayOf(container, '.str-chat__message-status')).not.toBe('none');
      expect(displayOf(container, '.str-chat__message-metadata__timestamp')).not.toBe(
        'none',
      );
      appOverride.remove();
    },
  );

  it.each([['bottom'], ['single']] as const)(
    'shows the mark, its separator, the status and the time on a played %s group message',
    async (groupStyle) => {
      const container = await renderGroupedMessage(groupStyle, 1);

      expect(displayOf(container, '.str-chat__message-metadata')).toBe('flex');
      expect(displayOf(container, '.str-chat__message-mark')).toBe('flex');
      expect(displayOf(container, '.str-chat__message-mark__separator')).not.toBe('none');
      expect(displayOf(container, '.str-chat__message-status')).not.toBe('none');
      expect(displayOf(container, '.str-chat__message-metadata__timestamp')).not.toBe(
        'none',
      );
    },
  );
});
