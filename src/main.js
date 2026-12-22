/* Start-up: draw the shell, connect the services, subscribe to each collection. */
import { COLLS } from './core/constants.js';
import { S } from './core/state.js';
import { errMsg } from './core/toast.js';
import { startDemo } from './store/demo.js';
import { pend } from './store/pending.js';
import { P, db, setServices } from './store/services.js';
import { updSync } from './store/sync.js';
import { retryPend } from './store/writes.js';
import { render, schedule } from './views/render.js';

/* Each view registers itself with the view registry when it loads. */
import './views/home.js';
import './views/workouts.js';
import './views/drills.js';
import './views/videos.js';
import './views/progress.js';
import './views/player.js';
import './app/events.js';

render();
updSync();

(async () => {
  const to = setTimeout(() => {
    if (!db) {
      S.slow = true;
      updSync();
    }
  }, 10000);

  /* Sprint 0 has one mode: demo, on a mock store in this browser. Sprint 1 adds sign-in and the real store here. */
  let services = null;
  try {
    services = await startDemo();
  } catch (e) {
    console.error('Could not start storage', e);
  }
  clearTimeout(to);
  if (!services || !services.db) {
    S.noDb = true;
    render();
    updSync();
    return;
  }
  setServices(services);
  document.body.classList.add('demo');

  COLLS.forEach((c) => {
    const tm = setTimeout(() => {
      if (!S.fresh[c]) {
        S.slow = true;
        updSync();
      }
    }, 10000);
    db.collection(P(c)).onSnapshot(
      (snap) => {
        const m = new Map();
        snap.docs.forEach((d) => {
          if (d.exists) m.set(d.id, { ...d.data(), id: d.id });
        });
        S[c] = m;
        S.loaded[c] = true;
        if (!snap.metadata.fromCache) {
          S.fresh[c] = true;
          clearTimeout(tm);
          if (COLLS.every((x) => S.fresh[x])) S.slow = false;
        }
        schedule();
        updSync();
        if (COLLS.every((x) => S.fresh[x]) && Object.keys(pend).length && !S.retried) {
          S.retried = true;
          retryPend();
        }
      },
      (e) => {
        clearTimeout(tm);
        S.err = errMsg(e);
        updSync();
      },
    );
  });
  render();
  updSync();
})();
