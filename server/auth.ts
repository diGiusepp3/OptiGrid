import { createHash, randomBytes } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { db, isInMemoryDatabase } from './db.ts';
import { createSessionToken, hashPassword, hashSessionToken, validatePassword, verifyPassword } from './auth-crypto.ts';

const SESSION_COOKIE = 'og_session';
const LOGOUT_COOKIE = 'og_logged_out';
const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const dummyPasswordHash = hashPassword(randomBytes(32).toString('hex'));

export type AuthRole = 'platform_admin' | 'tenant_user';
export type AuthIdentity = {
  userId: string;
  username: string;
  displayName: string;
  role: AuthRole;
  companyId: string | null;
  mustChangePassword: boolean;
  sessionHash: string;
};

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthIdentity;
    }
  }
}

type AuthRow = {
  id: string;
  username: string;
  display_name: string;
  role: AuthRole;
  company_id: string | null;
  must_change_password: number;
  is_active: number;
  password_hash?: string;
};

type LoginAttempt = { count: number; blockedUntil: number; windowStart: number };

export class LoginThrottle {
  private attempts = new Map<string, LoginAttempt>();

  constructor(
    private readonly maxAttempts = 8,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly blockMs = 15 * 60 * 1000
  ) {}

  isBlocked(keys: string[], now = Date.now()): boolean {
    return keys.some((key) => (this.attempts.get(key)?.blockedUntil || 0) > now);
  }

  fail(keys: string[], now = Date.now()): void {
    for (const key of keys) {
      const current = this.attempts.get(key);
      const attempt = !current || now - current.windowStart > this.windowMs
        ? { count: 0, blockedUntil: 0, windowStart: now }
        : current;
      attempt.count++;
      if (attempt.count >= this.maxAttempts) attempt.blockedUntil = now + this.blockMs;
      this.attempts.set(key, attempt);
    }
  }

  success(keys: string[]): void {
    for (const key of keys) this.attempts.delete(key);
  }
}

const loginThrottle = new LoginThrottle();
const authRouter = express.Router();

function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => Promise.resolve(handler(req, res, next)).catch(next);
}

function readCookie(req: Request, name: string): string | null {
  const prefix = `${name}=`;
  const item = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!item) return null;
  try { return decodeURIComponent(item.slice(prefix.length)); } catch { return null; }
}

export function requestOriginIsSame(req: Pick<Request, 'get'>): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https' || process.env.NODE_ENV === 'production';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  // Session authorization also protects authenticated non-API pages such as /preview.
  // Remove the previous API-only cookie scope so an older token cannot shadow this one.
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    path: '/api',
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    path: '/',
    maxAge: SESSION_LIFETIME_MS,
  });
}

function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    path: '/api',
  });
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: https,
    sameSite: https ? 'none' : 'lax',
    path: '/',
  });
}

async function sessionForToken(token: string | null): Promise<AuthIdentity | null> {
  if (!token || token.length > 128) return null;
  const sessionHash = hashSessionToken(token);
  const row = await db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role, u.company_id, u.must_change_password, u.is_active
    FROM auth_sessions s
    JOIN auth_users u ON u.id = s.user_id
    WHERE s.session_hash = ? AND s.expires_at > UTC_TIMESTAMP(3) AND u.is_active = 1
  `).get<AuthRow>(sessionHash);
  if (!row) return null;
  return {
    userId: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    companyId: row.company_id,
    mustChangePassword: Boolean(row.must_change_password),
    sessionHash,
  };
}

function originGuard(req: Request, res: Response): boolean {
  if (requestOriginIsSame(req)) return true;
  res.status(403).json({ error: 'Aanvraag moet van dezelfde website komen.' });
  return false;
}

function safeUser(identity: AuthIdentity) {
  return {
    id: identity.userId,
    username: identity.username,
    display_name: identity.displayName,
    role: identity.role,
    company_id: identity.companyId,
    must_change_password: identity.mustChangePassword,
  };
}

async function authResponse(identity: AuthIdentity | null) {
  if (!identity) return { user: null, company: null };
  const company = identity.companyId
    ? await db.prepare(`
        SELECT id, name, sector, max_indoor_units, is_demo, timezone, onboarding_completed, onboarding_step,
          contact_email, tenant_slug, status, created_at
        FROM companies WHERE id = ?
      `).get(identity.companyId)
    : null;
  return { user: safeUser(identity), company };
}

async function createSession(userId: string): Promise<{ token: string; sessionHash: string }> {
  const token = createSessionToken();
  const sessionHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS).toISOString().slice(0, 23).replace('T', ' ');
  await db.prepare('INSERT INTO auth_sessions (session_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sessionHash, userId, expiresAt);
  return { token, sessionHash };
}

function loginThrottleKeys(ip: string, username: string): string[] {
  return [`ip:${ip}`, `username:${username.toLowerCase()}`];
}

authRouter.post('/login', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!originGuard(req, res)) return;
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 64) : '';
  const password = typeof req.body?.password === 'string' && req.body.password.length <= 128 ? req.body.password : '';
  const keys = loginThrottleKeys(req.ip || req.socket.remoteAddress || 'unknown', username || 'unknown');
  if (loginThrottle.isBlocked(keys)) return res.status(429).json({ error: 'Te veel mislukte aanmeldingen. Probeer later opnieuw.' });

  const row = username
    ? await db.prepare(`SELECT id, username, display_name, role, company_id, password_hash, must_change_password, is_active
        FROM auth_users WHERE username = ?`).get<AuthRow>(username)
    : undefined;
  const passwordHash = row?.password_hash || await dummyPasswordHash;
  const valid = await verifyPassword(password, passwordHash);
  if (!row || !row.is_active || !valid) {
    loginThrottle.fail(keys);
    return res.status(401).json({ error: 'Gebruikersnaam of wachtwoord is onjuist.' });
  }

  loginThrottle.success(keys);
  const { token } = await createSession(row.id);
  setSessionCookie(req, res, token);
  res.clearCookie(LOGOUT_COOKIE, { path: '/api' });
  const identity: AuthIdentity = {
    userId: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    companyId: row.company_id,
    mustChangePassword: Boolean(row.must_change_password),
    sessionHash: '',
  };
  res.json(await authResponse(identity));
}));

authRouter.get('/session', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sessionToken = readCookie(req, SESSION_COOKIE);
  let identity = await sessionForToken(sessionToken);
  if (identity && sessionToken) {
    const https = isHttpsRequest(req);
    // Upgrade existing API-scoped sessions without forcing a fresh login.
    res.cookie(SESSION_COOKIE, sessionToken, {
      httpOnly: true,
      secure: https,
      sameSite: https ? 'none' : 'lax',
      path: '/',
      maxAge: SESSION_LIFETIME_MS,
    });
  }
  if (!identity && readCookie(req, SESSION_COOKIE)) clearSessionCookie(req, res);
  if (!identity && isInMemoryDatabase() && readCookie(req, LOGOUT_COOKIE) !== '1') {
    const previewUser = await db.prepare(
      `SELECT id, username, display_name, role, company_id, must_change_password, is_active
       FROM auth_users WHERE username = 'fourthgrid' AND is_active = 1 LIMIT 1`
    ).get<AuthRow>();
    if (previewUser) {
      const { token, sessionHash } = await createSession(previewUser.id);
      setSessionCookie(req, res, token);
      identity = {
        userId: previewUser.id,
        username: previewUser.username,
        displayName: previewUser.display_name,
        role: previewUser.role,
        companyId: previewUser.company_id,
        mustChangePassword: Boolean(previewUser.must_change_password),
        sessionHash,
      };
    }
  }
  res.json(await authResponse(identity));
}));

authRouter.post('/logout', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!originGuard(req, res)) return;
  const identity = await sessionForToken(readCookie(req, SESSION_COOKIE));
  if (identity) await db.prepare('DELETE FROM auth_sessions WHERE session_hash = ?').run(identity.sessionHash);
  clearSessionCookie(req, res);
  if (isInMemoryDatabase()) {
    const https = isHttpsRequest(req);
    res.cookie(LOGOUT_COOKIE, '1', { httpOnly: true, secure: https, sameSite: https ? 'none' : 'lax', path: '/api', maxAge: SESSION_LIFETIME_MS });
  }
  res.json({ ok: true });
}));

export function requireSession(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  sessionForToken(readCookie(req, SESSION_COOKIE)).then((identity) => {
    if (!identity) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Meld je aan om verder te gaan.', code: 'AUTH_REQUIRED' });
      return;
    }
    req.authUser = identity;
    next();
  }).catch(next);
}

authRouter.use(requireSession);
authRouter.post('/change-password', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!originGuard(req, res)) return;
  const identity = req.authUser!;
  const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const newPassword = req.body?.new_password;
  const validationError = validatePassword(newPassword);
  if (validationError) return res.status(400).json({ error: validationError });
  const user = await db.prepare('SELECT password_hash FROM auth_users WHERE id = ? AND is_active = 1').get<{ password_hash: string }>(identity.userId);
  if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
    return res.status(400).json({ error: 'Huidig wachtwoord is onjuist.' });
  }
  if (currentPassword === newPassword) return res.status(400).json({ error: 'Kies een ander wachtwoord.' });

  const nextHash = await hashPassword(newPassword as string);
  await db.prepare('UPDATE auth_users SET password_hash = ?, must_change_password = 0, updated_at = UTC_TIMESTAMP(3) WHERE id = ?')
    .run(nextHash, identity.userId);
  await db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(identity.userId);
  const { token } = await createSession(identity.userId);
  setSessionCookie(req, res, token);
  const updatedIdentity = { ...identity, mustChangePassword: false };
  res.json(await authResponse(updatedIdentity));
}));

export const authRoutes = authRouter;

export function requirePasswordChangeComplete(req: Request, res: Response, next: NextFunction): void {
  if (req.authUser?.mustChangePassword) {
    res.status(403).json({ error: 'Wijzig eerst je wachtwoord.', code: 'PASSWORD_CHANGE_REQUIRED' });
    return;
  }
  next();
}

export function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !requestOriginIsSame(req)) {
    res.status(403).json({ error: 'Aanvraag moet van dezelfde website komen.' });
    return;
  }
  next();
}
