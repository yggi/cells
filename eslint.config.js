import js from '@eslint/js';
import ts from 'typescript-eslint';
import globals from 'globals';

// Rules that catch real problems, not style (Prettier owns style). Errors fail `npm run verify`; warnings are listed, not blocking.
export default ts.config(
  { ignores: ['node_modules', '.cache', 'docs', 'examples', 'midi', 'types', 'dist', '.site'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      // A leading underscore says "unused on purpose" (a positional argument, a name dropped from a destructuring).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true }],
      // `catch {}` that means "best effort" is fine.
      'no-empty': ['error', { allowEmptyCatch: true }],
      // Off: the house style writes several effects in one statement as `if (x) (a(), b());` (Prettier keeps the parentheses).
      '@typescript-eslint/no-unused-expressions': 'off',
    },
  },
  {
    // The host shell (decision 124) runs in a page, a worker and a worklet: their globals, not Node's (its test is Node's).
    files: ['web/**/*.ts'],
    ignores: ['web/**/*.test.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
  },
  {
    // The docs site (decision 137) runs in a page and a worker; its build config and its test are Node's.
    files: ['site/**/*.ts'],
    ignores: ['site/**/*.test.ts', 'site/vite.config.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
  },
  {
    // The Android latency page (#1091): JavaScript a static host serves as it is, in a page and a worker.
    files: ['tools/latency/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...globals.worker } },
  },
);
