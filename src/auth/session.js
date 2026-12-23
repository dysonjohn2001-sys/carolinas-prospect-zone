/*
 * The signed-in session in the browser.
 *
 * Sign-in leaves the app, goes to Google through the Worker, and comes back
 * with a one-time code in the address. The code only works together with a
 * verifier this tab made before leaving, so a copied address signs nobody in.
 * The session token is kept in this browser and sent as a Bearer header.
 * A password is never typed into this app.
 */
const SESSION_KEY = 'cpz-session';
const VERIFIER_KEY = 'cpz-verifier';
const INVITE_KEY = 'cpz-invite';

const box = (name) => {
  try {
    return window[name];
  } catch {
    return null;
  }
};
const get = (name, key) => {
  try {
    return box(name)?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const set = (name, key, value) => {
  try {
    if (value === null) box(name)?.removeItem(key);
    else box(name)?.setItem(key, value);
  } catch {
    /* storage blocked: sign-in will ask again next time */
  }
};

const b64url = (bytes) => {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/* The app's own address without anything after the folder: what the Worker returns to. */
export const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');

export function createSession(apiUrl) {
  const base = apiUrl.replace(/\/+$/, '') + '/';

  function token() {
    try {
      const s = JSON.parse(get('localStorage', SESSION_KEY) || 'null');
      if (s && typeof s.token === 'string' && new Date(s.expiresAt).getTime() > Date.now()) return s.token;
    } catch {
      /* unreadable: treat as signed out */
    }
    return null;
  }

  const clear = () => set('localStorage', SESSION_KEY, null);

  /* Rejects with `status` when the server answered and without one when the network failed. */
  const call = (method, path, body) =>
    send(method, path, body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  /* One part of a file upload: the bytes as they are. `signal` stops it when the person pauses or cancels. */
  const put = (path, blob, { signal } = {}) => send('PUT', path, { headers: { 'content-type': 'application/octet-stream' }, body: blob, signal });

  async function send(method, path, { headers = {}, body, signal } = {}) {
    const t = token();
    let res;
    try {
      res = await fetch(base + String(path).replace(/^\/+/, ''), {
        method,
        headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), ...headers },
        body,
        signal,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw Object.assign(new Error('no connection'), { code: signal && signal.aborted ? 'aborted' : 'unavailable' });
    }
    let data = null;
    try {
      const text = await res.text();
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      if (res.status === 401) clear();
      throw Object.assign(new Error((data && data.error && data.error.message) || 'Something went wrong. Please try again.'), {
        status: res.status,
        code: (data && data.error && data.error.code) || 'error',
      });
    }
    return data;
  }

  /* Leave for Google. Nothing after this line runs in this page. */
  async function start() {
    const raw = new Uint8Array(32);
    crypto.getRandomValues(raw);
    const verifier = b64url(raw);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    set('sessionStorage', VERIFIER_KEY, verifier);
    location.assign(base + 'auth/google/start?' + new URLSearchParams({ challenge, return: appUrl() }));
  }

  /*
   * Run once at start-up. Takes the one-time values out of the address, keeps
   * an invite code for after sign-in, and finishes a sign-in if one is in flight.
   * Returns null when there was nothing to finish, or { ok } / { error }.
   */
  async function finish() {
    const params = new URLSearchParams(location.search);
    const login = params.get('login');
    const error = params.get('login_error');
    const invite = params.get('invite');
    if (invite && /^[A-Za-z0-9_-]{10,200}$/.test(invite)) set('sessionStorage', INVITE_KEY, invite);
    if (login || error || invite) {
      for (const k of ['login', 'login_error', 'invite']) params.delete(k);
      const rest = params.toString();
      history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
    if (error) return { error: error === 'denied' ? 'denied' : 'failed' };
    if (!login) return null;
    const verifier = get('sessionStorage', VERIFIER_KEY);
    set('sessionStorage', VERIFIER_KEY, null);
    if (!verifier) return { error: 'failed' };
    try {
      const s = await call('POST', 'auth/exchange', { code: login, verifier });
      set('localStorage', SESSION_KEY, JSON.stringify({ token: s.token, expiresAt: s.expiresAt }));
      return token() ? { ok: true } : { error: 'storage' };
    } catch (e) {
      return { error: e.status ? 'failed' : 'offline' };
    }
  }

  async function signOut() {
    try {
      if (token()) await call('POST', 'auth/signout');
    } catch {
      /* signed out on this device either way */
    }
    clear();
  }

  return {
    call,
    start,
    finish,
    signOut,
    put,
    clear,
    signedIn: () => !!token(),
    pendingInvite: () => get('sessionStorage', INVITE_KEY),
    clearInvite: () => set('sessionStorage', INVITE_KEY, null),
  };
}
