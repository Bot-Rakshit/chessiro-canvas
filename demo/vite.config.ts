import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

// CC_SRC=1 serves the library straight from ../src (no rebuild needed, HMR
// works). The default consumes the built dist through the file:.. symlink,
// which is what users get from npm.
const fromSource = process.env.CC_SRC === '1';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: fromSource
    ? {
        alias: {
          'chessiro-canvas/core': path.resolve(__dirname, '../src/core/index.ts'),
          'chessiro-canvas/broadcast': path.resolve(__dirname, '../src/broadcast/index.ts'),
          'chessiro-canvas/3d': path.resolve(__dirname, '../src/three/index.ts'),
          'chessiro-canvas/assets': path.resolve(__dirname, '../assets'),
          'chessiro-canvas': path.resolve(__dirname, '../src/index.ts'),
        },
        dedupe: ['react', 'react-dom', 'three'],
      }
    : undefined,
  server: {
    port: 5555,
    // Screenshot runs (scripts/shoot-broadcast.mjs) turn HMR off so edits
    // elsewhere in the checkout can't reload the page mid-capture.
    hmr: process.env.CC_NO_HMR === '1' ? false : undefined,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
});
