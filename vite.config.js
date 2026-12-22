import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  /* Relative paths, so the build works at any GitHub Pages address. */
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
    /* Two pages: the app, and the parts gallery for the shared design parts. */
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        parts: fileURLToPath(new URL('./parts.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
  },
});
