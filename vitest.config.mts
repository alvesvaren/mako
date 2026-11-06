import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src/', import.meta.url));
const test = fileURLToPath(new URL('./test/', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@\//, replacement: src },
      { find: /^@test\//, replacement: test },
      // Components render through react-native-web in jsdom; the native modules are stubbed in test/setup.ts.
      { find: /^react-native$/, replacement: `${test}react-native.ts` },
    ],
  },
  define: { __DEV__: 'true' },
  test: {
    include: ['src/**/__tests__/**/*-test.{ts,tsx}', 'scripts/**/__tests__/**/*-test.ts'],
    setupFiles: ['test/setup.ts'],
    restoreMocks: true,
  },
});
