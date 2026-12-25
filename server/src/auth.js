// Accounts and sessions (spec 2.2).
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { fail, newId, text } from './util.js';

const scryptAsync = promisify(scrypt);
const IDLE_MS = 30 * 60000;
const MAX_MS = 8 * 3600000;
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60000;
export const MAX_USERS = 50;
export const ROLES = ['engineer', 'maintainer'];

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const given = await scryptAsync(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(given, Buffer.from(key, 'hex'));
}

const hashToken = (t) => createHash('sha256').update(t).digest('hex');
export const publicUser = (u) => ({ id: u.id, username: u.username, roles: u.roles, disabled: !!u.disabled });

const goodPassword = (p) => {
  if (typeof p !== 'string' || p.length < 10 || p.length > 200) fail(400, 'The password must be 10 to 200 characters.');
  return p;
};

export function createAuth({ store, now }) {
  const attempts = new Map(); // ip -> [times], for the login rate limit

  async function createUser({ username, password, roles }) {
    const name = text(username, 'Username', { max: 60, min: 2 }).toLowerCase();
    goodPassword(password);
    if (!Array.isArray(roles) || !roles.length || roles.some((r) => !ROLES.includes(r))) fail(400, 'Choose a role.');
    const users = await store.list('users');
    if (users.length >= MAX_USERS) fail(400, `At most ${MAX_USERS} users.`);
    if (users.some((u) => u.username === name)) fail(400, 'That username is taken.');
    const user = { id: newId(), username: name, roles, password: await hashPassword(password), failed: 0, lockedUntil: 0 };
    await store.put('users', user);
    return publicUser(user);
  }

  async function login({ username, password }, ip) {
    const recent = (attempts.get(ip) || []).filter((t) => now() - t < 60000);
    if (recent.length >= 20) fail(429, 'Too many login attempts. Wait a minute.');
    attempts.set(ip, [...recent, now()]);
    const [user] = await store.list('users', { username: String(username || '').trim().toLowerCase() });
    const wrong = 'Wrong username or password.';
    if (!user || user.disabled || typeof password !== 'string' || password.length > 200) fail(401, wrong);
    if (user.lockedUntil > now()) fail(423, 'This account is locked. Try again in 15 minutes.');
    if (!(await checkPassword(password, user.password))) {
      user.failed += 1;
      if (user.failed >= LOCK_AFTER) { user.lockedUntil = now() + LOCK_MS; user.failed = 0; }
      await store.put('users', user);
      fail(401, wrong);
    }
    user.failed = 0;
    user.lockedUntil = 0;
    await store.put('users', user);
    const token = randomBytes(32).toString('hex');
    await store.put('sessions', { id: hashToken(token), userId: user.id, createdAt: now(), seenAt: now() });
    return { token, user: publicUser(user) };
  }

  async function userFor(token) {
    if (!token) return null;
    const session = await store.get('sessions', hashToken(token));
    if (!session) return null;
    if (now() - session.seenAt > IDLE_MS || now() - session.createdAt > MAX_MS) {
      await store.remove('sessions', session.id);
      return null;
    }
    const user = await store.get('users', session.userId);
    if (!user || user.disabled) return null;
    if (now() - session.seenAt > 30000) await store.put('sessions', { ...session, seenAt: now() });
    return publicUser(user);
  }

  const logout = async (token) => token && store.remove('sessions', hashToken(token));

  async function resetPassword(userId, password) {
    const user = await store.get('users', userId);
    if (!user) fail(404, 'No such user.');
    await store.put('users', { ...user, password: await hashPassword(goodPassword(password)), failed: 0, lockedUntil: 0 });
    for (const s of await store.list('sessions', { userId })) await store.remove('sessions', s.id);
  }

  return { createUser, login, logout, userFor, resetPassword };
}
