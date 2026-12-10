import { fetchUserToken, isTokenAccepted } from './userToken';

// Params tied to the previous user: their name and image overrides, and the open channels, which
// the next user may not be able to see.
const USER_BOUND_PARAMS = ['user_image', 'user_name', 'workspace'];

/**
 * Reloads the app as `userId`, with their token in the URL and the other params (api key, theme,
 * …) kept. Throws, without reloading, when no token the API accepts can be had for them.
 */
export const switchUser = async ({
  apiKey,
  baseURL,
  userId,
}: {
  apiKey: string;
  baseURL?: string;
  userId: string;
}) => {
  const token = await fetchUserToken({ apiKey, userId });
  if (!(await isTokenAccepted({ apiKey, baseURL, token }))) {
    throw new Error(`The API rejected the token for ${userId}`);
  }
  const url = new URL(window.location.href);
  USER_BOUND_PARAMS.forEach((param) => url.searchParams.delete(param));
  url.searchParams.set('user_id', userId);
  url.searchParams.set('token', token);
  window.location.assign(url.toString());
};
