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
      // Languages are left out: each device keeps only the ones it uses.
      const languages: Record<string, string> = {};
      const assets: string[] = [];
      for (const file of files) {
        const code = /\/messages\.(\w{2})-/.exec(file)?.[1];
        if (code) languages[code] = `./${file}`;
        else assets.push(`'./${file}'`);
      }
      await writeFile(path, source.replace('__BUILD_ID__', id).replace('/* __ASSETS__ */', assets.join(', ')).replace('/* __LANGUAGES__ */', JSON.stringify(languages).slice(1, -1)));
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
    setupFiles: ['src/testSetup.ts'],
  },
});
