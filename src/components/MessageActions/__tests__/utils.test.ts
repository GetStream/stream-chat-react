import { getNotificationError } from '../utils';

describe('getNotificationError', () => {
  it('returns an Error as is', () => {
    const error = new Error('server text');

    expect(getNotificationError(error)).toBe(error);
  });

  it.each([[undefined], [{}], [{ message: 42 }]])(
    'returns undefined for a rejection without a message: %o',
    (rejection) => {
      expect(getNotificationError(rejection)).toBeUndefined();
    },
  );
});
