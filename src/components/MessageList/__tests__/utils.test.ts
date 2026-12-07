import { fromPartial } from '@total-typescript/shoehorn';
import type { LocalMessage } from 'stream-chat';

import {
  generateFileAttachment,
  generateMessage,
  generateUser,
} from '../../../mock-builders';

import {
  getGroupStyles,
  getLastReceived,
  getMessageGroupStyles,
  getNewMessageNotificationLabel,
  insertIntro,
  isDateSeparatorMessage,
  makeDateMessageId,
  processMessages,
} from '../utils';
import type { ProcessMessagesParams } from '../utils';
import { CUSTOM_MESSAGE_TYPE } from '../../../constants/messageTypes';
import { asTimestampNS, convertTimestampToDate, msToNs } from 'stream-chat';
import { convertDateToTimestamp } from '../../../mock-builders';
import { mockT } from '../../../mock-builders/translator';

const mockedNanoId = 'V1StGXR8_Z5jdHi6B-myT';
vi.mock('nanoid', () => ({
  nanoid: vi.fn(() => mockedNanoId),
}));

const myUserId = 'myUserId';
const otherUserId = 'otherUserId';
const withDateSeparatorParams = { withDateSeparator: true };

const msgCreationDatesSameDay = [
  {
    created_at: convertDateToTimestamp(new Date('1970-01-01')),
    updated_at: convertDateToTimestamp(new Date('1970-01-01')),
  },
  {
    created_at: convertDateToTimestamp(new Date('1970-01-01')),
    updated_at: convertDateToTimestamp(new Date('1970-01-01')),
  },
];
const msgCreationDatesDifferentDay = [
  {
    created_at: convertDateToTimestamp(new Date('1970-01-01')),
    updated_at: convertDateToTimestamp(new Date('1970-01-01')),
  },
  {
    created_at: convertDateToTimestamp(new Date('1970-01-02')),
    updated_at: convertDateToTimestamp(new Date('1970-01-02')),
  },
];
const msgCreationDatesFirstInvalid = [
  {
    created_at: convertDateToTimestamp(new Date('1970-01-00')),
    updated_at: convertDateToTimestamp(new Date('1970-01-00')),
  },
  {
    created_at: convertDateToTimestamp(new Date('1970-01-01')),
    updated_at: convertDateToTimestamp(new Date('1970-01-01')),
  },
];
const msgCreationDatesSecondInvalid = [
  {
    created_at: convertDateToTimestamp(new Date('1970-01-31')),
    updated_at: convertDateToTimestamp(new Date('1970-01-31')),
  },
  {
    created_at: convertDateToTimestamp(new Date('1970-02-00')),
    updated_at: convertDateToTimestamp(new Date('1970-02-00')),
  },
];

const runMessageProcessing = (
  msgData: Parameters<typeof generateMessage>[0][],
  processMsgParams: Partial<ProcessMessagesParams> = {},
) => {
  const messages = msgData.map((msg) => generateMessage(msg));
  return {
    messages,
    newMessageList: processMessages({ messages, userId: myUserId, ...processMsgParams }),
  };
};

// The separator is a view-model carrying a `Date`, built from the message's wire timestamp, so the
// expectation has to go through the same conversion the list does.
const makeDateSeparator = (message) => ({
  customType: 'message.date',
  date: convertTimestampToDate(message.created_at),
  id: makeDateMessageId(convertTimestampToDate(message.created_at)),
});

const dateSeparatorInsertedAt = (
  expectedWhere: any,
  messages: any,
  newMessageList: any,
) => {
  if (!expectedWhere) {
    throw new Error('Missing "where"');
  }

  expect(newMessageList).toHaveLength(expectedWhere.length + messages.length);

  const startDateMsg = makeDateSeparator(messages[0]);
  const midDateMsg = makeDateSeparator(messages[1]);

  if (expectedWhere[0] === 'start' && expectedWhere[1] === 'mid') {
    expect(newMessageList[0]).toMatchObject(startDateMsg);
    expect(newMessageList[1]).toMatchObject(messages[0]);
    expect(newMessageList[2]).toMatchObject(midDateMsg);
    expect(newMessageList[3]).toMatchObject(messages[1]);
  } else if (expectedWhere[0] === 'start') {
    expect(newMessageList[0]).toMatchObject(startDateMsg);
    expect(newMessageList[1]).toMatchObject(messages[0]);
    expect(newMessageList[2]).toMatchObject(messages[1]);
  } else if (expectedWhere[0] === 'mid') {
    expect(newMessageList[0]).toMatchObject(messages[0]);
    expect(newMessageList[1]).toMatchObject(midDateMsg);
    expect(newMessageList[2]).toMatchObject(messages[1]);
  }
};

describe('makeDateMessageId', () => {
  it('takes a date string and generates string in format "message.date-<message.created_at>"', () => {
    expect(makeDateMessageId('1970-01-01')).toBe('message.date-1970-01-01');
  });
  it('takes a Date object and generates string in format "message.date-<message.created_at-ISOstring>"', () => {
    expect(makeDateMessageId(new Date('1970-01-01').toISOString())).toBe(
      'message.date-1970-01-01T00:00:00.000Z',
    );
  });
  it('generates string in format "message.date-<nanoid>" if no date provided', () => {
    expect(makeDateMessageId()).toBe(`message.date-${mockedNanoId}`);
  });
});

describe('processMessages', () => {
  it('returns empty list of messages', () => {
    expect(processMessages({ messages: [], userId: myUserId })).toHaveLength(0);
  });

  describe('hiding deleted messages', () => {
    const messagesData = [{}, { type: 'deleted' }, {}];

    it('is disabled by default', () => {
      const { messages, newMessageList } = runMessageProcessing(messagesData);
      expect(newMessageList).toHaveLength(3);
      newMessageList.forEach((newMsg, i) => {
        expect(newMsg).toMatchObject(messages[i]);
      });
    });

    it('can be enabled', () => {
      const { messages, newMessageList } = runMessageProcessing(messagesData, {
        hideDeletedMessages: true,
      });
      expect(newMessageList).toHaveLength(2);
      expect(newMessageList[0]).toMatchObject(messages[0]);
      expect(newMessageList[1]).toMatchObject(messages[2]);
    });
  });

  describe('date separator', () => {
    it('is disabled by default', () => {
      const { messages, newMessageList } = runMessageProcessing(msgCreationDatesSameDay);
      dateSeparatorInsertedAt([], messages, newMessageList);
    });

    describe('inserted at the beginning only', () => {
      it('all messages were created on the same day', () => {
        const { messages, newMessageList } = runMessageProcessing(
          msgCreationDatesSameDay,
          withDateSeparatorParams,
        );
        dateSeparatorInsertedAt(['start'], messages, newMessageList);
      });
    });

    describe('inserted at the beginning & between the messages', () => {
      const expectedWhere = ['start', 'mid'];
      it('messages were created on a different day', () => {
        const { messages, newMessageList } = runMessageProcessing(
          msgCreationDatesDifferentDay,
          withDateSeparatorParams,
        );
        dateSeparatorInsertedAt(expectedWhere, messages, newMessageList);
      });
    });

    // These fixtures hold an `Invalid Date`, which the wire normalizer turns into `NaN`. No
    // separator can be built for such a message; the valid sibling still gets one.
    describe('skipped for a message whose timestamp is unusable', () => {
      it('omits the separator for an invalid first message, keeping the second', () => {
        const { messages, newMessageList } = runMessageProcessing(
          msgCreationDatesFirstInvalid,
          withDateSeparatorParams,
        );

        expect(newMessageList).toHaveLength(messages.length + 1);
        expect(isDateSeparatorMessage(newMessageList[0])).toBe(false);
        expect(newMessageList[0]).toMatchObject(messages[0]);
        expect(isDateSeparatorMessage(newMessageList[1])).toBe(true);
        expect(newMessageList[1]).toMatchObject(makeDateSeparator(messages[1]));
        expect(newMessageList[2]).toMatchObject(messages[1]);
      });

      it('omits the separator for an invalid second message, keeping the first', () => {
        const { messages, newMessageList } = runMessageProcessing(
          msgCreationDatesSecondInvalid,
          withDateSeparatorParams,
        );

        expect(newMessageList).toHaveLength(messages.length + 1);
        expect(isDateSeparatorMessage(newMessageList[0])).toBe(true);
        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(isDateSeparatorMessage(newMessageList[2])).toBe(false);
        expect(newMessageList[2]).toMatchObject(messages[1]);
      });

      it('never emits a separator object that is not a valid separator', () => {
        for (const fixture of [
          msgCreationDatesFirstInvalid,
          msgCreationDatesSecondInvalid,
        ]) {
          const { newMessageList } = runMessageProcessing(
            fixture,
            withDateSeparatorParams,
          );
          for (const entry of newMessageList) {
            if ((entry as { customType?: string }).customType === 'message.date') {
              expect(isDateSeparatorMessage(entry)).toBe(true);
            }
          }
        }
      });
    });

    describe('replaces deleted messages', () => {
      const date1 = convertDateToTimestamp('1970-01-01');
      const date2 = convertDateToTimestamp('1970-01-02');
      const date3 = convertDateToTimestamp('1970-01-03');

      const deletedMessagesReplacedCorrectly = (messages, newMessageList) => {
        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(newMessageList[2]).toMatchObject(makeDateSeparator(messages[3]));
        expect(newMessageList[3]).toMatchObject(messages[3]);
      };
      it('if deleted messages hidden are created on later date than the preceding messages', () => {
        const messagesData = [
          { created_at: date1, updated_at: date1 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date3, type: 'deleted', updated_at: date3 },
          { created_at: date3, updated_at: date3 },
        ];
        const { messages, newMessageList } = runMessageProcessing(messagesData, {
          hideDeletedMessages: true,
          ...withDateSeparatorParams,
        });
        deletedMessagesReplacedCorrectly(messages, newMessageList);
      });
      it('if deleted messages hidden are created on later date than the following messages', () => {
        const messagesData = [
          { created_at: date3, updated_at: date3 },
          { created_at: date3, type: 'deleted', updated_at: date3 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date1, updated_at: date1 },
        ];
        const { messages, newMessageList } = runMessageProcessing(messagesData, {
          hideDeletedMessages: true,
          ...withDateSeparatorParams,
        });
        deletedMessagesReplacedCorrectly(messages, newMessageList);
      });
      it('if deleted messages hidden are created on earlier date than the following messages', () => {
        const messagesData = [
          { created_at: date1, updated_at: date1 },
          { created_at: date1, type: 'deleted', updated_at: date1 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date3, updated_at: date3 },
        ];
        const { messages, newMessageList } = runMessageProcessing(messagesData, {
          hideDeletedMessages: true,
          ...withDateSeparatorParams,
        });
        deletedMessagesReplacedCorrectly(messages, newMessageList);
      });
      it('if deleted messages hidden are created on earlier date than the preceding messages', () => {
        const messagesData = [
          { created_at: date3, updated_at: date3 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date1, type: 'deleted', updated_at: date1 },
          { created_at: date1, updated_at: date1 },
        ];
        const { messages, newMessageList } = runMessageProcessing(messagesData, {
          hideDeletedMessages: true,
          ...withDateSeparatorParams,
        });
        deletedMessagesReplacedCorrectly(messages, newMessageList);
      });

      it('not if deleted messages are not hidden and are created on later date than the preceding messages', () => {
        const messagesData = [
          { created_at: date1, updated_at: date1 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date3, type: 'deleted', updated_at: date3 },
          { created_at: date3, updated_at: date3 },
        ];
        const { messages, newMessageList } = runMessageProcessing(
          messagesData,
          withDateSeparatorParams,
        );

        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(newMessageList[2]).toMatchObject(makeDateSeparator(messages[1]));
        expect(newMessageList[3]).toMatchObject(messages[1]);
        expect(newMessageList[4]).toMatchObject(makeDateSeparator(messages[2]));
        expect(newMessageList[5]).toMatchObject(messages[2]);
        expect(newMessageList[6]).toMatchObject(messages[3]);
      });
      it('not if deleted messages are not hidden and are created on later date than the following messages', () => {
        const messagesData = [
          { created_at: date3, updated_at: date3 },
          { created_at: date3, type: 'deleted', updated_at: date3 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date1, updated_at: date1 },
        ];
        const { messages, newMessageList } = runMessageProcessing(
          messagesData,
          withDateSeparatorParams,
        );

        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(newMessageList[2]).toMatchObject(messages[1]);
        expect(newMessageList[3]).toMatchObject(makeDateSeparator(messages[2]));
        expect(newMessageList[4]).toMatchObject(messages[2]);
        expect(newMessageList[5]).toMatchObject(makeDateSeparator(messages[3]));
        expect(newMessageList[6]).toMatchObject(messages[3]);
      });
      it('not if deleted messages are not hidden and are created on earlier date than the following messages', () => {
        const messagesData = [
          { created_at: date1, updated_at: date1 },
          { created_at: date1, type: 'deleted', updated_at: date1 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date3, updated_at: date3 },
        ];
        const { messages, newMessageList } = runMessageProcessing(
          messagesData,
          withDateSeparatorParams,
        );

        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(newMessageList[2]).toMatchObject(messages[1]);
        expect(newMessageList[3]).toMatchObject(makeDateSeparator(messages[2]));
        expect(newMessageList[4]).toMatchObject(messages[2]);
        expect(newMessageList[5]).toMatchObject(makeDateSeparator(messages[3]));
        expect(newMessageList[6]).toMatchObject(messages[3]);
      });
      it('not if deleted messages are not hidden and are created on earlier date than the preceding messages', () => {
        const messagesData = [
          { created_at: date3, updated_at: date3 },
          { created_at: date2, type: 'deleted', updated_at: date2 },
          { created_at: date1, type: 'deleted', updated_at: date1 },
          { created_at: date1, updated_at: date1 },
        ];
        const { messages, newMessageList } = runMessageProcessing(
          messagesData,
          withDateSeparatorParams,
        );

        expect(newMessageList[0]).toMatchObject(makeDateSeparator(messages[0]));
        expect(newMessageList[1]).toMatchObject(messages[0]);
        expect(newMessageList[2]).toMatchObject(makeDateSeparator(messages[1]));
        expect(newMessageList[3]).toMatchObject(messages[1]);
        expect(newMessageList[4]).toMatchObject(makeDateSeparator(messages[2]));
        expect(newMessageList[5]).toMatchObject(messages[2]);
        expect(newMessageList[6]).toMatchObject(messages[3]);
      });
    });
    describe('for unread messages', () => {
      const readAt = new Date('2026-03-10T10:00:00.000Z');
      const lastRead = msToNs(readAt.getTime());
      const at = (iso: string) => ({
        created_at: convertDateToTimestamp(new Date(iso)),
        updated_at: convertDateToTimestamp(new Date(iso)),
      });
      const fromOtherUser = { user: { id: otherUserId } };
      const separatorsIn = (list: ReturnType<typeof processMessages>) =>
        list.filter(isDateSeparatorMessage);

      it('inserts one separator per day when the unread messages start mid-day', () => {
        const { messages, newMessageList } = runMessageProcessing(
          [
            { ...fromOtherUser, ...at('2026-03-10T08:00:00.000Z') },
            { ...fromOtherUser, ...at('2026-03-10T09:00:00.000Z') },
            { ...fromOtherUser, ...at('2026-03-10T11:00:00.000Z') },
            { ...fromOtherUser, ...at('2026-03-10T12:00:00.000Z') },
          ],
          { lastRead, ...withDateSeparatorParams },
        );

        expect(newMessageList).toStrictEqual([
          makeDateSeparator(messages[0]),
          ...messages,
        ]);
      });

      it('inserts a separator at the first unread message only where the day changes', () => {
        const { messages, newMessageList } = runMessageProcessing(
          [
            { ...fromOtherUser, ...at('2026-03-10T08:00:00.000Z') },
            { ...fromOtherUser, ...at('2026-03-11T08:00:00.000Z') },
            { ...fromOtherUser, ...at('2026-03-11T09:00:00.000Z') },
          ],
          { lastRead, ...withDateSeparatorParams },
        );

        expect(newMessageList).toStrictEqual([
          makeDateSeparator(messages[0]),
          messages[0],
          makeDateSeparator(messages[1]),
          messages[1],
          messages[2],
        ]);
      });

      it('returns the same list whether or not hideNewMessageSeparator is set', () => {
        const messageData = [
          { ...fromOtherUser, ...at('2026-03-10T08:00:00.000Z') },
          { ...fromOtherUser, ...at('2026-03-10T11:00:00.000Z') },
        ];
        const messages = messageData.map((message) => generateMessage(message));
        const params = {
          lastRead,
          messages,
          userId: myUserId,
          ...withDateSeparatorParams,
        };

        expect(
          processMessages({ ...params, hideNewMessageSeparator: true }),
        ).toStrictEqual(processMessages({ ...params, hideNewMessageSeparator: false }));
        expect(separatorsIn(processMessages(params))).toHaveLength(1);
      });

      it('forwards lastRead and hideNewMessageSeparator to reviewProcessedMessage', () => {
        const reviewProcessedMessage = vi.fn(({ changes }) => changes);
        runMessageProcessing([{ ...fromOtherUser, ...at('2026-03-10T11:00:00.000Z') }], {
          hideNewMessageSeparator: true,
          lastRead,
          reviewProcessedMessage,
          ...withDateSeparatorParams,
        });

        expect(reviewProcessedMessage).toHaveBeenCalledWith(
          expect.objectContaining({
            context: expect.objectContaining({ hideNewMessageSeparator: true, lastRead }),
          }),
        );
      });
    });
  });

  describe('giphy preview message', () => {
    const setGiphyPreviewMessageMock = vi.fn();

    beforeEach(() => {
      vi.clearAllMocks();
    });

    it('is set if provided with preview message setter and messages contain ephemeral giphy message', () => {
      const messagesData = [{}, { command: 'giphy', type: 'ephemeral' }, {}];
      runMessageProcessing(messagesData, {
        setGiphyPreviewMessage: setGiphyPreviewMessageMock,
      });
      expect(setGiphyPreviewMessageMock).toHaveBeenLastCalledWith(
        expect.objectContaining(messagesData[1]),
      );
    });
    it('is no set if not provided with preview message setter', () => {
      const messagesData = [{}, { command: 'giphy', type: 'ephemeral' }, {}];
      runMessageProcessing(messagesData);
      expect(setGiphyPreviewMessageMock).not.toHaveBeenCalled();
    });
    it('is set to undefined if messages do not contain ephemeral message', () => {
      const messagesData = [{}, { command: 'giphy' }, {}];
      runMessageProcessing(messagesData, {
        setGiphyPreviewMessage: setGiphyPreviewMessageMock,
      });
      expect(setGiphyPreviewMessageMock).toHaveBeenLastCalledWith(undefined);
    });
    it('is no set to undefined if messages do not contain message of command giphy', () => {
      const messagesData = [{}, { type: 'ephemeral' }, {}];
      runMessageProcessing(messagesData, {
        setGiphyPreviewMessage: setGiphyPreviewMessageMock,
      });
      expect(setGiphyPreviewMessageMock).toHaveBeenLastCalledWith(undefined);
    });
  });

  it('generates custom messages with unique id', () => {
    const { newMessageList } = runMessageProcessing(
      msgCreationDatesDifferentDay,
      withDateSeparatorParams,
    );
    const customMessages = newMessageList.filter((m: any) =>
      Object.values(CUSTOM_MESSAGE_TYPE).includes(m.customType),
    );
    const customMsgIDs = customMessages.map((m) => m.id);
    expect(customMessages).toHaveLength(new Set(customMsgIDs).size);
  });

  it('executes reviewProcessedMessage function for each message', () => {
    const msgCount = 5;
    const messages: LocalMessage[] = Array.from({ length: msgCount }, generateMessage);
    const reviewProcessedMessage = vi.fn();
    processMessages({
      messages,
      reviewProcessedMessage,
      userId: myUserId,
    });

    expect(reviewProcessedMessage).toHaveBeenCalledTimes(msgCount);
    messages.forEach((msg, i) => {
      expect(reviewProcessedMessage.mock.calls[i][0].changes[0].id).toBe(msg.id);
    });
  });

  // The other separator assertions in this file use `toMatchObject`, a subset match that pins
  // nothing about the shape. These two pin it because the shape is public: `customMessageRenderer`
  // receives the enriched list and integrators discriminate it on `customType`. There is no `type`
  // field: a separator is a view-model, not a message.
  describe('the date separator shape', () => {
    const expectedSeparator = (message: LocalMessage) => ({
      customType: CUSTOM_MESSAGE_TYPE.date,
      date: convertTimestampToDate(message.created_at),
      id: makeDateMessageId(convertTimestampToDate(message.created_at)),
    });

    it('carries only customType, date and id for a plain day divider', () => {
      const message = generateMessage({
        created_at: convertDateToTimestamp('2026-01-01'),
        user: { id: myUserId },
      });

      const [separator] = processMessages({
        ...withDateSeparatorParams,
        messages: [message],
        userId: myUserId,
      });

      expect(separator).toStrictEqual(expectedSeparator(message));
    });

    it('never marks a separator as unread, even before an unread message', () => {
      const message = generateMessage({
        created_at: convertDateToTimestamp('2026-01-01'),
        user: { id: otherUserId },
      });

      const processed = processMessages({
        ...withDateSeparatorParams,
        // The epoch as "nothing read yet", so the message counts as unread.
        lastRead: asTimestampNS(0),
        messages: [message],
        userId: myUserId,
      });

      expect(processed).toStrictEqual([expectedSeparator(message), message]);
    });
  });
});

describe('getGroupStyles', () => {
  const user = generateUser();
  let message: LocalMessage;
  let previousMessage: LocalMessage;
  let nextMessage: LocalMessage;
  let groupByUser: boolean;
  beforeEach(() => {
    message = generateMessage({ created_at: convertDateToTimestamp(new Date(2)), user });
    previousMessage = generateMessage({
      created_at: convertDateToTimestamp(new Date(1)),
      user,
    });
    nextMessage = generateMessage({
      created_at: convertDateToTimestamp(new Date(100)),
      user,
    });
    groupByUser = true;
  });

  describe.each([
    ['bottom', 'next'],
    ['top', 'previous'],
  ])('marks a message as %s when %s message', (position) => {
    it('does not exist', () => {
      if (position === 'bottom') {
        nextMessage = undefined;
      }
      if (position === 'top') {
        previousMessage = undefined;
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('is intro message', () => {
      if (position === 'bottom') {
        nextMessage = {
          ...nextMessage,
          customType: CUSTOM_MESSAGE_TYPE.intro,
        } as LocalMessage;
      }
      if (position === 'top') {
        previousMessage = {
          ...previousMessage,
          customType: CUSTOM_MESSAGE_TYPE.intro,
        } as LocalMessage;
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('is date message', () => {
      if (position === 'bottom') {
        nextMessage = {
          ...nextMessage,
          customType: CUSTOM_MESSAGE_TYPE.date,
          date: new Date(),
        } as LocalMessage;
      }
      if (position === 'top') {
        previousMessage = {
          ...previousMessage,
          customType: CUSTOM_MESSAGE_TYPE.date,
          date: new Date(),
        } as LocalMessage;
      }

      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('is a system message', () => {
      if (position === 'bottom') {
        nextMessage = { ...nextMessage, type: 'system' };
      }
      if (position === 'top') {
        previousMessage = { ...previousMessage, type: 'system' };
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('is an error message', () => {
      if (position === 'bottom') {
        nextMessage = { ...nextMessage, type: 'error' };
      }
      if (position === 'top') {
        previousMessage = { ...previousMessage, type: 'error' };
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('has attachments', () => {
      if (position === 'bottom') {
        nextMessage = { ...nextMessage, attachments: [generateFileAttachment()] };
      }
      if (position === 'top') {
        previousMessage = { ...previousMessage, attachments: [generateFileAttachment()] };
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    it('is posted by another user', () => {
      const user = generateUser({ id: 'XX' });
      if (position === 'bottom') {
        nextMessage = { ...nextMessage, user };
      }
      if (position === 'top') {
        previousMessage = { ...previousMessage, user };
      }
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        position,
      );
    });

    // deleted_at does not affect grouping.
    it('is deleted', () => {
      if (position === 'bottom') {
        nextMessage = { ...nextMessage, deleted_at: convertDateToTimestamp(new Date()) };
      }
      if (position === 'top') {
        previousMessage = {
          ...previousMessage,
          deleted_at: convertDateToTimestamp(new Date()),
        };
      }
      // deleted_at on adjacent messages does not break groups.
      expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
        'middle',
      );
    });
  });

  it('marks a message as bottom when the message is edited', () => {
    message = {
      ...message,
      message_text_updated_at: convertDateToTimestamp(new Date().toISOString()),
    };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'bottom',
    );
  });

  it('marks a message as top when the previous message is edited', () => {
    previousMessage = {
      ...previousMessage,
      message_text_updated_at: convertDateToTimestamp(new Date().toISOString()),
    };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'top',
    );
  });

  it('marks a message a top if it has reactions', () => {
    message = {
      ...message,
      reaction_groups: fromPartial<LocalMessage['reaction_groups']>({ X: 'Y' }),
    };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'top',
    );
  });

  it('marks a message a bottom if next message has reactions', () => {
    nextMessage = {
      ...nextMessage,
      reaction_groups: fromPartial<LocalMessage['reaction_groups']>({ X: 'Y' }),
    };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'bottom',
    );
  });

  it('marks a message as top when next message is created later than maxTimeBetweenGroupedMessages milliseconds', () => {
    const maxTimeBetweenGroupedMessages = 10;
    expect(
      getGroupStyles({
        groupByUser,
        maxTimeBetweenGroupedMessages,
        message,
        nextMessage,
        previousMessage,
      }),
    ).toBe('bottom');
  });

  it('marks a message as bottom when next message is created later than maxTimeBetweenGroupedMessages milliseconds', () => {
    const maxTimeBetweenGroupedMessages = 10;
    message = { ...message, created_at: msToNs(12) };
    nextMessage = { ...nextMessage, created_at: msToNs(14) };
    expect(
      getGroupStyles({
        groupByUser,
        maxTimeBetweenGroupedMessages,
        message,
        nextMessage,
        previousMessage,
      }),
    ).toBe('top');
  });

  it('marks a message as single when next and previous message is created later than maxTimeBetweenGroupedMessages milliseconds', () => {
    const maxTimeBetweenGroupedMessages = 10;
    message = { ...message, created_at: msToNs(12) };
    expect(
      getGroupStyles({
        groupByUser,
        maxTimeBetweenGroupedMessages,
        message,
        nextMessage,
        previousMessage,
      }),
    ).toBe('single');
  });

  it('marks a message as middle when next message is created earlier than maxTimeBetweenGroupedMessages milliseconds', () => {
    const maxTimeBetweenGroupedMessages = 1000;
    expect(
      getGroupStyles({
        groupByUser,
        maxTimeBetweenGroupedMessages,
        message,
        nextMessage,
        previousMessage,
      }),
    ).toBe('middle');
  });

  it('marks every message as single when grouping by user is off', () => {
    groupByUser = false;
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'single',
    );
  });

  it('marks message as middle if not being top, neither bottom message', () => {
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'middle',
    );
  });

  // deleted_at on the message itself does not force 'single'.
  it('marks message as middle even when deleted (deleted_at does not affect grouping)', () => {
    message = { ...message, deleted_at: convertDateToTimestamp(new Date()) };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'middle',
    );
  });

  it('marks message as single if not being top, neither bottom message being error message', () => {
    message = { ...message, type: 'error' };
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'single',
    );
  });

  // deleted_at does not force 'single'; at the bottom position it is just 'bottom'.
  it('marks message at the bottom as bottom even when deleted', () => {
    message = { ...message, deleted_at: convertDateToTimestamp(new Date()) };
    nextMessage = undefined;
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'bottom',
    );
  });

  it('marks message at the bottom as single being error message', () => {
    message = { ...message, type: 'error' };
    nextMessage = undefined;
    expect(getGroupStyles({ groupByUser, message, nextMessage, previousMessage })).toBe(
      'single',
    );
  });

  // `created_at` is unix nanoseconds, so the epoch is `0`, a legitimate wire value that is falsy. A
  // truthiness guard in front of the time-gap calculation skips the cutoff entirely, leaving
  // messages grouped however far apart they are.
  describe('with a message created at the epoch', () => {
    it('applies the cutoff when the previous message is at the epoch', () => {
      const maxTimeBetweenGroupedMessages = 10;
      previousMessage = { ...previousMessage, created_at: asTimestampNS(0) };
      message = { ...message, created_at: msToNs(12) };

      // 12ms apart, so the previous message must not be grouped with this one. A truthiness guard
      // skips the comparison and reports 'bottom' instead.
      expect(
        getGroupStyles({
          groupByUser,
          maxTimeBetweenGroupedMessages,
          message,
          nextMessage,
          previousMessage,
        }),
      ).toBe('single');
    });

    it('applies the cutoff when the message itself is at the epoch', () => {
      const maxTimeBetweenGroupedMessages = 10;
      message = { ...message, created_at: asTimestampNS(0) };
      nextMessage = { ...nextMessage, created_at: msToNs(12) };

      // The symmetric branch: a truthiness guard reports 'middle' and glues the next message on.
      expect(
        getGroupStyles({
          groupByUser,
          maxTimeBetweenGroupedMessages,
          message,
          nextMessage,
          previousMessage,
        }),
      ).toBe('bottom');
    });
  });
});

describe('getMessageGroupStyles', () => {
  const user = generateUser();
  const dateSeparator = fromPartial<LocalMessage>({
    customType: CUSTOM_MESSAGE_TYPE.date,
    date: new Date(),
    id: 'date-separator',
  });
  const [first, second] = [1, 2].map((ms) =>
    generateMessage({
      created_at: convertDateToTimestamp(new Date(ms)),
      id: `message-${ms}`,
      user,
    }),
  );

  it('maps each message ID to its group style and leaves out items without one', () => {
    expect(
      getMessageGroupStyles({
        groupByUser: true,
        messages: [dateSeparator, first, second],
      }),
    ).toEqual({ [first.id]: 'top', [second.id]: 'bottom' });
  });

  it('calls a custom function with each message and its neighbors', () => {
    const getStyle = vi.fn(() => 'single' as const);

    getMessageGroupStyles({
      getGroupStyles: getStyle,
      groupByUser: false,
      maxTimeBetweenGroupedMessages: 10,
      messages: [first, second],
    });

    expect(getStyle).toHaveBeenNthCalledWith(1, {
      groupByUser: false,
      maxTimeBetweenGroupedMessages: 10,
      message: first,
      nextMessage: second,
      previousMessage: undefined,
    });
    expect(getStyle).toHaveBeenNthCalledWith(2, {
      groupByUser: false,
      maxTimeBetweenGroupedMessages: 10,
      message: second,
      nextMessage: undefined,
      previousMessage: first,
    });
  });
});

describe('insertIntro', () => {
  // `headerPosition` is a public prop compared against `message.created_at`, so unix nanoseconds.
  const NS_PER_MS = 1e6;
  const at = (iso: string) => asTimestampNS(Date.parse(iso) * NS_PER_MS);
  const msg = (iso: string, id: string) =>
    fromPartial<LocalMessage>({ created_at: at(iso), id, status: 'received' });
  const isIntro = (entry: unknown) =>
    (entry as { customType?: string })?.customType === CUSTOM_MESSAGE_TYPE.intro;

  it('puts the intro at the top when no position is given', () => {
    const result = insertIntro([msg('2026-01-02T00:00:00Z', 'a')]);

    expect(isIntro(result[0])).toBe(true);
  });

  it('puts the intro at the top for an empty list', () => {
    expect(isIntro(insertIntro([])[0])).toBe(true);
  });

  it('puts the intro at the top when the position precedes every message', () => {
    // Asserts the whole list, not just `[0]`: a dropped intro and a moved one both satisfy
    // `isIntro(result[0]) === false`.
    const result = insertIntro([msg('2026-01-02T00:00:00Z', 'a')], asTimestampNS(0));

    expect(result.map((m) => (isIntro(m) ? 'intro' : m.id))).toEqual(['intro', 'a']);
  });

  it('places the intro after messages older than the position, in nanoseconds', () => {
    const messages = [
      msg('2026-01-01T00:00:00Z', 'older'),
      msg('2026-01-03T00:00:00Z', 'newer'),
    ];

    const result = insertIntro(messages, at('2026-01-02T00:00:00Z'));

    expect(result.map((m) => (isIntro(m) ? 'intro' : m.id))).toEqual([
      'older',
      'intro',
      'newer',
    ]);
  });

  it('takes the header position in nanoseconds, not milliseconds', () => {
    const messages = [
      msg('2026-01-01T00:00:00Z', 'older'),
      msg('2026-01-03T00:00:00Z', 'newer'),
    ];
    // Epoch milliseconds, as a caller using the wrong unit would pass. The prop is typed
    // `TimestampNS`, so this only compiles when mislabelled on purpose.
    const asMilliseconds = Date.parse('2026-01-02T00:00:00Z');

    // A millisecond value precedes every message, so the intro lands at the top: wrong placement,
    // but visible rather than dropped. Nanoseconds split the list where they should.
    expect(
      insertIntro([...messages], asTimestampNS(asMilliseconds)).map((m) =>
        isIntro(m) ? 'intro' : m.id,
      ),
    ).toEqual(['intro', 'older', 'newer']);
    expect(
      insertIntro([...messages], asTimestampNS(asMilliseconds * NS_PER_MS)).map((m) =>
        isIntro(m) ? 'intro' : m.id,
      ),
    ).toEqual(['older', 'intro', 'newer']);
  });
});

describe('getLastReceived', () => {
  const received = (id: string) =>
    fromPartial<LocalMessage>({ ...generateMessage({ id }), status: 'received' });
  const sending = (id: string) =>
    fromPartial<LocalMessage>({ ...generateMessage({ id }), status: 'sending' });

  it('returns the ID of the last received message', () => {
    expect(getLastReceived([received('a'), received('b'), sending('c')])).toBe('b');
  });

  it('checks the first message', () => {
    expect(getLastReceived([received('only')])).toBe('only');
    expect(getLastReceived([received('first'), sending('second')])).toBe('first');
  });

  it('returns null without a received message', () => {
    expect(getLastReceived([])).toBeNull();
    expect(getLastReceived([sending('a')])).toBeNull();
  });
});

describe('getNewMessageNotificationLabel', () => {
  const translate = mockT as unknown as Parameters<
    typeof getNewMessageNotificationLabel
  >[1];

  it('names the count of new messages', () => {
    expect(getNewMessageNotificationLabel(1, translate)).toBe('1 new message');
    expect(getNewMessageNotificationLabel(5, translate)).toBe('5 new messages');
  });

  it('falls back to a generic label without a count', () => {
    expect(getNewMessageNotificationLabel(0, translate)).toBe('New Messages!');
  });
});
