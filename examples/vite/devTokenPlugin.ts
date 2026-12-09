import { StreamClient } from '@stream-io/node-sdk';
import type { Plugin } from 'vite';

// Same path as `DEV_TOKEN_PATH` in `src/UserSwitcher/switchUser.ts`, which asks it for tokens.
const DEV_TOKEN_PATH = '/dev-api/create-token';

/**
 * Signs user tokens with the app secret on the dev server only, so switching users works for any
 * app key, not just the ones pronto knows. The secret stays on the server: it never reaches the
 * browser bundle. Without a secret the endpoint answers 404 and the app uses pronto.
 */
export const devTokenPlugin = ({
  apiKey,
  secret,
}: {
  apiKey?: string;
  secret?: string;
}): Plugin => ({
  apply: 'serve',
  configureServer(server) {
    const client = apiKey && secret ? new StreamClient(apiKey, secret) : undefined;

    server.middlewares.use(DEV_TOKEN_PATH, (req, res) => {
      const userId = new URL(req.url ?? '', 'http://localhost').searchParams.get(
        'user_id',
      );
      res.setHeader('Content-Type', 'application/json');
      if (!client) {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: 'STREAM_SECRET is not set' }));
        return;
      }
      if (!userId) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: 'user_id is required' }));
        return;
      }
      // Valid for an hour; the app's token provider asks again when it expires.
      res.end(JSON.stringify({ token: client.generateUserToken({ user_id: userId }) }));
    });
  },
  name: 'dev-token',
});
