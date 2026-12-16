import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { createClient, type SupabaseClient, type User as SupabaseUser } from '@supabase/supabase-js';
import { ensureUuid, isValidUuid } from '../utils/uuid.ts';

const isVercel = Boolean(process.env.VERCEL);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'pitchpilot-store.json');

const LOCAL_COOKIE_NAME = 'pp_session';
const SB_ACCESS_COOKIE = 'pp_sb_access';
const SB_REFRESH_COOKIE = 'pp_sb_refresh';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: string;
  company: string;
  bio: string;
  passwordHash: string;
  emailVerified: boolean;
  verificationToken: string | null;
  resetToken: string | null;
  resetExpires: number | null;
  createdAt: string;
}

interface StoreData {
  users: StoredUser[];
  projects: any[];
  activities: Record<string, any[]>;
}

function cleanEnvValue(raw: string | undefined, keyName?: string): string {
  if (!raw) return '';
  let val = raw.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (val.startsWith('export ')) {
    val = val.slice('export '.length).trim();
  }
  if (keyName) {
    const eqMatch = val.match(new RegExp(`^${keyName}\\s*=\\s*(.+)$`));
    if (eqMatch) {
      val = eqMatch[1].trim();
    }
  }
  val = val.replace(/^["'`<]+|["'`>,;]+$/g, '').trim();
  if (
    !val ||
    val === 'undefined' ||
    val === 'null' ||
    val.startsWith('MY_') ||
    val.startsWith('YOUR_') ||
    val.includes('YOUR_PROJECT_ID') ||
    val.includes('YOUR_SUPABASE_ANON_KEY')
  ) {
    return '';
  }
  return val;
}

function normalizeSupabaseUrl(raw: string | undefined, keyName?: string): string {
  let val = cleanEnvValue(raw, keyName).replace(/\s+/g, '');
  if (!val) return '';
  val = val.replace(/^https?:\/(?!\/)/i, (m) => `${m}/`);
  const embeddedUrl = val.match(/https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[^\s"'`<>]*)?/i);
  if (embeddedUrl && !/^https?:\/\//i.test(val)) {
    val = embeddedUrl[0];
  }
  if (/^[a-z0-9]{15,30}$/i.test(val)) {
    val = `https://${val}.supabase.co`;
  } else if (!/^https?:\/\//i.test(val) && val.includes('.')) {
    val = `https://${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    const dashMatch = parsed.pathname.match(/^\/dashboard\/project\/([a-z0-9]{15,30})/i);
    if (parsed.hostname === 'supabase.com' && dashMatch) {
      return `https://${dashMatch[1]}.supabase.co`;
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

function normalizeSupabaseKey(raw: string | undefined, keyName?: string): string {
  const val = cleanEnvValue(raw, keyName);
  // Accepts both Supabase sb_publishable_* keys and legacy JWT anon keys (do not require JWT format)
  if (!val || val.length < 10) return '';
  return val;
}

function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url =
    normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL') ||
    normalizeSupabaseUrl(process.env.SUPABASE_URL, 'SUPABASE_URL');
  const anonKey =
    normalizeSupabaseKey(process.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY') ||
    normalizeSupabaseKey(process.env.SUPABASE_ANON_KEY, 'SUPABASE_ANON_KEY');

  if (!url || !anonKey) {
    return null;
  }
  return { url, anonKey };
}

function createAnonSupabase(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function createAuthedSupabase(accessToken: string): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  return createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

async function supabaseUpdateAuthedUser(
  accessToken: string,
  payload: { password?: string; data?: Record<string, string> }
): Promise<{ user: SupabaseUser | null; error: string | null }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { user: null, error: 'Supabase authentication is not configured.' };
  try {
    const resp = await fetch(`${cfg.url}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const body = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        user: null,
        error: String(body?.msg || body?.error_description || body?.message || 'Failed to update user account.'),
      };
    }
    return { user: body as SupabaseUser, error: null };
  } catch {
    return { user: null, error: 'Unable to reach Supabase authentication service.' };
  }
}

async function supabaseSignOutAuthedUser(accessToken: string): Promise<void> {
  const cfg = getSupabaseConfig();
  if (!cfg) return;
  await fetch(`${cfg.url}/auth/v1/logout`, {
    method: 'POST',
    headers: {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  }).catch(() => null);
}

function resolveAppUrl(req: Request): string {
  const envUrlRaw = cleanEnvValue(process.env.APP_URL);
  if (envUrlRaw) {
    const normalized = /^https?:\/\//i.test(envUrlRaw) ? envUrlRaw : `https://${envUrlRaw}`;
    try {
      return new URL(normalized).origin;
    } catch {
      // ignore malformed APP_URL and fall back to request headers
    }
  }
  const origin = req.headers.origin;
  if (origin && origin.startsWith('http')) {
    return origin.replace(/\/+$/, '');
  }
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (host) {
    const proto = (req.headers['x-forwarded-proto'] as string) || (req.secure ? 'https' : 'http');
    return `${proto}://${host.split(',')[0].trim()}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return 'http://localhost:3000';
}

function mapSupabaseUser(u: SupabaseUser, profileRow?: any) {
  const meta = u.user_metadata || {};
  return {
    id: u.id,
    name: String(profileRow?.name || meta.name || u.email?.split('@')[0] || 'Founder'),
    email: u.email || '',
    role: String(profileRow?.role || meta.role || 'Startup Founder'),
    company: String(profileRow?.company || meta.company || ''),
    bio: String(profileRow?.bio || meta.bio || ''),
    emailVerified: Boolean(u.email_confirmed_at),
    authProvider: 'supabase' as const,
    createdAt: u.created_at || new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Local File Fallback Helpers (for local dev when Supabase is not configured)
// ---------------------------------------------------------------------------
function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const empty: StoreData = { users: [], projects: [], activities: {} };
    fs.writeFileSync(STORE_PATH, JSON.stringify(empty, null, 2), 'utf8');
    return empty;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      activities: parsed.activities && typeof parsed.activities === 'object' ? parsed.activities : {},
    };
  } catch {
    return { users: [], projects: [], activities: {} };
  }
}

function writeStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signSessionToken(userId: string): string {
  const payload = JSON.stringify({
    uid: userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  return `${b64}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(b64).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return String(parsed.uid);
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}

function buildCookieString(req: Request, name: string, value: string, maxAgeSeconds: number): string {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || isVercel;
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

function setSupabaseCookies(req: Request, res: Response, accessToken: string, refreshToken: string): void {
  res.setHeader('Set-Cookie', [
    buildCookieString(req, SB_ACCESS_COOKIE, accessToken, 60 * 60 * 24),
    buildCookieString(req, SB_REFRESH_COOKIE, refreshToken, 60 * 60 * 24 * 30),
  ]);
}

function clearAuthCookies(req: Request, res: Response): void {
  res.setHeader('Set-Cookie', [
    buildCookieString(req, LOCAL_COOKIE_NAME, '', 0),
    buildCookieString(req, SB_ACCESS_COOKIE, '', 0),
    buildCookieString(req, SB_REFRESH_COOKIE, '', 0),
  ]);
}

function sanitizeLocalUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    company: u.company,
    bio: u.bio,
    emailVerified: u.emailVerified,
    authProvider: 'local' as const,
    createdAt: u.createdAt,
  };
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }
  return null;
}

function isMissingSchemaError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === 'PGRST204' ||
    msg.includes('Could not find the table') ||
    msg.includes('Could not find the') ||
    msg.includes('schema cache') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

function formatSupabaseDbError(err: any): { status: number; code: string; error: string } {
  const code = String(err?.code || '');
  const msg = String(err?.message || 'Unknown database error');

  if (isMissingSchemaError(err)) {
    return {
      status: 503,
      code: 'SCHEMA_MISSING',
      error: `Database schema update required (${msg}). Run supabase_migration.sql in your Supabase SQL Editor and retry.`,
    };
  }
  if (code === '22P02') {
    return {
      status: 400,
      code: 'INVALID_ID_FORMAT',
      error: `Invalid UUID or column datatype (${msg}). Run supabase_migration.sql and retry.`,
    };
  }
  if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
    return {
      status: 403,
      code: 'RLS_DENIED',
      error: `Row Level Security blocked this operation (${msg}). Ensure you are signed in with your account and run supabase_migration.sql.`,
    };
  }
  if (code === '23502') {
    return {
      status: 400,
      code: 'NOT_NULL_VIOLATION',
      error: `Missing required database column value (${msg}). Run supabase_migration.sql to add defaults.`,
    };
  }
  if (code === '23503') {
    return {
      status: 400,
      code: 'FOREIGN_KEY_VIOLATION',
      error: `Database relationship constraint failed (${msg}). Please sign out and sign back in.`,
    };
  }
  return {
    status: 400,
    code: code || 'DB_ERROR',
    error: `Supabase database error${code ? ` (${code})` : ''}: ${msg}`,
  };
}

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  supabaseUser?: SupabaseUser;
  supabaseClient?: SupabaseClient;
  accessToken?: string;
}

function verifyMutationCsrf(req: Request, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const xrw = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = ((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(',')[0].trim();
    let originMatches = false;
    if (origin && host) {
      try {
        originMatches = new URL(origin).host === host;
      } catch {
        originMatches = false;
      }
    }
    if (xrw !== 'PitchPilot' && !originMatches) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
  }
  next();
}

async function resolveSupabaseAuth(
  req: Request,
  res: Response
): Promise<{ user: SupabaseUser; client: SupabaseClient; token: string } | null> {
  const anon = createAnonSupabase();
  if (!anon) return null;

  const cookies = parseCookies(req);
  let token = extractBearerToken(req) || cookies[SB_ACCESS_COOKIE] || '';
  const refresh = cookies[SB_REFRESH_COOKIE] || '';

  if (token) {
    const { data, error } = await anon.auth.getUser(token);
    if (!error && data.user) {
      const authedClient = createAuthedSupabase(token);
      if (authedClient) {
        return { user: data.user, client: authedClient, token };
      }
    }
  }

  if (refresh) {
    const { data, error } = await anon.auth.refreshSession({ refresh_token: refresh });
    if (!error && data.session && data.user) {
      setSupabaseCookies(req, res, data.session.access_token, data.session.refresh_token);
      const authedClient = createAuthedSupabase(data.session.access_token);
      if (authedClient) {
        return { user: data.user, client: authedClient, token: data.session.access_token };
      }
    }
  }

  return null;
}

async function requireSession(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const supabaseCfg = getSupabaseConfig();
  if (supabaseCfg) {
    const resolved = await resolveSupabaseAuth(req, res);
    if (!resolved) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.supabaseUser = resolved.user;
    req.supabaseClient = resolved.client;
    req.accessToken = resolved.token;
    next();
    return;
  }

  if (isVercel) {
    res.status(503).json({
      error:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel environment variables.',
    });
    return;
  }

  const cookies = parseCookies(req);
  const token = cookies[LOCAL_COOKIE_NAME];
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const uid = verifySessionToken(token);
  if (!uid) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  const store = ensureStore();
  const user = store.users.find((u) => u.id === uid);
  if (!user) {
    res.status(401).json({ error: 'User account not found' });
    return;
  }
  req.authUser = user;
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const key = cleanEnvValue(process.env.GEMINI_API_KEY);
  if (!key || key.length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function createApiApp() {
  const app = express();
  app.set('trust proxy', 1);
  const jsonParser = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (
      req.body !== undefined &&
      req.body !== null &&
      typeof req.body === 'object' &&
      !Buffer.isBuffer(req.body)
    ) {
      (req as Request & { _body?: boolean })._body = true;
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  // Safe Healthcheck (reports env variable presence without exposing secret values)
  app.get('/api/health', (_req, res) => {
    const resolvedUrl =
      normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL') ||
      normalizeSupabaseUrl(process.env.SUPABASE_URL, 'SUPABASE_URL');
    const resolvedKey =
      normalizeSupabaseKey(process.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY') ||
      normalizeSupabaseKey(process.env.SUPABASE_ANON_KEY, 'SUPABASE_ANON_KEY');
    const cfg = resolvedUrl && resolvedKey ? { url: resolvedUrl, anonKey: resolvedKey } : null;
    const hasViteUrl = Boolean(cleanEnvValue(process.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL'));
    const hasViteAnonKey = Boolean(cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY'));
    const hasLegacyUrl = Boolean(cleanEnvValue(process.env.SUPABASE_URL, 'SUPABASE_URL'));
    const hasLegacyKey = Boolean(cleanEnvValue(process.env.SUPABASE_ANON_KEY, 'SUPABASE_ANON_KEY'));
    const hasAppUrl = Boolean(cleanEnvValue(process.env.APP_URL, 'APP_URL'));
    const hasGemini = Boolean(getGeminiClient());

    const rawUrlClean =
      cleanEnvValue(process.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL') ||
      cleanEnvValue(process.env.SUPABASE_URL, 'SUPABASE_URL');
    let supabaseUrlStatus: 'ok' | 'missing' | 'non_http_protocol' | 'invalid_url' = 'ok';
    if (resolvedUrl) {
      supabaseUrlStatus = 'ok';
    } else if (!rawUrlClean) {
      supabaseUrlStatus = 'missing';
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrlClean) && !/^https?:\/\//i.test(rawUrlClean)) {
      supabaseUrlStatus = 'non_http_protocol';
    } else {
      supabaseUrlStatus = 'invalid_url';
    }

    res.json({
      status: 'ok',
      service: 'PitchPilot AI',
      runtime: isVercel ? 'vercel-serverless' : 'node-express',
      supabaseConfigured: Boolean(cfg),
      authMode: cfg ? 'supabase' : isVercel ? 'unconfigured' : 'local',
      env: {
        VITE_SUPABASE_URL: hasViteUrl,
        VITE_SUPABASE_ANON_KEY: hasViteAnonKey,
        APP_URL: hasAppUrl,
        GEMINI_API_KEY: hasGemini,
        supabaseUrlPresent: hasViteUrl || hasLegacyUrl,
        supabaseAnonKeyPresent: hasViteAnonKey || hasLegacyKey,
        supabaseUrlValid: Boolean(resolvedUrl),
        supabaseUrlStatus,
        supabaseKeyValid: Boolean(resolvedKey),
        supabaseKeyFormat: !resolvedKey
          ? 'missing'
          : resolvedKey.startsWith('sb_publishable_')
            ? 'sb_publishable'
            : resolvedKey.startsWith('eyJ')
              ? 'legacy_jwt'
              : 'custom',
      },
    });
  });

  // -------------------------------------------------------------------------
  // AI & Environment Status Route (Always returns 200 even without Gemini key)
  // -------------------------------------------------------------------------
  app.get('/api/ai/status', (req, res) => {
    const supabaseConfigured = Boolean(getSupabaseConfig());
    res.json({
      geminiConfigured: Boolean(getGeminiClient()),
      supabaseConfigured,
      authMode: supabaseConfigured ? 'supabase' : isVercel ? 'unconfigured' : 'local',
      appUrl: resolveAppUrl(req),
    });
  });

  // -------------------------------------------------------------------------
  // Auth Routes (Supabase Auth when configured, local dev store otherwise)
  // -------------------------------------------------------------------------
  app.post('/api/auth/register', verifyMutationCsrf, async (req, res) => {
    const { name, email, password, role, company } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const anon = createAnonSupabase();
    if (anon) {
      try {
        const redirectTo = resolveAppUrl(req);
        const { data, error } = await anon.auth.signUp({
          email: cleanEmail,
          password: cleanPassword,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              name: cleanName,
              role: String(role || 'Startup Founder').trim().slice(0, 60),
              company: String(company || '').trim().slice(0, 80),
            },
          },
        });

        if (error) {
          res.status(400).json({ error: error.message });
          return;
        }
        if (!data.user) {
          res.status(400).json({ error: 'Registration did not return a user account.' });
          return;
        }
        if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
          return;
        }

        if (data.session) {
          setSupabaseCookies(req, res, data.session.access_token, data.session.refresh_token);
          const authed = createAuthedSupabase(data.session.access_token);
          if (authed) {
            await authed.from('profiles').upsert({
              id: data.user.id,
              name: cleanName,
              email: cleanEmail,
              role: String(role || 'Startup Founder').trim().slice(0, 60),
              company: String(company || '').trim().slice(0, 80),
              bio: '',
            });
          }
        }

        res.status(201).json({
          user: mapSupabaseUser(data.user),
          session: data.session
            ? {
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token,
              }
            : null,
          requiresEmailVerification: !data.session,
        });
        return;
      } catch (err) {
        console.error('Supabase registration error:', err);
        res.status(502).json({ error: 'Unable to reach Supabase authentication service.' });
        return;
      }
    }

    if (isVercel) {
      res.status(503).json({
        error:
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel environment variables, or use Demo Mode.',
      });
      return;
    }

    const store = ensureStore();
    if (store.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const verificationToken = crypto.randomBytes(16).toString('hex');
    const newUser: StoredUser = {
      id: `usr_${crypto.randomUUID()}`,
      name: cleanName,
      email: cleanEmail,
      role: String(role || 'Startup Founder').trim().slice(0, 60),
      company: String(company || '').trim().slice(0, 80),
      bio: '',
      passwordHash: hashPassword(cleanPassword),
      emailVerified: false,
      verificationToken,
      resetToken: null,
      resetExpires: null,
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    store.activities[newUser.id] = [];
    writeStore(store);

    const token = signSessionToken(newUser.id);
    res.setHeader('Set-Cookie', buildCookieString(req, LOCAL_COOKIE_NAME, token, 7 * 24 * 60 * 60));

    res.status(201).json({
      user: sanitizeLocalUser(newUser),
      verificationCode: verificationToken,
    });
  });

  app.post('/api/auth/login', verifyMutationCsrf, async (req, res) => {
    const { email, password } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const anon = createAnonSupabase();
    if (anon) {
      try {
        const { data, error } = await anon.auth.signInWithPassword({
          email: cleanEmail,
          password: cleanPassword,
        });
        if (error || !data.user || !data.session) {
          res.status(401).json({ error: error?.message || 'Invalid email or password.' });
          return;
        }

        setSupabaseCookies(req, res, data.session.access_token, data.session.refresh_token);

        let profileRow: any = null;
        const authed = createAuthedSupabase(data.session.access_token);
        if (authed) {
          const profRes = await authed
            .from('profiles')
            .select('*')
            .eq('id', data.user.id)
            .maybeSingle();
          if (!profRes.error && profRes.data) {
            profileRow = profRes.data;
          } else if (!profRes.error && !profRes.data) {
            const meta = data.user.user_metadata || {};
            const seedProfile = {
              id: data.user.id,
              name: String(meta.name || data.user.email?.split('@')[0] || 'Founder'),
              email: data.user.email || cleanEmail,
              role: String(meta.role || 'Startup Founder'),
              company: String(meta.company || ''),
              bio: String(meta.bio || ''),
            };
            const upsertRes = await authed.from('profiles').upsert(seedProfile).select('*').maybeSingle();
            if (!upsertRes.error && upsertRes.data) {
              profileRow = upsertRes.data;
            }
          }
        }

        res.json({
          user: mapSupabaseUser(data.user, profileRow),
          session: {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          },
        });
        return;
      } catch (err) {
        console.error('Supabase login error:', err);
        res.status(502).json({ error: 'Unable to reach Supabase authentication service.' });
        return;
      }
    }

    if (isVercel) {
      res.status(503).json({
        error:
          'Supabase authentication is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel environment variables, or use Demo Mode.',
      });
      return;
    }

    const store = ensureStore();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken(user.id);
    res.setHeader('Set-Cookie', buildCookieString(req, LOCAL_COOKIE_NAME, token, 7 * 24 * 60 * 60));
    res.json({ user: sanitizeLocalUser(user) });
  });

  app.post('/api/auth/logout', verifyMutationCsrf, async (req, res) => {
    const cookies = parseCookies(req);
    const token = extractBearerToken(req) || cookies[SB_ACCESS_COOKIE] || '';
    if (token && getSupabaseConfig()) {
      await supabaseSignOutAuthedUser(token);
    }
    clearAuthCookies(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req: AuthedRequest, res) => {
    const supabaseCfg = getSupabaseConfig();
    if (supabaseCfg) {
      const resolved = await resolveSupabaseAuth(req, res).catch(() => null);
      if (!resolved) {
        res.json({ user: null, supabaseConfigured: true });
        return;
      }
      const profRes = await resolved.client
        .from('profiles')
        .select('*')
        .eq('id', resolved.user.id)
        .maybeSingle();
      let profileRow = !profRes.error ? profRes.data : null;
      if (!profRes.error && !profileRow) {
        const meta = resolved.user.user_metadata || {};
        const seedProfile = {
          id: resolved.user.id,
          name: String(meta.name || resolved.user.email?.split('@')[0] || 'Founder'),
          email: resolved.user.email || '',
          role: String(meta.role || 'Startup Founder'),
          company: String(meta.company || ''),
          bio: String(meta.bio || ''),
        };
        const upsertRes = await resolved.client.from('profiles').upsert(seedProfile).select('*').maybeSingle();
        if (!upsertRes.error && upsertRes.data) {
          profileRow = upsertRes.data;
        }
      }
      res.json({
        user: mapSupabaseUser(resolved.user, profileRow),
        supabaseConfigured: true,
      });
      return;
    }

    if (isVercel) {
      res.json({ user: null, supabaseConfigured: false });
      return;
    }

    const cookies = parseCookies(req);
    const token = cookies[LOCAL_COOKIE_NAME];
    if (!token) {
      res.json({ user: null, supabaseConfigured: false });
      return;
    }
    const uid = verifySessionToken(token);
    if (!uid) {
      res.json({ user: null, supabaseConfigured: false });
      return;
    }
    const store = ensureStore();
    const user = store.users.find((u) => u.id === uid);
    res.json({ user: user ? sanitizeLocalUser(user) : null, supabaseConfigured: false });
  });

  app.post('/api/auth/verify-email', verifyMutationCsrf, requireSession, async (req: AuthedRequest, res) => {
    if (req.supabaseUser && req.supabaseClient) {
      const { data, error } = await req.supabaseClient.auth.getUser(req.accessToken);
      if (error || !data.user) {
        res.status(401).json({ error: 'Session expired. Please sign in again.' });
        return;
      }
      if (!data.user.email_confirmed_at && data.user.email) {
        await req.supabaseClient.auth.resend({
          type: 'signup',
          email: data.user.email,
          options: { emailRedirectTo: resolveAppUrl(req) },
        });
      }
      res.json({
        user: mapSupabaseUser(data.user),
        verificationEmailSent: !data.user.email_confirmed_at,
      });
      return;
    }

    const store = ensureStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { code } = req.body ?? {};
    if (code && user.verificationToken && code !== user.verificationToken) {
      res.status(400).json({ error: 'Verification code does not match.' });
      return;
    }
    user.emailVerified = true;
    user.verificationToken = null;
    writeStore(store);
    res.json({ user: sanitizeLocalUser(user) });
  });

  app.post('/api/auth/forgot-password', verifyMutationCsrf, async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const anon = createAnonSupabase();
    if (anon) {
      const redirectTo = resolveAppUrl(req);
      const { error } = await anon.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({
        ok: true,
        mode: 'supabase_email',
        message: 'Password reset link sent to your email inbox via Supabase.',
      });
      return;
    }

    if (isVercel) {
      res.status(503).json({
        error: 'Supabase authentication is not configured on this deployment.',
      });
      return;
    }

    const store = ensureStore();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (!user) {
      res.json({ ok: true, message: 'If that email exists, a reset code has been generated.' });
      return;
    }
    const resetCode = crypto.randomInt(100000, 999999).toString();
    user.resetToken = resetCode;
    user.resetExpires = Date.now() + 15 * 60 * 1000;
    writeStore(store);
    res.json({
      ok: true,
      mode: 'local_code',
      message: 'Reset code generated. Use it below to set a new password.',
      previewResetCode: resetCode,
    });
  });

  app.post('/api/auth/reset-password', verifyMutationCsrf, async (req, res) => {
    const { email, code, newPassword } = req.body ?? {};
    const cleanPassword = String(newPassword || '');
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const supabaseCfg = getSupabaseConfig();
    if (supabaseCfg) {
      const resolved = await resolveSupabaseAuth(req, res);
      if (!resolved) {
        res.status(401).json({ error: 'Open the password recovery link from your email first.' });
        return;
      }
      const { error } = await supabaseUpdateAuthedUser(resolved.token, { password: cleanPassword });
      if (error) {
        res.status(400).json({ error });
        return;
      }
      res.json({ ok: true });
      return;
    }

    if (isVercel) {
      res.status(503).json({ error: 'Supabase authentication is not configured on this deployment.' });
      return;
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const store = ensureStore();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (
      !user ||
      !user.resetToken ||
      user.resetToken !== String(code || '').trim() ||
      !user.resetExpires ||
      user.resetExpires < Date.now()
    ) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }
    user.passwordHash = hashPassword(cleanPassword);
    user.resetToken = null;
    user.resetExpires = null;
    writeStore(store);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', verifyMutationCsrf, requireSession, async (req: AuthedRequest, res) => {
    const { name, role, company, bio } = req.body ?? {};
    const cleanName = typeof name === 'string' && name.trim().length >= 2 ? name.trim().slice(0, 80) : undefined;
    const cleanRole = typeof role === 'string' ? role.trim().slice(0, 60) : undefined;
    const cleanCompany = typeof company === 'string' ? company.trim().slice(0, 80) : undefined;
    const cleanBio = typeof bio === 'string' ? bio.trim().slice(0, 300) : undefined;

    if (req.supabaseUser && req.supabaseClient && req.accessToken) {
      const updates: Record<string, string> = {};
      if (cleanName !== undefined) updates.name = cleanName;
      if (cleanRole !== undefined) updates.role = cleanRole;
      if (cleanCompany !== undefined) updates.company = cleanCompany;
      if (cleanBio !== undefined) updates.bio = cleanBio;

      const { user: updatedUser, error } = await supabaseUpdateAuthedUser(req.accessToken, { data: updates });
      if (error || !updatedUser) {
        res.status(400).json({ error: error || 'Failed to update profile.' });
        return;
      }

      const profilePayload = {
        id: updatedUser.id,
        name: cleanName || String(updatedUser.user_metadata?.name || 'Founder'),
        email: updatedUser.email || '',
        role: cleanRole ?? String(updatedUser.user_metadata?.role || 'Startup Founder'),
        company: cleanCompany ?? String(updatedUser.user_metadata?.company || ''),
        bio: cleanBio ?? String(updatedUser.user_metadata?.bio || ''),
        updated_at: new Date().toISOString(),
      };
      await req.supabaseClient.from('profiles').upsert(profilePayload);

      res.json({ user: mapSupabaseUser(updatedUser, profilePayload) });
      return;
    }

    const store = ensureStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (cleanName !== undefined) user.name = cleanName;
    if (cleanRole !== undefined) user.role = cleanRole;
    if (cleanCompany !== undefined) user.company = cleanCompany;
    if (cleanBio !== undefined) user.bio = cleanBio;
    writeStore(store);
    res.json({ user: sanitizeLocalUser(user) });
  });

  // -------------------------------------------------------------------------
  // Startup Projects & Activity Routes (Protected + RLS Enforced on Supabase)
  // -------------------------------------------------------------------------
  interface ProjectRowMeta {
    id?: string;
    user_id?: string;
    startup_name?: string;
    description?: string;
    category?: string;
    predicted_category?: string;
    readiness_score?: number | string;
    feasibility_score?: number | string;
    market_potential_score?: number | string;
    financial_viability_score?: number | string;
    status?: string;
    analysis_report?: any;
    financial_report?: any;
    pitch_deck?: any;
    interview_history?: any;
    created_at?: string;
    updated_at?: string;
  }

  function normalizeStoredProject(raw: any, rowMeta?: ProjectRowMeta) {
    const parsed =
      typeof raw === 'string'
        ? (() => {
            try {
              return JSON.parse(raw);
            } catch {
              return {};
            }
          })()
        : raw || {};
    const input = parsed.input && typeof parsed.input === 'object' ? parsed.input : {};
    const rowAnalysis =
      rowMeta?.analysis_report && typeof rowMeta.analysis_report === 'object' ? rowMeta.analysis_report : {};
    const analysisRaw =
      parsed.analysis && typeof parsed.analysis === 'object' && Object.keys(parsed.analysis).length > 0
        ? parsed.analysis
        : rowAnalysis;
    const swot = analysisRaw.swot && typeof analysisRaw.swot === 'object' ? analysisRaw.swot : {};

    const rowFinancial =
      rowMeta?.financial_report && typeof rowMeta.financial_report === 'object' ? rowMeta.financial_report : {};
    const financialParams =
      parsed.financialParams && typeof parsed.financialParams === 'object' && Object.keys(parsed.financialParams).length > 0
        ? parsed.financialParams
        : rowFinancial.params && typeof rowFinancial.params === 'object'
          ? rowFinancial.params
          : undefined;
    const financialSummary =
      parsed.financialSummary && typeof parsed.financialSummary === 'object' && Object.keys(parsed.financialSummary).length > 0
        ? parsed.financialSummary
        : rowFinancial.summary && typeof rowFinancial.summary === 'object'
          ? rowFinancial.summary
          : undefined;

    const pitchDeck =
      Array.isArray(parsed.pitchDeck) && parsed.pitchDeck.length > 0
        ? parsed.pitchDeck
        : Array.isArray(rowMeta?.pitch_deck)
          ? rowMeta.pitch_deck
          : [];
    const interviewHistory =
      Array.isArray(parsed.interviewHistory) && parsed.interviewHistory.length > 0
        ? parsed.interviewHistory
        : Array.isArray(rowMeta?.interview_history)
          ? rowMeta.interview_history
          : [];

    const fallbackCategory = String(
      analysisRaw.predictedCategory ||
        rowMeta?.predicted_category ||
        input.industry ||
        rowMeta?.category ||
        'B2B SaaS & AI'
    );

    const pickNum = (primary: unknown, fallback: unknown): number => {
      const n1 = Number(primary);
      if (primary !== undefined && primary !== null && Number.isFinite(n1)) return n1;
      const n2 = Number(fallback);
      if (fallback !== undefined && fallback !== null && Number.isFinite(n2)) return n2;
      return 0;
    };

    return {
      ...parsed,
      id: String(rowMeta?.id || parsed.id || ''),
      userId: String(rowMeta?.user_id || parsed.userId || ''),
      input: {
        startupName: String(input.startupName || rowMeta?.startup_name || 'Untitled Startup'),
        description: String(input.description || rowMeta?.description || ''),
        problemStatement: String(input.problemStatement || ''),
        proposedSolution: String(input.proposedSolution || ''),
        targetAudience: String(input.targetAudience || ''),
        industry: String(input.industry || rowMeta?.category || fallbackCategory),
        location: String(input.location || ''),
        estimatedInvestment: Number(input.estimatedInvestment) || 50000,
        revenueModel: String(input.revenueModel || 'B2B SaaS Subscription'),
        productPricing: Number(input.productPricing) || 49,
        existingCompetitors: String(input.existingCompetitors || ''),
        uniqueFeatures: String(input.uniqueFeatures || ''),
        customerValidation: String(input.customerValidation || ''),
      },
      analysis: {
        ...analysisRaw,
        summary: String(analysisRaw.summary || input.description || rowMeta?.description || ''),
        predictedCategory: fallbackCategory,
        categoryConfidence: pickNum(analysisRaw.categoryConfidence, 0),
        categoryDistribution: Array.isArray(analysisRaw.categoryDistribution) ? analysisRaw.categoryDistribution : [],
        marketPotentialScore: pickNum(analysisRaw.marketPotentialScore, rowMeta?.market_potential_score),
        feasibilityScore: pickNum(analysisRaw.feasibilityScore, rowMeta?.feasibility_score),
        financialViabilityScore: pickNum(analysisRaw.financialViabilityScore, rowMeta?.financial_viability_score),
        investorReadinessScore: pickNum(analysisRaw.investorReadinessScore, rowMeta?.readiness_score),
        riskLevel: analysisRaw.riskLevel || 'Moderate',
        verdict: String(analysisRaw.verdict || ''),
        mlFeatureVector: Array.isArray(analysisRaw.mlFeatureVector) ? analysisRaw.mlFeatureVector : [],
        dimensionScores: Array.isArray(analysisRaw.dimensionScores) ? analysisRaw.dimensionScores : [],
        similarStartups: Array.isArray(analysisRaw.similarStartups) ? analysisRaw.similarStartups : [],
        competitors: Array.isArray(analysisRaw.competitors) ? analysisRaw.competitors : [],
        swot: {
          strengths: Array.isArray(swot.strengths) ? swot.strengths : [],
          weaknesses: Array.isArray(swot.weaknesses) ? swot.weaknesses : [],
          opportunities: Array.isArray(swot.opportunities) ? swot.opportunities : [],
          threats: Array.isArray(swot.threats) ? swot.threats : [],
        },
        recommendations: Array.isArray(analysisRaw.recommendations) ? analysisRaw.recommendations : [],
        roadmap: Array.isArray(analysisRaw.roadmap) ? analysisRaw.roadmap : [],
      },
      ...(financialParams ? { financialParams } : {}),
      ...(financialSummary ? { financialSummary } : {}),
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
      scoreHistory: Array.isArray(parsed.scoreHistory) ? parsed.scoreHistory : [],
      pitchDeck,
      generatedPitchDecksCount: Number(parsed.generatedPitchDecksCount) || 0,
      interviewHistory,
      status: parsed.status || rowMeta?.status || 'Active',
      createdAt: String(parsed.createdAt || rowMeta?.created_at || new Date().toISOString()),
      updatedAt: String(rowMeta?.updated_at || parsed.updatedAt || new Date().toISOString()),
    };
  }

  function buildSupabaseProjectRow(saved: any, uid: string, now: string, includeCreatedAt: boolean) {
    const row: Record<string, any> = {
      user_id: uid,
      startup_name: saved.input.startupName,
      description: saved.input.description || '',
      category: saved.input.industry || saved.analysis.predictedCategory,
      predicted_category: saved.analysis.predictedCategory,
      readiness_score: saved.analysis.investorReadinessScore,
      feasibility_score: saved.analysis.feasibilityScore,
      market_potential_score: saved.analysis.marketPotentialScore,
      financial_viability_score: saved.analysis.financialViabilityScore,
      status: saved.status || 'Active',
      analysis_report: saved.analysis,
      financial_report: {
        params: saved.financialParams || {},
        summary: saved.financialSummary || {},
      },
      pitch_deck: saved.pitchDeck || [],
      interview_history: saved.interviewHistory || [],
      payload: saved,
      updated_at: now,
    };
    if (includeCreatedAt) {
      row.id = saved.id;
      row.created_at = saved.createdAt || now;
    }
    return row;
  }

  const PROJECT_SELECT_COLUMNS =
    'id, user_id, startup_name, description, category, predicted_category, readiness_score, feasibility_score, market_potential_score, financial_viability_score, status, analysis_report, financial_report, pitch_deck, interview_history, payload, created_at, updated_at';

  app.get('/api/projects', requireSession, async (req: AuthedRequest, res) => {
    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const [projRes, actRes] = await Promise.all([
        req.supabaseClient
          .from('startup_projects')
          .select(PROJECT_SELECT_COLUMNS)
          .eq('user_id', uid)
          .order('updated_at', { ascending: false }),
        req.supabaseClient
          .from('activity_logs')
          .select('id, type, project_name, description, created_at')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (projRes.error) {
        const formatted = formatSupabaseDbError(projRes.error);
        res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
        return;
      }

      if (actRes.error) {
        console.warn('Supabase activity_logs select warning:', actRes.error.message);
      }

      const projects = (projRes.data || []).map((row: any) => normalizeStoredProject(row.payload, row));
      const activities = !actRes.error
        ? (actRes.data || []).map((row: any) => ({
            id: row.id,
            type: row.type,
            projectName: row.project_name,
            description: row.description,
            timestamp: row.created_at,
          }))
        : [];
      res.json({ projects, activities });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const userProjects = store.projects
      .filter((p) => p.userId === uid)
      .map((p) => normalizeStoredProject(p))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    const userActivities = store.activities[uid] || [];
    res.json({ projects: userProjects, activities: userActivities });
  });

  app.post('/api/projects', verifyMutationCsrf, requireSession, async (req: AuthedRequest, res) => {
    const project = req.body?.project;
    if (
      !project ||
      !String(project.input?.startupName || '').trim() ||
      !String(project.analysis?.predictedCategory || '').trim()
    ) {
      res.status(400).json({ error: 'Invalid startup project payload: startup name and ML analysis results are required.' });
      return;
    }

    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const now = new Date().toISOString();
      const createdAt = String(project.createdAt || now);
      let canonicalId = isValidUuid(project.id) ? project.id.trim().toLowerCase() : '';

      if (!canonicalId) {
        const dupRes = await req.supabaseClient
          .from('startup_projects')
          .select('id')
          .eq('user_id', uid)
          .eq('startup_name', String(project.input.startupName).trim())
          .eq('created_at', createdAt)
          .maybeSingle();
        if (!dupRes.error && dupRes.data?.id && isValidUuid(dupRes.data.id)) {
          canonicalId = dupRes.data.id.trim().toLowerCase();
        } else {
          canonicalId = ensureUuid(project.id);
        }
      }

      const saved = normalizeStoredProject({
        ...project,
        id: canonicalId,
        userId: uid,
        createdAt,
        updatedAt: now,
      });

      const { data: upsertedRow, error: insertErr } = await req.supabaseClient
        .from('startup_projects')
        .upsert(buildSupabaseProjectRow(saved, uid, now, true), { onConflict: 'id' })
        .select(PROJECT_SELECT_COLUMNS)
        .maybeSingle();

      if (insertErr) {
        const formatted = formatSupabaseDbError(insertErr);
        res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
        return;
      }

      const persistedProject = upsertedRow ? normalizeStoredProject(upsertedRow.payload, upsertedRow) : saved;

      const { error: actInsertErr } = await req.supabaseClient.from('activity_logs').insert({
        id: crypto.randomUUID(),
        user_id: uid,
        project_id: canonicalId,
        type: 'analysis',
        project_name: persistedProject.input.startupName,
        description: `Analyzed concept in ${persistedProject.analysis.predictedCategory} (${persistedProject.analysis.investorReadinessScore}/100 readiness)`,
        created_at: now,
      });
      if (actInsertErr) {
        console.warn('Supabase activity_logs insert warning:', actInsertErr.message);
      }

      const actRes = await req.supabaseClient
        .from('activity_logs')
        .select('id, type, project_name, description, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(30);

      const activities = !actRes.error
        ? (actRes.data || []).map((row: any) => ({
            id: row.id,
            type: row.type,
            projectName: row.project_name,
            description: row.description,
            timestamp: row.created_at,
          }))
        : [];

      res.status(201).json({ project: persistedProject, activities });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const saved = normalizeStoredProject({ ...project, id: ensureUuid(project.id), userId: uid });
    store.projects = [saved, ...store.projects.filter((p) => p.id !== saved.id)];

    const list = store.activities[uid] || [];
    list.unshift({
      id: crypto.randomUUID(),
      type: 'analysis',
      projectName: saved.input.startupName,
      description: `Analyzed concept in ${saved.analysis.predictedCategory} (${saved.analysis.investorReadinessScore}/100 readiness)`,
      timestamp: new Date().toISOString(),
    });
    store.activities[uid] = list.slice(0, 30);
    writeStore(store);

    res.status(201).json({ project: saved, activities: store.activities[uid] });
  });

  app.patch('/api/projects/:id', verifyMutationCsrf, requireSession, async (req: AuthedRequest, res) => {
    const id = String(req.params.id || '').trim();
    const { project, activity } = req.body ?? {};

    if (req.supabaseUser && req.supabaseClient) {
      if (!isValidUuid(id)) {
        res.status(400).json({
          error: 'Invalid project UUID. Please re-save this project using Retry Save to Cloud.',
          code: 'INVALID_ID_FORMAT',
        });
        return;
      }

      const uid = req.supabaseUser.id;
      const existingRes = await req.supabaseClient
        .from('startup_projects')
        .select(PROJECT_SELECT_COLUMNS)
        .eq('id', id)
        .eq('user_id', uid)
        .maybeSingle();

      if (existingRes.error) {
        const formatted = formatSupabaseDbError(existingRes.error);
        res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
        return;
      }
      if (!existingRes.data) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const existingNormalized = normalizeStoredProject(existingRes.data.payload, existingRes.data);
      const now = new Date().toISOString();
      const updated = normalizeStoredProject({
        ...existingNormalized,
        ...(project || {}),
        id,
        userId: uid,
        createdAt: existingNormalized.createdAt || now,
        updatedAt: now,
      });

      const { data: updatedRow, error: updErr } = await req.supabaseClient
        .from('startup_projects')
        .update(buildSupabaseProjectRow(updated, uid, now, false))
        .eq('id', id)
        .eq('user_id', uid)
        .select(PROJECT_SELECT_COLUMNS)
        .maybeSingle();

      if (updErr) {
        const formatted = formatSupabaseDbError(updErr);
        res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
        return;
      }

      const persistedProject = updatedRow ? normalizeStoredProject(updatedRow.payload, updatedRow) : updated;

      if (activity && activity.description) {
        const { error: actErr } = await req.supabaseClient.from('activity_logs').insert({
          id: crypto.randomUUID(),
          user_id: uid,
          project_id: id,
          type: activity.type || 'milestone',
          project_name: persistedProject.input?.startupName || 'Startup',
          description: String(activity.description).slice(0, 180),
          created_at: now,
        });
        if (actErr) {
          console.warn('Supabase activity_logs update warning:', actErr.message);
        }
      }

      const actRes = await req.supabaseClient
        .from('activity_logs')
        .select('id, type, project_name, description, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(30);

      const activities = !actRes.error
        ? (actRes.data || []).map((row: any) => ({
            id: row.id,
            type: row.type,
            projectName: row.project_name,
            description: row.description,
            timestamp: row.created_at,
          }))
        : [];

      res.json({ project: persistedProject, activities });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const idx = store.projects.findIndex((p) => p.id === id && p.userId === uid);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const updated = normalizeStoredProject({
      ...store.projects[idx],
      ...(project || {}),
      id,
      userId: uid,
      updatedAt: new Date().toISOString(),
    });
    store.projects[idx] = updated;

    if (activity && activity.description) {
      const list = store.activities[uid] || [];
      list.unshift({
        id: crypto.randomUUID(),
        type: activity.type || 'milestone',
        projectName: updated.input?.startupName || 'Startup',
        description: String(activity.description).slice(0, 180),
        timestamp: new Date().toISOString(),
      });
      store.activities[uid] = list.slice(0, 30);
    }

    writeStore(store);
    res.json({ project: updated, activities: store.activities[uid] || [] });
  });

  app.delete('/api/projects/:id', verifyMutationCsrf, requireSession, async (req: AuthedRequest, res) => {
    const id = String(req.params.id || '').trim();

    if (req.supabaseUser && req.supabaseClient) {
      if (!isValidUuid(id)) {
        res.status(400).json({ error: 'Invalid project UUID.', code: 'INVALID_ID_FORMAT' });
        return;
      }
      const uid = req.supabaseUser.id;
      const { data: deletedRows, error } = await req.supabaseClient
        .from('startup_projects')
        .delete()
        .eq('id', id)
        .eq('user_id', uid)
        .select('id');

      if (error) {
        const formatted = formatSupabaseDbError(error);
        res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
        return;
      }
      if (!deletedRows || deletedRows.length === 0) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ ok: true });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const before = store.projects.length;
    store.projects = store.projects.filter((p) => !(p.id === id && p.userId === uid));
    if (store.projects.length === before) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    writeStore(store);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Optional Gemini AI Enrichment Routes (Server-Side Only)
  // -------------------------------------------------------------------------
  app.post('/api/ai/enrich', verifyMutationCsrf, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.json({ enriched: false, reason: 'gemini_unconfigured' });
      return;
    }

    try {
      const { input, analysis } = req.body ?? {};
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Evaluate this startup and return sharp institutional venture insight:
Name: ${input?.startupName}
Category: ${analysis?.predictedCategory}
Problem: ${input?.problemStatement}
Solution: ${input?.proposedSolution}
Target Audience: ${input?.targetAudience}
Unique Features: ${input?.uniqueFeatures}
Validation: ${input?.customerValidation}`,
        system_instruction:
          'You are a top-tier venture capital partner. Be concise, analytical, and concrete. Return strictly JSON matching the schema.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              executiveThesis: { type: 'string' },
              investorHook: { type: 'string' },
              criticalRisks: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['executiveThesis', 'investorHook', 'criticalRisks'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.json({ enriched: false });
        return;
      }
      const data = JSON.parse(raw);
      res.json({ enriched: true, data });
    } catch (error) {
      console.error('Optional Gemini enrichment error:', error);
      res.json({ enriched: false, reason: 'upstream_error' });
    }
  });

  app.post('/api/ai/interview-eval', verifyMutationCsrf, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.json({ enriched: false });
      return;
    }

    try {
      const { question, answer, persona, startupName, category } = req.body ?? {};
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Startup: ${startupName} (${category})
Persona: ${persona}
Investor Question: ${question}
Founder Answer: ${answer}`,
        system_instruction:
          'Score this founder interview answer strictly from an investor perspective. Return concise constructive feedback.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              clarity: { type: 'integer' },
              quantitativeRigor: { type: 'integer' },
              defensibility: { type: 'integer' },
              feedback: { type: 'string' },
            },
            required: ['clarity', 'quantitativeRigor', 'defensibility', 'feedback'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.json({ enriched: false });
        return;
      }
      const parsed = JSON.parse(raw);
      res.json({ enriched: true, data: parsed });
    } catch (error) {
      console.error('Optional Gemini interview eval error:', error);
      res.json({ enriched: false });
    }
  });

  return app;
}
