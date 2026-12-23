/* global Response, TextDecoder, TextEncoder, btoa, atob, crypto */
/* Small shared pieces: errors, JSON replies, bounded body reading, tokens and hashes. */

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const now = () => new Date().toISOString();
export const later = (ms) => new Date(Date.now() + ms).toISOString();

const BASE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8' } });
}

export function redirect(location) {
  return new Response(null, { status: 302, headers: { ...BASE_HEADERS, location } });
}

/* A plain page for the one case with no app to return to: a sign-in link that is no longer valid. */
export function page(status, text) {
  return new Response(text, { status, headers: { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8' } });
}

/* Read a JSON body without ever holding more than `max` bytes. */
export async function readJson(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max) throw new HttpError(413, 'too_large', 'That is too big to save.');
  const reader = request.body?.getReader();
  const chunks = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, 'too_large', 'That is too big to save.');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(all));
  } catch {
    throw new HttpError(400, 'bad_request', 'That request could not be read.');
  }
}

const encoder = new TextEncoder();

export function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text) {
  const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/* Unguessable values come from the platform's secure generator, never Math.random. */
export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

const digest = (text) => crypto.subtle.digest('SHA-256', encoder.encode(text));

export async function sha256Hex(text) {
  return [...new Uint8Array(await digest(text))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256B64url(text) {
  return b64url(await digest(text));
}

/* Compare two secret-derived strings without leaking where they differ. */
export async function sameText(a, b) {
  const [x, y] = await Promise.all([digest(String(a)), digest(String(b))]);
  return crypto.subtle.timingSafeEqual(x, y);
}
