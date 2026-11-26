import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { basename, dirname, resolve } from 'path';
import type { Plugin } from 'vite';

/**
 * Ensures each sandboxed preload entry is emitted as a single self-contained
 * file without relative `./chunks/*` imports (which Electron sandbox forbids).
 */
function isolatePreloadSharedModules(): Plugin {
  return {
    name: 'isolate-preload-shared-modules',
    enforce: 'pre',
    resolveId(source, importer) {
      if (importer && source.includes('shared/constants/ipc-channels')) {
        const cleanBase = importer.split('?')[0];
        const target = resolve(dirname(cleanBase), source).replace(/\.ts$/, '') + '.ts';
        return `${target}?entry=${basename(cleanBase)}`;
      }
      return null;
    },
  };
}

export default defineConfig({
  // ── Main Process (Electron) ──
  main: {
    // Exclude electron-store (pure ESM v10) so it is bundled cleanly into main CJS output
    plugins: [externalizeDepsPlugin({ exclude: ['electron-store'] })],
    build: {
      outDir: resolve(__dirname, 'dist-electron/main'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
        },
      },
    },
  },

  // ── Preload Scripts ──
  preload: {
    plugins: [externalizeDepsPlugin(), isolatePreloadSharedModules()],
    build: {
      outDir: resolve(__dirname, 'dist-electron/preload'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          'main-preload': resolve(__dirname, 'src/preload/main-preload.ts'),
          'pet-preload': resolve(__dirname, 'src/preload/pet-preload.ts'),
        },
      },
    },
  },

  // ── Renderer & Pet Overlay (Vite multi-page under src/) ──
  renderer: {
    root: resolve(__dirname, 'src'),
    plugins: [react()],
    build: {
      outDir: resolve(__dirname, 'dist'),
      emptyOutDir: true,
      rollupOptions: {
        input: {
          renderer: resolve(__dirname, 'src/renderer/index.html'),
          pet: resolve(__dirname, 'src/pet/index.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer'),
        '@pet': resolve(__dirname, 'src/pet'),
        '@shared': resolve(__dirname, 'src/shared'),
      },
    },
  },
});
