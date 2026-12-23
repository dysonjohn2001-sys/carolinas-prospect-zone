/*
 * The last answer the server gave, kept on the device so the app can open and
 * show data with no connection.
 *
 *   const cache = createLastSeen(localStorage, `${teamId}:${playerId}`)
 *   cache.get(path) -> [{ id, data, updatedAt }] or null
 *   cache.set(path, docs)
 *   cache.clearAll()   every account's copy on this device (sign-out)
 *   cache.keepOnly(['team:player', …])   drop every copy that is not one of these (a player the account no longer has)
 *
 * Every key carries the team and player it belongs to, and a path that is not
 * that player's is never read, so one account cannot see another's copy.
 * Storage that is full or blocked is ignored: the copy is a convenience.
 */
const PREFIX = 'cpz-seen:';

export function createLastSeen(storage, scope) {
  const [team, player] = String(scope).split(':');
  const own = (path) => String(path).startsWith(`v1/teams/${team}/players/${player}/`);
  const key = (path) => `${PREFIX}${scope}:${path}`;
  return {
    get(path) {
      if (!own(path)) return null;
      try {
        const v = JSON.parse(storage.getItem(key(path)));
        return Array.isArray(v) ? v : null;
      } catch {
        return null;
      }
    },
    set(path, docs) {
      if (!own(path)) return;
      try {
        storage.setItem(key(path), JSON.stringify(docs));
      } catch {
        /* full or blocked: carry on without a copy */
      }
    },
    clearAll() {
      this.keepOnly([]);
    },
    keepOnly(scopes) {
      try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
        keys
          .filter((k) => k && k.startsWith(PREFIX) && !scopes.some((s) => k.startsWith(`${PREFIX}${s}:`)))
          .forEach((k) => storage.removeItem(k));
      } catch {
        /* nothing to clear */
      }
    },
  };
}
