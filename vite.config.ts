import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { upscaleModelsPlugin } from './src/lib/upscaleModelsPlugin';

// GitHub Pages serves the site from /<repo-name>/
export default defineConfig({
  base: '/album-poster-generator-real/',
  // upscaleModelsPlugin ships the AI upscaler's model weights (dist/models/…) from node_modules
  plugins: [react(), upscaleModelsPlugin()],
  // pdf-lib + fontkit are big but needed up front to measure text
  build: { chunkSizeWarningLimit: 2000 },
  // the AI upscaler worker lazy-loads TF.js with dynamic import(), which needs ES-module workers
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
