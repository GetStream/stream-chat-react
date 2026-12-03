import type { NextConfig } from 'next';

/**
 * `installConfig.hoistingLimits: workspaces` installs this app's dependencies — `stream-chat` and
 * its `@stream-io/state-store` among them — in its own `node_modules`, while the linked
 * `stream-chat-react` workspace resolves the copies at the repository root. The SDK and the client
 * hand each other store instances, so the app must run exactly one copy of each: point every
 * import, the SDK's included, at the app's own.
 *
 * `turbopack.resolveAlias` applies to Turbopack only (the `next dev` / `next build` default).
 * Running with `--webpack` ignores it and would load duplicate copies of these packages.
 */
const singleCopyPackages = {
  '@stream-io/state-store': './node_modules/@stream-io/state-store',
  // The SDK's `useStateStore` is a re-export from this subpath.
  '@stream-io/state-store/react-bindings':
    './node_modules/@stream-io/state-store/dist/bindings/react/index.mjs',
  'stream-chat': './node_modules/stream-chat',
};

const nextConfig: NextConfig = {
  turbopack: {
    resolveAlias: singleCopyPackages,
  },
};

export default nextConfig;
