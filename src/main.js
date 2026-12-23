/* Start-up: draw the shell, choose demo or team mode, connect the services, subscribe to each collection. */
import { createSession, appUrl } from './auth/session.js';
import { demoReviewer } from './coach/demo-reviewer.js';
import { COLLS } from './core/constants.js';
import { S } from './core/state.js';
import { errMsg } from './core/toast.js';
import { createApiStore } from './store/api-store.js';
import { createDemoFiles } from './store/demo-files.js';
import { startDemo } from './store/demo.js';
import { browserDownloads } from './store/downloads.js';
import { pend, scopePend } from './store/pending.js';
import { P, db, setScope, setServices } from './store/services.js';
import { updSync } from './store/sync.js';
import { retryPend } from './store/writes.js';
import { hideGate, showGate } from './views/gate.js';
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
    } catch (e) {
      if (e.status === 401) return gate('signin', { notice: 'Your sign-in ended. Please sign in again.' });
      if (!e.status) return gate('error', { offline: true, message: "Can't reach your team's storage right now." });
      return gate('error', { message: e.message });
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

    let assets = null;
    try {
      assets = await createDemoFiles();
    } catch (e) {
      console.error('Could not start clip storage on this device', e);
    }
    setScope(`v1/teams/${team.id}/players/${player.id}/docs/`);
    scopePend(`cpz-pend:${team.id}:${player.id}`);
    const store = createApiStore({ request: session.call, onAuthLost: () => location.reload() });
    S.account = { email: me.user.email, team: team.name, role: team.role, player: player.firstName, signOut };
    hideGate();
    open({ db: store, assets, dl: browserDownloads, reviewer: demoReviewer });

    /* Pick up changes from other devices when the app comes back into view, and every five minutes while it is open. */
    const refresh = () => {
      if (!document.hidden) store.refresh();
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    setInterval(refresh, 5 * 60 * 1000);
  }
}

if (TEAM_MODE) teamMode();
else demoMode();
