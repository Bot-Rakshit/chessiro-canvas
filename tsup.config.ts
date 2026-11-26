import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    // Framework-free helpers (FEN, motion model, SVG renderer) for Node,
    // workers and React Native. Shares chunks with the main entry.
    core: 'src/core/index.ts',
    // Opt-in broadcast toolkit + CSS-3D stage (`enableBroadcast()`). Kept out
    // of the main entry so boards that never use it don't ship it.
    broadcast: 'src/broadcast/index.ts',
    // Opt-in WebGL board (`enable3d()`, needs three.js). Emitted at
    // dist/three/index.js so its `new URL('../../assets/3d/…', import.meta.url)`
    // resolves to the same file from src/ and dist/. three.js itself and the
    // engine load lazily on the first enter().
    'three/index': 'src/three/index.ts',
  },
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  external: ['react', 'react-dom', 'three', /^three\//],
  treeshake: true,
  splitting: true,
  // Ship minified: consumers get the small bundle even without their own
  // minifier (CDNs, bundlephobia, Node SSR); sourcemaps keep it debuggable.
  minify: true,
});
