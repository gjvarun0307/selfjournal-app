// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Generated: native projects (CNG), Expo's typed routes, build output.
    ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*', 'coverage/*'],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      // TypeScript already checks named imports; this rule misreads re-exported enums
      // (expo-notifications' AndroidImportance).
      'import/namespace': 'off',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      // Tests put `jest.mock(...)` above the imports on purpose: babel-jest hoists it anyway, and
      // reading the mocks first makes the test easier to follow.
      'import/first': 'off',
    },
  },
]);
