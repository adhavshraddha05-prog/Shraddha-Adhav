import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createInitialDemoWorkspace } from '../data/demoProjects.ts';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';
import { calculateFinancialSummary, deriveDefaultFinancialParams } from '../ml/financialEngine.ts';
import type { ActivityItem, StartupIdeaInput, StartupProject, UserProfile } from '../types/startup.ts';
import { ensureUuid, generateUuid, isValidUuid } from '../utils/uuid.ts';

export type AppRoute =
  | 'landing'
  | 'auth'
  | 'dashboard'
  | 'analyzer'
  | 'financial'
  | 'interview'
  | 'pitchdeck'
  | 'mllab'
  | 'projects'
  | 'profile';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface SaveProjectResult {
  ok: boolean;
  error?: string;
  code?: string;
  project?: StartupProject;
}

interface AppContextValue {
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  user: UserProfile | null;
  authLoading: boolean;
  isDemoMode: boolean;
  geminiAvailable: boolean;
  supabaseReady: boolean;
  recoveryMode: boolean;
  clearRecoveryMode: () => void;
  projects: StartupProject[];
  projectsLoading: boolean;
  projectsError: string | null;
  refreshProjects: () => Promise<void>;
  activities: ActivityItem[];
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  activeProject: StartupProject | null;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  enterDemoMode: () => Promise<void>;
  exitToLanding: () => void;
  loginUser: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  registerUser: (payload: {
    name: string;
    email: string;
    password: string;
    role: string;
    company: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    verificationCode?: string;
    requiresEmailVerification?: boolean;
  }>;
  logoutUser: () => Promise<void>;
  verifyEmail: (code?: string) => Promise<boolean>;
  updateProfile: (payload: { name: string; role: string; company: string; bio: string }) => Promise<boolean>;
  saveNewProject: (project: StartupProject) => Promise<SaveProjectResult>;
  updateProject: (project: StartupProject, activity?: { type: ActivityItem['type']; description: string }) => Promise<boolean>;
  deleteProject: (id: string) => Promise<void>;
  resetDemoWorkspace: () => Promise<void>;
}

const DEMO_STORAGE_KEY = 'pitchpilot_demo_workspace_v2';
const THEME_STORAGE_KEY = 'pitchpilot_theme_v2';
const DEMO_FLAG_KEY = 'pitchpilot_demo_active_v2';

const AppContext = createContext<AppContextValue | null>(null);

// Keep active Supabase access token in memory so API calls always include a Bearer token
// even if browser cookie storage is blocked or Supabase session hydration lags.
let activeAccessToken: string | null = null;

function setActiveAccessToken(token: string | null) {
  activeAccessToken = token || null;
}

export function normalizeProjectClient(raw: any): StartupProject {
  const inputRaw = raw?.input && typeof raw.input === 'object' ? raw.input : {};
  const normalizedInput: StartupIdeaInput = {
    startupName: String(inputRaw.startupName || 'Untitled Startup'),
    description: String(inputRaw.description || ''),
    problemStatement: String(inputRaw.problemStatement || ''),
    proposedSolution: String(inputRaw.proposedSolution || ''),
    targetAudience: String(inputRaw.targetAudience || ''),
    industry: String(inputRaw.industry || 'B2B SaaS & AI'),
    location: String(inputRaw.location || ''),
    estimatedInvestment: Number(inputRaw.estimatedInvestment) || 50000,
    revenueModel: String(inputRaw.revenueModel || 'B2B SaaS Subscription'),
    productPricing: Number(inputRaw.productPricing) || 49,
    existingCompetitors: String(inputRaw.existingCompetitors || ''),
    uniqueFeatures: String(inputRaw.uniqueFeatures || ''),
    customerValidation: String(inputRaw.customerValidation || ''),
  };

  const analysisRaw = raw?.analysis && typeof raw.analysis === 'object' ? raw.analysis : {};
  const swotRaw = analysisRaw.swot && typeof analysisRaw.swot === 'object' ? analysisRaw.swot : {};

  const financialParams =
    raw?.financialParams && typeof raw.financialParams === 'object' && Number.isFinite(Number(raw.financialParams.initialCapital))
      ? raw.financialParams
      : deriveDefaultFinancialParams(normalizedInput);

  const financialSummary =
    raw?.financialSummary && typeof raw.financialSummary === 'object' && Array.isArray(raw.financialSummary.projections)
      ? raw.financialSummary
      : calculateFinancialSummary(financialParams);

  const now = new Date().toISOString();

  return {
    id: ensureUuid(raw?.id),
    userId: String(raw?.userId || ''),
    input: normalizedInput,
    analysis: {
      summary: String(analysisRaw.summary || ''),
      predictedCategory: String(analysisRaw.predictedCategory || normalizedInput.industry || 'B2B SaaS & AI'),
      categoryConfidence: Number.isFinite(Number(analysisRaw.categoryConfidence))
        ? Number(analysisRaw.categoryConfidence)
        : 0,
      categoryDistribution: Array.isArray(analysisRaw.categoryDistribution) ? analysisRaw.categoryDistribution : [],
      marketPotentialScore: Number.isFinite(Number(analysisRaw.marketPotentialScore))
        ? Number(analysisRaw.marketPotentialScore)
        : 0,
      feasibilityScore: Number.isFinite(Number(analysisRaw.feasibilityScore))
        ? Number(analysisRaw.feasibilityScore)
        : 0,
      financialViabilityScore: Number.isFinite(Number(analysisRaw.financialViabilityScore))
        ? Number(analysisRaw.financialViabilityScore)
        : 0,
      investorReadinessScore: Number.isFinite(Number(analysisRaw.investorReadinessScore))
        ? Number(analysisRaw.investorReadinessScore)
        : 0,
      riskLevel: analysisRaw.riskLevel || 'Moderate',
      verdict: String(analysisRaw.verdict || ''),
      mlFeatureVector: Array.isArray(analysisRaw.mlFeatureVector) ? analysisRaw.mlFeatureVector : [],
      dimensionScores: Array.isArray(analysisRaw.dimensionScores) ? analysisRaw.dimensionScores : [],
      similarStartups: Array.isArray(analysisRaw.similarStartups) ? analysisRaw.similarStartups : [],
      competitors: Array.isArray(analysisRaw.competitors) ? analysisRaw.competitors : [],
      swot: {
        strengths: Array.isArray(swotRaw.strengths) ? swotRaw.strengths : [],
        weaknesses: Array.isArray(swotRaw.weaknesses) ? swotRaw.weaknesses : [],
        opportunities: Array.isArray(swotRaw.opportunities) ? swotRaw.opportunities : [],
        threats: Array.isArray(swotRaw.threats) ? swotRaw.threats : [],
      },
      recommendations: Array.isArray(analysisRaw.recommendations) ? analysisRaw.recommendations : [],
      roadmap: Array.isArray(analysisRaw.roadmap) ? analysisRaw.roadmap : [],
      geminiEnriched: analysisRaw.geminiEnriched,
    },
    financialParams,
    financialSummary,
    checklist: Array.isArray(raw?.checklist) ? raw.checklist : [],
    scoreHistory: Array.isArray(raw?.scoreHistory) ? raw.scoreHistory : [],
    pitchDeck: Array.isArray(raw?.pitchDeck) ? raw.pitchDeck : [],
    generatedPitchDecksCount: Number(raw?.generatedPitchDecksCount) || 0,
    interviewHistory: Array.isArray(raw?.interviewHistory) ? raw.interviewHistory : [],
    status: raw?.status || 'Active',
    createdAt: String(raw?.createdAt || now),
    updatedAt: String(raw?.updatedAt || now),
  };
}

export async function apiFetch(url: string, options: RequestInit = {}, isRetry = false): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'PitchPilot');
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('Authorization')) {
    let token = activeAccessToken;
    if (!token && isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      token = data.session?.access_token || null;
      if (token) setActiveAccessToken(token);
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(url, { ...options, headers, credentials: 'include' });

  if (res.status === 401 && !isRetry && isSupabaseConfigured && supabase) {
    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    const nextToken = refreshed?.data?.session?.access_token;
    if (nextToken) {
      setActiveAccessToken(nextToken);
      const retryHeaders = new Headers(options.headers);
      retryHeaders.set('X-Requested-With', 'PitchPilot');
      if (typeof options.body === 'string' && !retryHeaders.has('Content-Type')) {
        retryHeaders.set('Content-Type', 'application/json');
      }
      retryHeaders.set('Authorization', `Bearer ${nextToken}`);
      return fetch(url, { ...options, headers: retryHeaders, credentials: 'include' });
    }
  }

  return res;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [geminiAvailable, setGeminiAvailable] = useState(false);
  const [supabaseReady, setSupabaseReady] = useState(isSupabaseConfigured);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const recoveryModeRef = useRef(false);
  const authInFlightRef = useRef(false);
  const [projects, setProjects] = useState<StartupProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearRecoveryMode = useCallback(() => {
    recoveryModeRef.current = false;
    setRecoveryMode(false);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const persistDemoLocal = useCallback((nextProjects: StartupProject[], nextActivities: ActivityItem[]) => {
    localStorage.setItem(
      DEMO_STORAGE_KEY,
      JSON.stringify({ projects: nextProjects, activities: nextActivities })
    );
  }, []);

  const loadDemoData = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const raw = localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.projects) && parsed.projects.length > 0) {
          const normalizedList = parsed.projects.map(normalizeProjectClient);
          setProjects(normalizedList);
          setActivities(Array.isArray(parsed.activities) ? parsed.activities : []);
          setActiveProjectId((prev) =>
            prev && normalizedList.some((p: StartupProject) => p.id === prev) ? prev : normalizedList[0].id
          );
          return;
        }
      }
      const seeded = await createInitialDemoWorkspace();
      const normalizedSeeded = seeded.projects.map(normalizeProjectClient);
      setProjects(normalizedSeeded);
      setActivities(seeded.activities);
      setActiveProjectId(normalizedSeeded[0]?.id ?? null);
      persistDemoLocal(normalizedSeeded, seeded.activities);
    } finally {
      setProjectsLoading(false);
    }
  }, [persistDemoLocal]);

  const fetchServerProjects = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const res = await apiFetch('/api/projects');
      if (res.ok) {
        const data = await res.json();
        const rawList = Array.isArray(data.projects) ? data.projects : [];
        const list = rawList.map(normalizeProjectClient);
        setProjects(list);
        setActivities(Array.isArray(data.activities) ? data.activities : []);
        setActiveProjectId((prev) =>
          prev && list.some((p: StartupProject) => p.id === prev) ? prev : list[0]?.id ?? null
        );
      } else {
        const errData = await res.json().catch(() => null);
        const msg =
          errData?.code === 'SCHEMA_MISSING'
            ? 'Run supabase_migration.sql in your Supabase SQL Editor to enable project persistence.'
            : errData?.error || 'Could not load saved startup projects from Supabase.';
        setProjectsError(msg);
        if (errData?.code === 'SCHEMA_MISSING') {
          pushToast({
            type: 'error',
            title: 'Database Migration Required',
            description: msg,
          });
        } else if (res.status >= 400 && errData?.error) {
          pushToast({
            type: 'error',
            title: 'Could not load saved projects',
            description: errData.error,
          });
        }
      }
    } catch {
      const msg = 'Could not reach /api/projects. Check your connection and try again.';
      setProjectsError(msg);
      pushToast({
        type: 'error',
        title: 'Network error loading projects',
        description: msg,
      });
    } finally {
      setProjectsLoading(false);
    }
  }, [pushToast]);

  const refreshProjects = useCallback(async () => {
    if (isDemoMode) {
      await loadDemoData();
      return;
    }
    await fetchServerProjects();
  }, [fetchServerProjects, isDemoMode, loadDemoData]);

  // Listen for Supabase auth state changes (including PASSWORD_RECOVERY & token refresh)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.access_token) {
        setActiveAccessToken(session.access_token);
      }

      if (event === 'PASSWORD_RECOVERY') {
        recoveryModeRef.current = true;
        setRecoveryMode(true);
        setRoute('auth');
        pushToast({
          type: 'info',
          title: 'Reset your password',
          description: 'Enter a new password to complete account recovery.',
        });
      } else if (event === 'SIGNED_OUT') {
        setActiveAccessToken(null);
        if (localStorage.getItem(DEMO_FLAG_KEY) !== 'true') {
          setUser(null);
          setProjects([]);
          setActivities([]);
          setActiveProjectId(null);
        }
      } else if (event === 'SIGNED_IN' && session?.user && !recoveryModeRef.current) {
        if (authInFlightRef.current) {
          return;
        }
        const meta = session.user.user_metadata || {};
        localStorage.removeItem(DEMO_FLAG_KEY);
        setIsDemoMode(false);
        setUser({
          id: session.user.id,
          name: String(meta.name || session.user.email?.split('@')[0] || 'Founder'),
          email: session.user.email || '',
          role: String(meta.role || 'Startup Founder'),
          company: String(meta.company || ''),
          bio: String(meta.bio || ''),
          emailVerified: Boolean(session.user.email_confirmed_at),
          authProvider: 'supabase',
          createdAt: session.user.created_at || new Date().toISOString(),
        });
        setRoute((prev) => (prev === 'landing' || prev === 'auth' ? 'dashboard' : prev));
        void fetchServerProjects();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchServerProjects, pushToast]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [aiRes, sbSessionRes] = await Promise.all([
          fetch('/api/ai/status').catch(() => null),
          isSupabaseConfigured && supabase ? supabase.auth.getSession().catch(() => null) : Promise.resolve(null),
        ]);

        if (mounted && aiRes && aiRes.ok) {
          const aiData = await aiRes.json();
          setGeminiAvailable(Boolean(aiData.geminiConfigured));
          if (typeof aiData.supabaseConfigured === 'boolean') {
            setSupabaseReady(aiData.supabaseConfigured || isSupabaseConfigured);
          }
        }

        const activeSbToken = sbSessionRes?.data?.session?.access_token;
        if (activeSbToken) {
          setActiveAccessToken(activeSbToken);
        }

        const authRes = await apiFetch('/api/auth/me', {
          headers: activeSbToken ? { Authorization: `Bearer ${activeSbToken}` } : undefined,
        }).catch(() => null);

        if (mounted && authRes && authRes.ok) {
          const authData = await authRes.json();
          if (authData.user) {
            setUser(authData.user);
            setIsDemoMode(false);
            await fetchServerProjects();
            if (!window.location.hash.includes('type=recovery')) {
              setRoute('dashboard');
            }
            return;
          }
        }

        if (mounted && localStorage.getItem(DEMO_FLAG_KEY) === 'true') {
          setActiveAccessToken(null);
          setIsDemoMode(true);
          setUser({
            id: 'demo-founder',
            name: 'Aarav Mehta (Demo)',
            email: 'demo@pitchpilot.ai',
            role: 'Founder & Product Lead',
            company: 'PitchPilot Demo Lab',
            bio: 'Exploring startup validation, financial modeling, and ML readiness scoring in Demo Mode.',
            emailVerified: true,
            authProvider: 'demo',
            createdAt: new Date().toISOString(),
          });
          await loadDemoData();
        }
      } finally {
        if (mounted) setAuthLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [fetchServerProjects, loadDemoData]);

  const enterDemoMode = useCallback(async () => {
    setActiveAccessToken(null);
    localStorage.setItem(DEMO_FLAG_KEY, 'true');
    setIsDemoMode(true);
    setUser({
      id: 'demo-founder',
      name: 'Aarav Mehta (Demo)',
      email: 'demo@pitchpilot.ai',
      role: 'Founder & Product Lead',
      company: 'PitchPilot Demo Lab',
      bio: 'Exploring startup validation, financial modeling, and ML readiness scoring in Demo Mode.',
      emailVerified: true,
      authProvider: 'demo',
      createdAt: new Date().toISOString(),
    });
    await loadDemoData();
    setRoute('dashboard');
    pushToast({
      type: 'info',
      title: 'Demo Mode Active',
      description: 'Sample startups loaded in browser local storage. All ML tools are interactive.',
    });
  }, [loadDemoData, pushToast]);

  const exitToLanding = useCallback(() => {
    setRoute('landing');
  }, []);

  const loginUser = useCallback(
    async (email: string, password: string) => {
      authInFlightRef.current = true;
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Login failed.' };
        }

        if (data.session?.access_token) {
          setActiveAccessToken(data.session.access_token);
        }

        if (isSupabaseConfigured && supabase && data.session?.access_token && data.session?.refresh_token) {
          await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          }).catch(() => null);
        }

        localStorage.removeItem(DEMO_FLAG_KEY);
        setIsDemoMode(false);
        recoveryModeRef.current = false;
        setRecoveryMode(false);
        setUser(data.user);
        await fetchServerProjects();
        setRoute('dashboard');
        pushToast({ type: 'success', title: `Welcome back, ${data.user.name}` });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach authentication server.' };
      } finally {
        authInFlightRef.current = false;
      }
    },
    [fetchServerProjects, pushToast]
  );

  const registerUser = useCallback(
    async (payload: { name: string; email: string; password: string; role: string; company: string }) => {
      authInFlightRef.current = true;
      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Registration failed.' };
        }

        if (data.requiresEmailVerification) {
          pushToast({
            type: 'info',
            title: 'Verify your email',
            description: `We sent a confirmation link to ${payload.email}. Verify your email before signing in.`,
          });
          return { ok: true, requiresEmailVerification: true };
        }

        if (data.session?.access_token) {
          setActiveAccessToken(data.session.access_token);
        }

        if (isSupabaseConfigured && supabase && data.session?.access_token && data.session?.refresh_token) {
          await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          }).catch(() => null);
        }

        localStorage.removeItem(DEMO_FLAG_KEY);
        setIsDemoMode(false);
        setUser(data.user);
        setProjects([]);
        setActivities([]);
        setActiveProjectId(null);
        setRoute('dashboard');
        pushToast({
          type: 'success',
          title: 'Account created',
          description: 'Your founder workspace is ready.',
        });
        return { ok: true, verificationCode: data.verificationCode };
      } catch {
        return { ok: false, error: 'Unable to register right now.' };
      } finally {
        authInFlightRef.current = false;
      }
    },
    [pushToast]
  );

  const logoutUser = useCallback(async () => {
    if (!isDemoMode) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut().catch(() => null);
      }
    }
    setActiveAccessToken(null);
    localStorage.removeItem(DEMO_FLAG_KEY);
    setIsDemoMode(false);
    recoveryModeRef.current = false;
    setRecoveryMode(false);
    setUser(null);
    setProjects([]);
    setProjectsError(null);
    setActivities([]);
    setActiveProjectId(null);
    setRoute('landing');
    pushToast({ type: 'info', title: 'Signed out' });
  }, [isDemoMode, pushToast]);

  const verifyEmail = useCallback(
    async (code?: string) => {
      if (isDemoMode) return true;
      const res = await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      setUser(data.user);
      if (data.verificationEmailSent) {
        pushToast({ type: 'info', title: 'Verification email sent. Check your inbox.' });
      } else {
        pushToast({ type: 'success', title: 'Email verified successfully' });
      }
      return true;
    },
    [isDemoMode, pushToast]
  );

  const updateProfile = useCallback(
    async (payload: { name: string; role: string; company: string; bio: string }) => {
      if (isDemoMode) {
        setUser((prev) => (prev ? { ...prev, ...payload } : prev));
        pushToast({ type: 'success', title: 'Demo profile updated' });
        return true;
      }
      const res = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        pushToast({ type: 'error', title: err.error || 'Failed to update profile' });
        return false;
      }
      const data = await res.json();
      setUser(data.user);
      pushToast({ type: 'success', title: 'Profile updated' });
      return true;
    },
    [isDemoMode, pushToast]
  );

  const saveNewProject = useCallback(
    async (project: StartupProject): Promise<SaveProjectResult> => {
      const normalized = normalizeProjectClient(project);
      if (isDemoMode) {
        const newAct: ActivityItem = {
          id: generateUuid(),
          type: 'analysis',
          projectName: normalized.input.startupName,
          description: `Analyzed concept in ${normalized.analysis.predictedCategory} (${normalized.analysis.investorReadinessScore}/100 readiness)`,
          timestamp: new Date().toISOString(),
        };
        setProjects((prev) => {
          const next = [normalized, ...prev.filter((p) => p.id !== normalized.id)];
          setActivities((prevAct) => {
            const nextAct = [newAct, ...prevAct].slice(0, 30);
            persistDemoLocal(next, nextAct);
            return nextAct;
          });
          return next;
        });
        setActiveProjectId(normalized.id);
        return { ok: true, project: normalized };
      }

      try {
        const res = await apiFetch('/api/projects', {
          method: 'POST',
          body: JSON.stringify({ project: normalized }),
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok && data?.project) {
          const savedProject = normalizeProjectClient(data.project);
          setProjectsError(null);
          setProjects((prev) => [
            savedProject,
            ...prev.filter((p) => p.id !== savedProject.id && p.id !== project.id),
          ]);
          if (Array.isArray(data.activities)) {
            setActivities(data.activities);
          }
          setActiveProjectId(savedProject.id);
          return { ok: true, project: savedProject };
        }

        const errorMsg =
          data?.error ||
          (res.status === 401
            ? 'Your login session expired. Please sign in again to save your startup analysis.'
            : 'Please run supabase_migration.sql in your Supabase SQL Editor and retry.');

        pushToast({
          type: 'error',
          title: 'Could not save startup project',
          description: errorMsg,
        });
        return { ok: false, error: errorMsg, code: data?.code, project: normalized };
      } catch {
        const errorMsg = 'Unable to reach server to save your startup analysis.';
        pushToast({
          type: 'error',
          title: 'Network Error',
          description: errorMsg,
        });
        return { ok: false, error: errorMsg, project: normalized };
      }
    },
    [isDemoMode, persistDemoLocal, pushToast]
  );

  const updateProject = useCallback(
    async (project: StartupProject, activity?: { type: ActivityItem['type']; description: string }): Promise<boolean> => {
      if (isDemoMode) {
        const stamped = normalizeProjectClient({ ...project, updatedAt: new Date().toISOString() });
        setProjects((prev) => {
          const next = prev.map((p) => (p.id === stamped.id ? stamped : p));
          setActivities((prevAct) => {
            const nextAct = activity
              ? [
                  {
                    id: generateUuid(),
                    type: activity.type,
                    projectName: stamped.input.startupName,
                    description: activity.description,
                    timestamp: new Date().toISOString(),
                  },
                  ...prevAct,
                ].slice(0, 30)
              : prevAct;
            persistDemoLocal(next, nextAct);
            return nextAct;
          });
          return next;
        });
        return true;
      }

      if (!isValidUuid(project.id)) {
        const upgraded = normalizeProjectClient({
          ...project,
          id: ensureUuid(project.id),
          updatedAt: new Date().toISOString(),
        });
        const migrated = await saveNewProject(upgraded);
        if (migrated.ok && migrated.project) {
          setProjects((prev) =>
            prev
              .filter((p) => p.id !== project.id && p.id !== migrated.project!.id)
              .concat(migrated.project!)
          );
          setActiveProjectId(migrated.project.id);
          return true;
        }
        return false;
      }

      try {
        const res = await apiFetch(`/api/projects/${project.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ project, activity }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.project) {
          const savedProject = normalizeProjectClient(data.project);
          setProjects((prev) => prev.map((p) => (p.id === project.id ? savedProject : p)));
          if (savedProject.id !== project.id) {
            setActiveProjectId((prev) => (prev === project.id ? savedProject.id : prev));
          }
          if (Array.isArray(data.activities)) setActivities(data.activities);
          return true;
        }
        pushToast({ type: 'error', title: data?.error || 'Failed to update project' });
        return false;
      } catch {
        pushToast({ type: 'error', title: 'Network error while updating project' });
        return false;
      }
    },
    [isDemoMode, persistDemoLocal, pushToast, saveNewProject]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setProjects((prev) => {
          const next = prev.filter((p) => p.id !== id);
          persistDemoLocal(next, activities);
          if (activeProjectId === id) {
            setActiveProjectId(next[0]?.id ?? null);
          }
          return next;
        });
        pushToast({ type: 'info', title: 'Startup project deleted' });
        return;
      }

      const res = await apiFetch(`/api/projects/${id}`, { method: 'DELETE' }).catch(() => null);
      if (res && res.ok) {
        setProjects((prev) => {
          const next = prev.filter((p) => p.id !== id);
          if (activeProjectId === id) setActiveProjectId(next[0]?.id ?? null);
          return next;
        });
        pushToast({ type: 'info', title: 'Startup project deleted' });
      } else {
        const err = res ? await res.json().catch(() => ({})) : {};
        pushToast({ type: 'error', title: err?.error || 'Failed to delete startup project' });
      }
    },
    [activeProjectId, activities, isDemoMode, persistDemoLocal, pushToast]
  );

  const resetDemoWorkspace = useCallback(async () => {
    localStorage.removeItem(DEMO_STORAGE_KEY);
    await loadDemoData();
    pushToast({ type: 'success', title: 'Demo workspace reset to sample startups' });
  }, [loadDemoData, pushToast]);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  return (
    <AppContext.Provider
      value={{
        route,
        setRoute,
        theme,
        toggleTheme,
        user,
        authLoading,
        isDemoMode,
        geminiAvailable,
        supabaseReady,
        recoveryMode,
        clearRecoveryMode,
        projects,
        projectsLoading,
        projectsError,
        refreshProjects,
        activities,
        activeProjectId,
        setActiveProjectId,
        activeProject,
        toasts,
        pushToast,
        dismissToast,
        enterDemoMode,
        exitToLanding,
        loginUser,
        registerUser,
        logoutUser,
        verifyEmail,
        updateProfile,
        saveNewProject,
        updateProject,
        deleteProject,
        resetDemoWorkspace,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
