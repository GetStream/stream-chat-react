import { fromPartial } from '@total-typescript/shoehorn';
import { CORE_NOTIFICATION_TYPE, StreamAPIError } from 'stream-chat';
import type { Notification } from 'stream-chat';

import { translatorsByNotificationType } from '../TranslationBuilder/notifications/translatorsByNotificationType';
import { mockT } from '../../mock-builders';

const EDIT_WINDOW_EXPIRED_TEXT = 'You can no longer edit this message';
const EDIT_FAILED_TEXT = 'Edit message request failed';

const createApiError = (code: number, status = 403) =>
  new StreamAPIError('request failed', {
    code,
    response: fromPartial<NonNullable<StreamAPIError['response']>>({
      data: { code },
      status,
    }),
    status,
  });

// `stream-chat` reports every failed composer edit, a 142 included, as `messageUpdateFailed` with
// the request's error as `originalError`.
const translateUpdateFailed = (originalError?: unknown) =>
  translatorsByNotificationType[CORE_NOTIFICATION_TYPE.messageUpdateFailed]({
    key: '',
    options: {
      notification: fromPartial<Notification>({
        message: EDIT_FAILED_TEXT,
        originalError: originalError as Error | undefined,
        severity: 'error',
        type: CORE_NOTIFICATION_TYPE.messageUpdateFailed,
      }),
    },
    t: mockT,
    value: '',
  });

describe('window-expired translator', () => {
  it('shows the edit window copy', () => {
    const type = 'api:message:update:window-expired';

    expect(
      translatorsByNotificationType[type]({
        key: '',
        options: {
          notification: fromPartial<Notification>({
            message: 'This message can no longer be edited',
            severity: 'error',
            type,
          }),
        },
        t: mockT,
        value: '',
      }),
    ).toBe(EDIT_WINDOW_EXPIRED_TEXT);
  });
});

describe('messageUpdateFailed translator', () => {
  it('shows the edit window copy for an edit rejected with code 142', () => {
    expect(translateUpdateFailed(createApiError(142))).toBe(EDIT_WINDOW_EXPIRED_TEXT);
  });

  it('reads the code from the response body of an unwrapped HTTP error', () => {
    const error = Object.assign(new Error('Request failed with status code 403'), {
      code: 'ERR_BAD_REQUEST',
      response: { data: { code: 142 }, status: 403 },
    });

    expect(translateUpdateFailed(error)).toBe(EDIT_WINDOW_EXPIRED_TEXT);
  });

  it.each([
    ['another API error', createApiError(17)],
    ['a network error', new Error('Network Error')],
    ['no error', undefined],
  ])('keeps the generic copy for %s', (_, error) => {
    expect(translateUpdateFailed(error)).toBe(EDIT_FAILED_TEXT);
  });
});

describe('messageUpdateWindowExpired translator', () => {
  it('shows the edit window copy', () => {
    expect(
      translatorsByNotificationType[CORE_NOTIFICATION_TYPE.messageUpdateWindowExpired]({
        key: '',
        options: {
          notification: fromPartial<Notification>({
            message: 'This message can no longer be edited',
            originalError: createApiError(142),
            severity: 'error',
            type: CORE_NOTIFICATION_TYPE.messageUpdateWindowExpired,
          }),
        },
        t: mockT,
        value: '',
      }),
    ).toBe(EDIT_WINDOW_EXPIRED_TEXT);
  });
});
