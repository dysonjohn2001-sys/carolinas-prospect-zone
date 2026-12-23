import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/*
 * The backend address. Empty means demo mode: the app talks to nothing.
 * It comes from app.config.json, or from CPZ_API_URL for a test build. The
 * address is public by nature, so it may sit in the repository.
 */
const config = JSON.parse(fs.readFileSync(new URL('./app.config.json', import.meta.url), 'utf8'));
const apiUrl = String(process.env.CPZ_API_URL ?? config.apiUrl ?? '').replace(/\/+$/, '');
const apiOrigin = apiUrl ? new URL(apiUrl).origin : '';
process.env.VITE_API_URL = apiUrl;

/* The page may talk to its own origin and, when there is a backend, to that one address. */
const allowBackend = {
  name: 'cpz-allow-backend',
  transformIndexHtml(html) {
    if (!apiOrigin) return html;
    /* The backend is also where stored clips and photos are played from. */
    let out = html;
    for (const before of ["connect-src 'self' blob:", "media-src 'self' blob:", "img-src 'self' blob: data:"]) {
      if (out.includes(before)) out = out.replace(before, `${before} ${apiOrigin}`);
    }
    return out;
  },
};

/*
 * The offline shell. After a build, list the site's own files, make a version
 * from their contents, and write sw.js from the template in src/sw.js.
 */
const offlineShell = {
  name: 'cpz-offline-shell',
  apply: 'build',
  closeBundle() {
    const outDir = path.resolve(process.env.CPZ_OUT_DIR || 'dist');
    if (!fs.existsSync(outDir)) return;
    const files = fs
      .readdirSync(outDir, { recursive: true })
      .map((f) => String(f).split(path.sep).join('/'))
      .filter((f) => fs.statSync(path.join(outDir, f)).isFile() && !f.endsWith('.map') && f !== 'sw.js')
      .sort();
    /* Saved ahead of time: everything but very large pieces that are only needed while online (the video converter). */
    const SHELL_MAX_BYTES = 300 * 1024;
    const shell = files.filter((f) => fs.statSync(path.join(outDir, f)).size <= SHELL_MAX_BYTES);
    const hash = crypto.createHash('sha256');
    for (const f of files) hash.update(f).update(fs.readFileSync(path.join(outDir, f)));
    const list = ['./', ...shell.filter((f) => f !== 'index.html').map((f) => './' + f)];
    const sw = fs
      .readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
      .replace("'__CPZ_FILES__'", JSON.stringify(list))
      .replace('__CPZ_VERSION__', hash.digest('hex').slice(0, 16));
    fs.writeFileSync(path.join(outDir, 'sw.js'), sw);
  },
};

export default defineConfig({
  /* Relative paths, so the build works at any GitHub Pages address. */
  base: './',
  plugins: [allowBackend, offlineShell],
  build: {
    target: 'es2022',
    sourcemap: true,
    outDir: process.env.CPZ_OUT_DIR || 'dist',
    /* Four pages: the app, the parts gallery, and the privacy and terms pages (served as /privacy and /service). */
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        parts: fileURLToPath(new URL('./parts.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy.html', import.meta.url)),
        service: fileURLToPath(new URL('./service.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.js', 'tests/api/**/*.test.js'],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
