/** The Stream API error code of an edit or delete rejected past the channel type's window. */
const MESSAGE_WINDOW_EXPIRED_ERROR_CODE = 142;

/**
 * Whether a request was rejected because the channel type's message edit or delete window had
 * passed (see `isOwnMessageWindowExpired`): an API error with code 142. Reads the Stream code from a
 * `StreamAPIError` (`code`) and from an unwrapped HTTP error's response body.
 *
 * Internal: not exported from the package.
 *
 * @param error - What the request threw.
 */
export const isMessageWindowExpiredError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === MESSAGE_WINDOW_EXPIRED_ERROR_CODE) return true;
  if (!('response' in error)) return false;
  const { response } = error;
  if (typeof response !== 'object' || response === null || !('data' in response))
    return false;
  const { data } = response;
  return (
    typeof data === 'object' &&
    data !== null &&
    'code' in data &&
    data.code === MESSAGE_WINDOW_EXPIRED_ERROR_CODE
  );
};
