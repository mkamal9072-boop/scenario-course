// Signed, stateless progress tokens: the learner's unlocked stages travel
// inside the token, so the API needs no database on a free host.
import crypto from 'node:crypto';

const SECRET = process.env.COURSE_SECRET || 'dev-secret-change-me';
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(s, 'base64url');

export function signProgress(state) {
  const payload = b64u(JSON.stringify(state));
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}

export function verifyProgress(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig || '');
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const state = JSON.parse(fromB64u(payload).toString('utf8'));
    if (!state || !Array.isArray(state.unlocked)) return null;
    return state;
  } catch {
    return null;
  }
}

export function newProgress() {
  return { v: 1, unlocked: [1], scores: {}, updated: new Date().toISOString() };
}

export function unlockNext(state, stageOrder, passedOrder) {
  const next = Math.max(...state.unlocked) + 1;
  if (passedOrder >= next - 1 && stageOrder >= next && !state.unlocked.includes(stageOrder)) {
    if (stageOrder === next) state.unlocked.push(stageOrder);
  }
  return state;
}
