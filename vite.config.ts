import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site from /<repo-name>/
export default defineConfig({
  base: '/album-poster-generator-real/',
  plugins: [react()],
  // pdf-lib + fontkit are big but needed up front to measure text
  build: { chunkSizeWarningLimit: 2000 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
