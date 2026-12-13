// A stand-in for the bot's Redis database (bot/store.mjs) in the tests: the few commands the store uses, on plain
// Maps and Sets

export function fakeRedis() {
  const db = new Map();
  const hash = k => db.get(k) ?? db.set(k, new Map()).get(k);
  const set = k => db.get(k) ?? db.set(k, new Set()).get(k);
  const run = ([cmd, k, ...a]) => ({
    GET: () => db.get(k) ?? null,
    SET: () => (db.set(k, a[0]), "OK"),
    DEL: () => +db.delete(k),
    HSET: () => { for (let i = 0; i < a.length; i += 2) hash(k).set(a[i], a[i + 1]); return a.length / 2; },
    HDEL: () => +hash(k).delete(a[0]),
    HGETALL: () => [...(db.get(k) ?? new Map())].flat(),
    SADD: () => (set(k).add(a[0]), 1),
    SREM: () => +set(k).delete(a[0]),
    SMEMBERS: () => [...(db.get(k) ?? [])],
  })[cmd]();
  return async command => run(command);
}
