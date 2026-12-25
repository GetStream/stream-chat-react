import { defineConfig } from 'eslint/config';
import { base, react } from '@stream-io/js-config/eslint';
import { vitest } from '@stream-io/js-config/eslint/vitest';
import sortDestructureKeysPlugin from 'eslint-plugin-sort-destructure-keys';

// `stream-chat` re-exported the state store until v10 extracted it into its own package, so the
// old specifier still reads as correct and typechecks nowhere CI looks (test files are outside
// `yarn types`). It resolves to `undefined` at runtime — "StateStore is not a constructor".
// `@stream-io/state-store` is the single source for this API; see CLAUDE.md.
const stateStoreFromStreamChat = {
  name: 'stream-chat',
  importNames: [
    'StateStore',
    'MergedStateStore',
    'isPatch',
    'Patch',
    'ValueOrPatch',
    'Handler',
    'Unsubscribe',
    'RemovePreprocessor',
    'Preprocessor',
  ],
  message:
    "`stream-chat` does not export the state store — it lives in `@stream-io/state-store`. Import it from there (a value import from 'stream-chat' resolves to undefined at runtime).",
};

// Only the library and the example apps' sources are linted; build scripts and tool configs are
// typechecked (`yarn types:scripts`) but not linted.
const lintedFiles = ['src/**/*.{js,ts,jsx,tsx}', 'examples/*/src/**/*.{js,ts,jsx,tsx}'];

const testFiles = ['src/**/__tests__/**', 'src/mock-builders/**'];

export default defineConfig(
  {
    ignores: ['src/@types', '*.{js,ts}', 'examples/*/docs-playwright'],
  },
  {
    files: lintedFiles,
    extends: [base, react],
  },
  {
    name: 'chat-react',
    files: lintedFiles,
    plugins: {
      'sort-destructure-keys': sortDestructureKeysPlugin,
    },
    rules: {
      'arrow-body-style': 'error',
      'default-case': 'error',
      'no-underscore-dangle': [
        'error',
        { allow: ['_internalState'], allowAfterThis: true },
      ],
      'require-await': 'error',
      'sort-destructure-keys/sort-destructure-keys': ['error', { caseSensitive: false }],
      'sort-keys': ['error', 'asc', { caseSensitive: false, minKeys: 2, natural: false }],
      'import-x/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true, // TODO: set to false once React is in the dependencies (not devDependencies)
          optionalDependencies: false,
          peerDependencies: false,
        },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
      // TODO(js-config): renaming shadowed bindings needs case-by-case review (98 in tests and
      // mock-builders, 40 in src, 7 in examples), 145 violations
      '@typescript-eslint/no-shadow': 'off',
      'no-empty-function': 'off',
      '@typescript-eslint/no-empty-function': 'warn',
      'react/display-name': 'warn',
      'react/jsx-sort-props': [
        'error',
        {
          callbacksLast: false,
          ignoreCase: true,
          noSortAlphabetically: false,
          reservedFirst: false,
          shorthandFirst: false,
          shorthandLast: false,
        },
      ],
    },
  },
  {
    // Forbid patterns that silently break on React 17 or 18. Approved alternatives:
    // - useId → src/utils/useStableId.ts
    // - useSyncExternalStore → use-sync-external-store/shim
    // - useEffectEvent, use() → not allowed; SDK supports React 17+.
    // - ref as a regular prop → wrap the component with React.forwardRef
    name: 'react-compat',
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/components/UtilityComponents/useStableId.ts', ...testFiles],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react',
              importNames: ['useId', 'useSyncExternalStore', 'useEffectEvent', 'use'],
              message:
                'React 18+/19-only API. Use useStableId from src/utils/useStableId, useSyncExternalStore from use-sync-external-store/shim. useEffectEvent and use() are not allowed: SDK supports React 17+.',
            },
            stateStoreFromStreamChat,
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.name='React'][property.name=/^(useId|useSyncExternalStore|useEffectEvent|use)$/]",
          message:
            'React 18+/19-only API. Use useStableId / use-sync-external-store/shim instead of React.<api>.',
        },
        {
          selector: "TSPropertySignature[key.name='ref']",
          message:
            '`ref` declared as a regular prop. React 17 and 18 only deliver `ref` to components wrapped in `React.forwardRef` — declare the component with `forwardRef` instead of putting `ref` in the prop type.',
        },
        {
          selector:
            ":matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression) > ObjectPattern > Property[key.name='ref']",
          message:
            '`ref` destructured from props. React 17 and 18 only deliver `ref` to components wrapped in `React.forwardRef` — use `React.forwardRef((props, ref) => …)` and take `ref` as the second parameter instead.',
        },
      ],
    },
  },
  {
    // The `react-compat` block above ignores tests, but the state store specifier is wrong
    // everywhere — and a test is where the wrong one actually reached CI.
    name: 'state-store-single-source',
    files: testFiles,
    rules: {
      'no-restricted-imports': ['error', { paths: [stateStoreFromStreamChat] }],
    },
  },
  // After the repository rules so its test relaxations (non-null assertions, `typeof import()`
  // annotations) win.
  vitest({ files: testFiles }),
  {
    name: 'tests',
    files: testFiles,
    rules: {
      'vitest/prefer-spy-on': 'warn',
      '@typescript-eslint/no-empty-function': 'off',
    },
  },
  {
    // Example apps keep the SDK's bug-catching rules (react-hooks deps, no-unknown-property for
    // SVG, undeclared imports, …) but not the cosmetic sorting rules, which add nothing to demo
    // code.
    name: 'examples',
    files: ['examples/*/src/**/*.{js,ts,jsx,tsx}'],
    rules: {
      'sort-keys': 'off',
      'sort-destructure-keys/sort-destructure-keys': 'off',
      'react/jsx-sort-props': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
