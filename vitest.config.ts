import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    testTimeout: 30000, // real-font layout suites are CPU-bound under parallel runs
    hookTimeout: 5000,
    teardownTimeout: 5000,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'supabase/functions/_shared/newsletter-engine/revista/briefs-destinos.test.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Deno's pinned npm specifier is resolved only by the test runner; production stays pinned.
      'npm:@supabase/supabase-js@2.57.4': '@supabase/supabase-js',
      'npm:zod@3.25.76': 'zod',
    },
  },
});
