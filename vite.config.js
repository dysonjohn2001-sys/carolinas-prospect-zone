import { defineConfig } from 'vite';

export default defineConfig({
  /* Relative paths, so the build works at any GitHub Pages address. */
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js'],
  },
});
