/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Lists every built file in the service worker, so screens loaded on demand also work offline. */
function serviceWorkerAssets(): Plugin {
  let files: string[] = [];
  return {
    name: 'service-worker-assets',
    apply: 'build',
    writeBundle(_, bundle) {
      files = Object.keys(bundle).filter((file) => file.startsWith('assets/')).sort();
    },
    async closeBundle() {
      const path = 'dist/sw.js';
      const source = await readFile(path, 'utf8');
      const id = createHash('sha256').update(source + files.join()).digest('hex').slice(0, 12);
      const list = files.map((file) => `'./${file}'`).join(', ');
      await writeFile(path, source.replace('__BUILD_ID__', id).replace('/* __ASSETS__ */', list));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorkerAssets()],
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
