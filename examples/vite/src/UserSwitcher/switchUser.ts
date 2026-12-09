/** Path the dev server mints user tokens on (see `devTokenPlugin.ts`). */
export const DEV_TOKEN_PATH = '/dev-api/create-token';

// Params tied to the previous user: their token, their name and image overrides, and the
// open channels, which the next user may not be able to see.
const USER_BOUND_PARAMS = ['token', 'user_image', 'user_name', 'workspace'];

/** Reloads the app as `userId`, keeping the other URL params (api key, theme, …). */
export const switchUser = (userId: string) => {
  const url = new URL(window.location.href);
  USER_BOUND_PARAMS.forEach((param) => url.searchParams.delete(param));
  url.searchParams.set('user_id', userId);
  window.location.assign(url.toString());
};
