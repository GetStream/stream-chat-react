/** Path the dev server mints user tokens on (see `devTokenPlugin.ts`). */
export const DEV_TOKEN_PATH = '/dev-api/create-token';

const PUBLIC_VITE_EXAMPLE_API_KEY = 'xzwhhgtazy6h';

type UserTokenPayload = { exp?: number; user_id?: string };

const parseTokenPayload = (token: string): UserTokenPayload | undefined => {
  try {
    const [, payload] = token.split('.');
    if (!payload) return undefined;
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return undefined;
  }
};

export const parseUserIdFromToken = (token: string) => parseTokenPayload(token)?.user_id;

/** Whether `token` is for `userId` and has not expired, so it can be used as it is. */
export const isUsableUserToken = (token: string, userId: string) => {
  const payload = parseTokenPayload(token);
  if (payload?.user_id !== userId) return false;
  return !payload.exp || payload.exp * 1000 > Date.now();
};

/**
 * A token for `userId` on the app `apiKey`. The dev server signs one when it has the secret of the
 * `.env` app; otherwise pronto does, which knows only its own apps.
 */
export const fetchUserToken = async ({
  apiKey,
  userId,
}: {
  apiKey: string;
  userId: string;
}) => {
  if (import.meta.env.DEV && apiKey === import.meta.env.VITE_STREAM_API_KEY) {
    const response = await fetch(
      `${DEV_TOKEN_PATH}?user_id=${encodeURIComponent(userId)}`,
    );
    if (response.ok) return ((await response.json()) as { token: string }).token;
  }

  const url = new URL('https://pronto.getstream.io/api/auth/create-token');
  url.searchParams.set(
    'environment',
    apiKey === PUBLIC_VITE_EXAMPLE_API_KEY
      ? 'public-shared-chat-redesign'
      : 'shared-chat-redesign',
  );
  url.searchParams.set('user_id', userId);
  const response = await fetch(url.toString());
  const token = response.ok
    ? ((await response.json()) as { token?: string }).token
    : undefined;
  if (!token) throw new Error(`Could not get a token for ${userId}`);
  return token;
};

/**
 * Whether the API accepts `token` for the app `apiKey`. Pronto answers for any user id but signs
 * only for its own apps, so its token can be for another app.
 */
export const isTokenAccepted = async ({
  apiKey,
  baseURL = 'https://chat.stream-io-api.com',
  token,
}: {
  apiKey: string;
  baseURL?: string;
  token: string;
}) => {
  const url = new URL(`${baseURL}/api/v2/users`);
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('payload', JSON.stringify({ filter_conditions: {}, limit: 1 }));
  const response = await fetch(url.toString(), {
    headers: { Authorization: token, 'stream-auth-type': 'jwt' },
  });
  return response.status !== 401;
};
