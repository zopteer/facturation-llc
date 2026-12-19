import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'node',
    testTimeout: 120_000,
    // Polices des PDF lues sur le disque (dans le navigateur : /fonts/…).
    env: { PDF_FONT_DIR: path.resolve(__dirname, 'public/fonts') },
  },
});
