import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'pitchpilot-store.json');
const SESSION_COOKIE_NAME = 'pp_session';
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

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function sanitizeUser(u: StoredUser) {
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

interface AuthedRequest extends Request {
  authUser?: StoredUser;
}

function verifyMutationCsrf(req: Request, res: Response, next: NextFunction): void {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const xrw = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
    const originMatches = origin ? origin.includes(host.split(',')[0].trim()) : false;
    if (xrw !== 'PitchPilot' && !originMatches) {
      res.status(403).json({ error: 'CSRF check failed' });
      return;
    }
  }
  next();
}

function requireSession(req: AuthedRequest, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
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
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'PitchPilot AI' });
  });

  // -------------------------------------------------------------------------
  // Auth Routes
  // -------------------------------------------------------------------------
  app.post('/api/auth/register', verifyMutationCsrf, (req, res) => {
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
    setSessionCookie(req, res, token);

    res.status(201).json({
      user: sanitizeUser(newUser),
      verificationCode: verificationToken,
    });
  });

  app.post('/api/auth/login', verifyMutationCsrf, (req, res) => {
    const { email, password } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '');

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const store = ensureStore();
    const user = store.users.find((u) => u.email === cleanEmail);
    if (!user || !verifyPassword(cleanPassword, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/auth/logout', verifyMutationCsrf, (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE_NAME];
    if (!token) {
      res.json({ user: null });
      return;
    }
    const uid = verifySessionToken(token);
    if (!uid) {
      res.json({ user: null });
      return;
    }
    const store = ensureStore();
    const user = store.users.find((u) => u.id === uid);
    res.json({ user: user ? sanitizeUser(user) : null });
  });

  app.post('/api/auth/verify-email', verifyMutationCsrf, requireSession, (req: AuthedRequest, res) => {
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
    res.json({ user: sanitizeUser(user) });
  });

  app.post('/api/auth/forgot-password', verifyMutationCsrf, (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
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
      message: 'Reset code generated. Use it below to set a new password.',
      previewResetCode: resetCode,
    });
  });

  app.post('/api/auth/reset-password', verifyMutationCsrf, (req, res) => {
    const { email, code, newPassword } = req.body ?? {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPassword = String(newPassword || '');
    if (cleanPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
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

  app.patch('/api/auth/profile', verifyMutationCsrf, requireSession, (req: AuthedRequest, res) => {
    const store = ensureStore();
    const user = store.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { name, role, company, bio } = req.body ?? {};
    if (typeof name === 'string' && name.trim().length >= 2) user.name = name.trim().slice(0, 80);
    if (typeof role === 'string') user.role = role.trim().slice(0, 60);
    if (typeof company === 'string') user.company = company.trim().slice(0, 80);
    if (typeof bio === 'string') user.bio = bio.trim().slice(0, 300);
    writeStore(store);
    res.json({ user: sanitizeUser(user) });
  });

  // -------------------------------------------------------------------------
  // Startup Projects & Activity Routes (Protected)
  // -------------------------------------------------------------------------
  app.get('/api/projects', requireSession, (req: AuthedRequest, res) => {
    const store = ensureStore();
    const uid = req.authUser!.id;
    const userProjects = store.projects
      .filter((p) => p.userId === uid)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    const userActivities = store.activities[uid] || [];
    res.json({ projects: userProjects, activities: userActivities });
  });

  app.post('/api/projects', verifyMutationCsrf, requireSession, (req: AuthedRequest, res) => {
    const project = req.body?.project;
    if (!project || !project.id || !project.input?.startupName) {
      res.status(400).json({ error: 'Invalid startup project payload.' });
      return;
    }
    const store = ensureStore();
    const uid = req.authUser!.id;
    const saved = { ...project, userId: uid };
    store.projects.unshift(saved);

    const list = store.activities[uid] || [];
    list.unshift({
      id: `act_${crypto.randomUUID()}`,
      type: 'analysis',
      projectName: saved.input.startupName,
      description: `Analyzed concept in ${saved.analysis?.predictedCategory || 'Startup'} (${saved.analysis?.investorReadinessScore || 0}/100 readiness)`,
      timestamp: new Date().toISOString(),
    });
    store.activities[uid] = list.slice(0, 30);
    writeStore(store);

    res.status(201).json({ project: saved, activities: store.activities[uid] });
  });

  app.patch('/api/projects/:id', verifyMutationCsrf, requireSession, (req: AuthedRequest, res) => {
    const { id } = req.params;
    const { project, activity } = req.body ?? {};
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

  app.delete('/api/projects/:id', verifyMutationCsrf, requireSession, (req: AuthedRequest, res) => {
    const { id } = req.params;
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
  app.get('/api/ai/status', (_req, res) => {
    res.json({ geminiConfigured: Boolean(getGeminiClient()) });
  });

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

  // -------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Assets (Prod)
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PitchPilot AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
