/*
 * Demo mode: every service runs inside this browser. Nothing is sent anywhere.
 *
 *   db        mock store, kept in localStorage
 *   assets    clip files, kept in IndexedDB
 *   dl        ordinary browser download
 *   reviewer  a fixed sample review, clearly labeled as a sample
 */
import { demoReviewer } from '../coach/demo-reviewer.js';
import { createDemoFiles } from './demo-files.js';
import { seedData } from './demo-seed.js';
import { browserDownloads } from './downloads.js';
import { createMockStore } from './mock-store.js';

export const DEMO_DB_KEY = 'cpz-demo-db';

function usableStorage() {
  try {
    const s = window.localStorage;
    s.setItem('cpz-probe', '1');
    s.removeItem('cpz-probe');
    return s;
  } catch {
    return null;
  }
}

export async function startDemo() {
  const db = createMockStore({ storage: usableStorage(), key: DEMO_DB_KEY });
  if (!db.wasCreated()) db.load(seedData());
  const assets = await createDemoFiles();

  /* Hook for the browser tests: simulate an outage. Demo mode only. */
  window.__cpz = { failWrites: (on) => db.failWrites(on) };

  return { db, assets, dl: browserDownloads, reviewer: demoReviewer };
}
