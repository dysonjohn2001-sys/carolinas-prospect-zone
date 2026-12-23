/* Start-up: draw the shell, choose demo or team mode, connect the services, subscribe to each collection. */
import { createSession, appUrl } from './auth/session.js';
import { demoReviewer } from './coach/demo-reviewer.js';
import { COLLS } from './core/constants.js';
import { S } from './core/state.js';
import { errMsg } from './core/toast.js';
import { ls } from './core/util.js';
import { createApiStore } from './store/api-store.js';
import { createFileStore } from './store/file-store.js';
import { createLastSeen } from './store/last-seen.js';
import { startDemo } from './store/demo.js';
import { browserDownloads } from './store/downloads.js';
import { pend, scopePend } from './store/pending.js';
import { P, db, setScope, setServices } from './store/services.js';
import { updSync } from './store/sync.js';
import { retryPend } from './store/writes.js';
import { hideGate, showGate } from './views/gate.js';
import { redrawFiles } from './views/clips.js';
import { render, schedule } from './views/render.js';

/* Each view registers itself with the view registry when it loads. */
import './views/home.js';
import './views/workouts.js';
import './views/drills.js';
import './views/videos.js';
import './views/progress.js';
import './views/player.js';
import './app/events.js';

/*
 * Two modes. With no backend address in the build, or with ?demo in the
 * address, everything runs in this browser on sample data. With a backend,
 * an adult signs in first and the data lives with the team.
 */
const API_URL = import.meta.env.VITE_API_URL || '';
const TEAM_MODE = !!API_URL && !new URLSearchParams(location.search).has('demo');

if (TEAM_MODE) {
  document.body.classList.add('gated');
  document.title = 'Carolinas Prospect Zone';
}
render();
updSync();

/* The offline shell: the site's own files, kept by a service worker in the built site. */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.error('The offline shell could not start', e));
}

/* The slim gold tag under the header. Shown when the network fails, hidden when it answers. */
const ME_KEY = 'cpz-me';
function setOffline(off) {
  const tag = document.getElementById('offline');
  if (tag) tag.hidden = !off;
  if (!off && S.slow) {
    S.slow = false;
    updSync();
  }
}
/* Everything this device kept about the signed-in account: the "who am I" answer and each collection's last answer. */
function forgetAccount() {
  try {
    localStorage.removeItem(ME_KEY);
  } catch {
    /* nothing kept */
  }
  createLastSeen(localStorage, ':').clearAll();
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('cpz-upload:'))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* nothing kept */
  }
}

/* Connect the services and listen to every collection. The screens redraw on each snapshot. */
function open(services) {
  setServices(services);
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
}

function storageOff() {
  S.noDb = true;
  render();
  updSync();
}

async function demoMode() {
  const to = setTimeout(() => {
    if (!db) {
      S.slow = true;
      updSync();
    }
  }, 10000);
  let services = null;
  try {
    services = await startDemo();
  } catch (e) {
    console.error('Could not start storage', e);
  }
  clearTimeout(to);
  if (!services || !services.db) return storageOff();
  document.body.classList.add('demo');
  open(services);
}

const SIGNIN_PROBLEMS = {
  denied: "Google sign-in was cancelled. Nothing was changed.",
  failed: "Sign-in didn't finish. Please try again.",
  offline: "Sign-in couldn't finish without a connection. Please try again.",
  storage: "This browser is blocking saved sign-ins. Turn off private browsing and try again.",
};

async function teamMode() {
  const session = createSession(API_URL);
  const signOut = async () => {
    forgetAccount();
    await session.signOut();
    location.replace(appUrl());
  };
  const gate = (state, extra = {}) => showGate(state, { onSignIn: () => session.start(), onSignOut: signOut, onRetry: enter, ...extra });

  gate('loading');
  const finished = await session.finish();
  if (finished && finished.error) return gate('signin', { notice: SIGNIN_PROBLEMS[finished.error], invited: !!session.pendingInvite() });
  return enter();

  async function enter() {
    if (!session.signedIn()) return gate('signin', { invited: !!session.pendingInvite() });
    gate('loading');
    let me;
    let inviteProblem = '';
    try {
      me = await session.call('GET', 'v1/me');
      const invite = session.pendingInvite();
      if (invite) {
        session.clearInvite();
        try {
          me = await session.call('POST', 'v1/invites/redeem', { code: invite });
        } catch (e) {
          if (!e.status || e.status === 401) throw e;
          inviteProblem = e.message;
        }
      }
      ls.set(ME_KEY, me);
      /* The server has answered: drop the device's copy of any player this account can no longer use. */
      createLastSeen(localStorage, ':').keepOnly(me.teams.flatMap((t) => t.players.map((p) => `${t.id}:${p.id}`)));
    } catch (e) {
      if (e.status === 401) {
        forgetAccount();
        return gate('signin', { notice: 'Your sign-in ended. Please sign in again.' });
      }
      if (e.status) return gate('error', { message: e.message });
      /* No connection. Open with what this device last saw, if it has seen this account before. */
      me = ls.get(ME_KEY, null);
      if (!me || !Array.isArray(me.teams)) return gate('error', { offline: true, message: "Can't reach your team's storage right now." });
      setOffline(true);
    }

    if (me.canSetup) {
      return gate('setup', {
        email: me.user.email,
        onSetup: async (values) => {
          try {
            await session.call('POST', 'v1/setup', values);
          } catch (e) {
            return e.status ? e.message : 'There is no connection right now.';
          }
          enter();
          return '';
        },
      });
    }

    /* One team and one player per account for now; the switcher comes with the roster. */
    const team = me.teams.find((t) => t.players.length);
    if (!team) return gate('noaccess', { email: me.user.email, notice: inviteProblem });
    const player = team.players[0];

    /* Clips and photos live in the team's private bucket, reached through the backend. */
    const assets = createFileStore({ call: session.call, put: session.put, base: `v1/teams/${team.id}/players/${player.id}/files`, onChange: redrawFiles });
    setScope(`v1/teams/${team.id}/players/${player.id}/docs/`);
    scopePend(`cpz-pend:${team.id}:${player.id}`);
    const store = createApiStore({
      request: session.call,
      cache: createLastSeen(localStorage, `${team.id}:${player.id}`),
      onOffline: setOffline,
      onAuthLost: () => {
        forgetAccount();
        location.reload();
      },
    });
    S.account = { email: me.user.email, team: team.name, teamId: team.id, scope: `${team.id}:${player.id}`, role: team.role, player: player.firstName, signOut };
    hideGate();
    open({ db: store, assets, dl: browserDownloads, reviewer: demoReviewer });

    /* Pick up changes from other devices when the app comes back into view, and every five minutes while it is open. */
    const refresh = () => {
      if (!document.hidden) store.refresh();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', async () => {
      await store.refresh();
      retryPend();
    });
    window.addEventListener('offline', () => setOffline(true));
    setInterval(refresh, 5 * 60 * 1000);
  }
}

if (TEAM_MODE) teamMode();
else demoMode();
