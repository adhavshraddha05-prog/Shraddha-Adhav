import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { createClient, type SupabaseClient, type User as SupabaseUser } from '@supabase/supabase-js';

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
  return code === '42P01' || code === 'PGRST205' || msg.includes('Could not find the table');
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
  function normalizeStoredProject(raw: any, rowMeta?: { id?: string; user_id?: string; startup_name?: string; predicted_category?: string; status?: string; created_at?: string; updated_at?: string }) {
    const parsed = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return {}; } })() : (raw || {});
    const input = parsed.input && typeof parsed.input === 'object' ? parsed.input : {};
    const analysis = parsed.analysis && typeof parsed.analysis === 'object' ? parsed.analysis : {};
    const swot = analysis.swot && typeof analysis.swot === 'object' ? analysis.swot : {};

    return {
      ...parsed,
      id: String(parsed.id || rowMeta?.id || ''),
      userId: String(parsed.userId || rowMeta?.user_id || ''),
      input: {
        startupName: String(input.startupName || rowMeta?.startup_name || 'Untitled Startup'),
        description: String(input.description || ''),
        problemStatement: String(input.problemStatement || ''),
        proposedSolution: String(input.proposedSolution || ''),
        targetAudience: String(input.targetAudience || ''),
        industry: String(input.industry || rowMeta?.predicted_category || 'B2B SaaS & AI'),
        location: String(input.location || ''),
        estimatedInvestment: Number(input.estimatedInvestment) || 50000,
        revenueModel: String(input.revenueModel || 'B2B SaaS Subscription'),
        productPricing: Number(input.productPricing) || 49,
        existingCompetitors: String(input.existingCompetitors || ''),
        uniqueFeatures: String(input.uniqueFeatures || ''),
        customerValidation: String(input.customerValidation || ''),
      },
      analysis: {
        ...analysis,
        summary: String(analysis.summary || ''),
        predictedCategory: String(analysis.predictedCategory || rowMeta?.predicted_category || input.industry || 'B2B SaaS & AI'),
        categoryConfidence: Number.isFinite(Number(analysis.categoryConfidence)) ? Number(analysis.categoryConfidence) : 0,
        categoryDistribution: Array.isArray(analysis.categoryDistribution) ? analysis.categoryDistribution : [],
        marketPotentialScore: Number.isFinite(Number(analysis.marketPotentialScore)) ? Number(analysis.marketPotentialScore) : 0,
        feasibilityScore: Number.isFinite(Number(analysis.feasibilityScore)) ? Number(analysis.feasibilityScore) : 0,
        financialViabilityScore: Number.isFinite(Number(analysis.financialViabilityScore)) ? Number(analysis.financialViabilityScore) : 0,
        investorReadinessScore: Number.isFinite(Number(analysis.investorReadinessScore)) ? Number(analysis.investorReadinessScore) : 0,
        riskLevel: analysis.riskLevel || 'Moderate',
        verdict: String(analysis.verdict || ''),
        mlFeatureVector: Array.isArray(analysis.mlFeatureVector) ? analysis.mlFeatureVector : [],
        dimensionScores: Array.isArray(analysis.dimensionScores) ? analysis.dimensionScores : [],
        similarStartups: Array.isArray(analysis.similarStartups) ? analysis.similarStartups : [],
        competitors: Array.isArray(analysis.competitors) ? analysis.competitors : [],
        swot: {
          strengths: Array.isArray(swot.strengths) ? swot.strengths : [],
          weaknesses: Array.isArray(swot.weaknesses) ? swot.weaknesses : [],
          opportunities: Array.isArray(swot.opportunities) ? swot.opportunities : [],
          threats: Array.isArray(swot.threats) ? swot.threats : [],
        },
        recommendations: Array.isArray(analysis.recommendations) ? analysis.recommendations : [],
        roadmap: Array.isArray(analysis.roadmap) ? analysis.roadmap : [],
      },
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist : [],
      scoreHistory: Array.isArray(parsed.scoreHistory) ? parsed.scoreHistory : [],
      pitchDeck: Array.isArray(parsed.pitchDeck) ? parsed.pitchDeck : [],
      generatedPitchDecksCount: Number(parsed.generatedPitchDecksCount) || 0,
      interviewHistory: Array.isArray(parsed.interviewHistory) ? parsed.interviewHistory : [],
      status: parsed.status || rowMeta?.status || 'Active',
      createdAt: String(parsed.createdAt || rowMeta?.created_at || new Date().toISOString()),
      updatedAt: String(rowMeta?.updated_at || parsed.updatedAt || new Date().toISOString()),
    };
  }

  app.get('/api/projects', requireSession, async (req: AuthedRequest, res) => {
    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const [projRes, actRes] = await Promise.all([
        req.supabaseClient
          .from('startup_projects')
          .select('id, user_id, startup_name, predicted_category, status, payload, created_at, updated_at')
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
        if (isMissingSchemaError(projRes.error)) {
          res.status(503).json({
            error: 'Supabase tables not initialized. Run supabase/schema.sql in your Supabase SQL Editor.',
            code: 'SCHEMA_MISSING',
          });
          return;
        }
        res.status(500).json({ error: projRes.error.message });
        return;
      }

      const projects = (projRes.data || []).map((row: any) => normalizeStoredProject(row.payload, row));
      const activities = (actRes.data || []).map((row: any) => ({
        id: row.id,
        type: row.type,
        projectName: row.project_name,
        description: row.description,
        timestamp: row.created_at,
      }));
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
      !project.id ||
      !String(project.input?.startupName || '').trim() ||
      !String(project.analysis?.predictedCategory || '').trim()
    ) {
      res.status(400).json({ error: 'Invalid startup project payload: startup name and ML analysis results are required.' });
      return;
    }

    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const now = new Date().toISOString();
      const saved = normalizeStoredProject({ ...project, userId: uid, updatedAt: now });

      const { error: insertErr } = await req.supabaseClient.from('startup_projects').upsert(
        {
          id: saved.id,
          user_id: uid,
          startup_name: saved.input.startupName,
          predicted_category: saved.analysis.predictedCategory,
          status: saved.status || 'Active',
          payload: saved,
          created_at: saved.createdAt || now,
          updated_at: now,
        },
        { onConflict: 'id' }
      );

      if (insertErr) {
        if (isMissingSchemaError(insertErr)) {
          res.status(503).json({
            error: 'Supabase tables not initialized. Run supabase/schema.sql in your Supabase SQL Editor.',
            code: 'SCHEMA_MISSING',
          });
          return;
        }
        res.status(400).json({ error: insertErr.message });
        return;
      }

      const actEntry = {
        id: `act_${crypto.randomUUID()}`,
        user_id: uid,
        type: 'analysis',
        project_name: saved.input.startupName,
        description: `Analyzed concept in ${saved.analysis.predictedCategory} (${saved.analysis.investorReadinessScore}/100 readiness)`,
        created_at: now,
      };
      await req.supabaseClient.from('activity_logs').insert(actEntry);

      const actRes = await req.supabaseClient
        .from('activity_logs')
        .select('id, type, project_name, description, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(30);

      const activities = (actRes.data || []).map((row: any) => ({
        id: row.id,
        type: row.type,
        projectName: row.project_name,
        description: row.description,
        timestamp: row.created_at,
      }));

      res.status(201).json({ project: saved, activities });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const saved = normalizeStoredProject({ ...project, userId: uid });
    store.projects = [saved, ...store.projects.filter((p) => p.id !== saved.id)];

    const list = store.activities[uid] || [];
    list.unshift({
      id: `act_${crypto.randomUUID()}`,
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
    const id = String(req.params.id || '');
    const { project, activity } = req.body ?? {};

    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const existingRes = await req.supabaseClient
        .from('startup_projects')
        .select('payload')
        .eq('id', id)
        .eq('user_id', uid)
        .maybeSingle();

      if (existingRes.error) {
        if (isMissingSchemaError(existingRes.error)) {
          res.status(503).json({
            error: 'Supabase tables not initialized. Run supabase/schema.sql in your Supabase SQL Editor.',
            code: 'SCHEMA_MISSING',
          });
          return;
        }
        res.status(500).json({ error: existingRes.error.message });
        return;
      }
      if (!existingRes.data) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const now = new Date().toISOString();
      const updated = normalizeStoredProject({
        ...(existingRes.data.payload || {}),
        ...(project || {}),
        id,
        userId: uid,
        updatedAt: now,
      });

      const { error: updErr } = await req.supabaseClient
        .from('startup_projects')
        .update({
          startup_name: updated.input.startupName,
          predicted_category: updated.analysis.predictedCategory,
          status: updated.status || 'Active',
          payload: updated,
          updated_at: now,
        })
        .eq('id', id)
        .eq('user_id', uid);

      if (updErr) {
        res.status(400).json({ error: updErr.message });
        return;
      }

      if (activity && activity.description) {
        await req.supabaseClient.from('activity_logs').insert({
          id: `act_${crypto.randomUUID()}`,
          user_id: uid,
          type: activity.type || 'milestone',
          project_name: updated.input?.startupName || 'Startup',
          description: String(activity.description).slice(0, 180),
          created_at: now,
        });
      }

      const actRes = await req.supabaseClient
        .from('activity_logs')
        .select('id, type, project_name, description, created_at')
        .eq('user_id', uid)
        .order('created_at', { ascending: false })
        .limit(30);

      const activities = (actRes.data || []).map((row: any) => ({
        id: row.id,
        type: row.type,
        projectName: row.project_name,
        description: row.description,
        timestamp: row.created_at,
      }));

      res.json({ project: updated, activities });
      return;
    }

    const store = ensureStore();
    const uid = req.authUser!.id;
    const idx = store.projects.findIndex((p) => p.id === id && p.userId === uid);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const updated = {
      ...store.projects[idx],
      ...project,
      id,
      userId: uid,
      updatedAt: new Date().toISOString(),
    };
    store.projects[idx] = updated;

    if (activity && activity.description) {
      const list = store.activities[uid] || [];
      list.unshift({
        id: `act_${crypto.randomUUID()}`,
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
    const id = String(req.params.id || '');

    if (req.supabaseUser && req.supabaseClient) {
      const uid = req.supabaseUser.id;
      const { error } = await req.supabaseClient
        .from('startup_projects')
        .delete()
        .eq('id', id)
        .eq('user_id', uid);

      if (error) {
        res.status(400).json({ error: error.message });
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
