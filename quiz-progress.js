const prefix = 'challbank.audio-quiz.v1.';
const scopeKey = prefix + 'scope';
const cache = new Map();
const unsaved = new Set();

export function roundStorageKey(scope) {
  return prefix + 'round.' + scope;
}

function read(key) {
  // A failed write leaves the previous persistent value in place.
  if (unsaved.has(key)) return cache.get(key);
  try {
    const value = globalThis.localStorage.getItem(key);
    if (value === null) cache.delete(key);
    else cache.set(key, value);
    return value;
  } catch {
    return cache.get(key) ?? null;
  }
}

function write(key, value) {
  cache.set(key, value);
  try {
    globalThis.localStorage.setItem(key, value);
    unsaved.delete(key);
    return true;
  } catch {
    unsaved.add(key);
    return false;
  }
}

// A change from another tab supersedes any memory-only copy of the same scope.
globalThis.addEventListener?.('storage', event => {
  try {
    if (event.storageArea !== globalThis.localStorage) return;
  } catch {
    return;
  }
  if (event.key === null) {
    cache.clear();
    unsaved.clear();
  } else if (typeof event.key === 'string' && event.key.startsWith(prefix)) {
    unsaved.delete(event.key);
    if (typeof event.newValue === 'string') cache.set(event.key, event.newValue);
    else cache.delete(event.key);
  }
});

export function createRound(ids, review = false) {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { order, answers: [], cursor: 0, review };
}

function isValidRound(round, ids) {
  if (!round || !Array.isArray(round.order) || !Array.isArray(round.answers)) return false;
  const { order, answers, cursor, review } = round;
  if (typeof review !== 'boolean' || (review ? !order.length : order.length !== ids.length)) return false;
  const allowed = new Set(ids);
  if (new Set(order).size !== order.length || !order.every(id => typeof id === 'string' && allowed.has(id))) return false;
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > order.length) return false;
  if (answers.length < cursor || answers.length > cursor + 1 || answers.length > order.length) return false;
  return answers.every((choice, index) => choice === null
    ? index < cursor
    : Number.isInteger(choice) && choice >= 0 && choice < 4);
}

export function loadRound(scope, ids) {
  const value = read(roundStorageKey(scope));
  if (value === null) return null;
  try {
    const round = JSON.parse(value);
    return isValidRound(round, ids) ? round : null;
  } catch {
    return null;
  }
}

export function saveRound(scope, round) {
  return write(roundStorageKey(scope), JSON.stringify(round));
}

export function loadScope() {
  const value = read(scopeKey);
  const scope = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(scope) ? scope : 0;
}

export function saveScope(scope) {
  return write(scopeKey, String(scope));
}
