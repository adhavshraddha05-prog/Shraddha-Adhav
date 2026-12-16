import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createInitialDemoWorkspace } from '../data/demoProjects.ts';
import type { ActivityItem, StartupProject, UserProfile } from '../types/startup.ts';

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

interface AppContextValue {
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  user: UserProfile | null;
  authLoading: boolean;
  isDemoMode: boolean;
  geminiAvailable: boolean;
  projects: StartupProject[];
  projectsLoading: boolean;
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
  }) => Promise<{ ok: boolean; error?: string; verificationCode?: string }>;
  logoutUser: () => Promise<void>;
  verifyEmail: (code?: string) => Promise<boolean>;
  updateProfile: (payload: { name: string; role: string; company: string; bio: string }) => Promise<boolean>;
  saveNewProject: (project: StartupProject) => Promise<void>;
  updateProject: (project: StartupProject, activity?: { type: ActivityItem['type']; description: string }) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  resetDemoWorkspace: () => Promise<void>;
}

const DEMO_STORAGE_KEY = 'pitchpilot_demo_workspace_v2';
const THEME_STORAGE_KEY = 'pitchpilot_theme_v2';
const DEMO_FLAG_KEY = 'pitchpilot_demo_active_v2';

const AppContext = createContext<AppContextValue | null>(null);

async function apiFetch(url: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'PitchPilot');
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...options, headers, credentials: 'include' });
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
  const [projects, setProjects] = useState<StartupProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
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
          setProjects(parsed.projects);
          setActivities(Array.isArray(parsed.activities) ? parsed.activities : []);
          setActiveProjectId(parsed.projects[0].id);
          return;
        }
      }
      const seeded = await createInitialDemoWorkspace();
      setProjects(seeded.projects);
      setActivities(seeded.activities);
      setActiveProjectId(seeded.projects[0]?.id ?? null);
      persistDemoLocal(seeded.projects, seeded.activities);
    } finally {
      setProjectsLoading(false);
    }
  }, [persistDemoLocal]);

  const fetchServerProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const res = await apiFetch('/api/projects');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.projects) ? data.projects : [];
        setProjects(list);
        setActivities(Array.isArray(data.activities) ? data.activities : []);
        setActiveProjectId(list[0]?.id ?? null);
      }
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [aiRes, authRes] = await Promise.all([
          fetch('/api/ai/status').catch(() => null),
          apiFetch('/api/auth/me').catch(() => null),
        ]);

        if (mounted && aiRes && aiRes.ok) {
          const aiData = await aiRes.json();
          setGeminiAvailable(Boolean(aiData.geminiConfigured));
        }

        if (mounted && authRes && authRes.ok) {
          const authData = await authRes.json();
          if (authData.user) {
            setUser(authData.user);
            setIsDemoMode(false);
            await fetchServerProjects();
            setRoute('dashboard');
            return;
          }
        }

        if (mounted && localStorage.getItem(DEMO_FLAG_KEY) === 'true') {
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
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Login failed.' };
        }
        localStorage.removeItem(DEMO_FLAG_KEY);
        setIsDemoMode(false);
        setUser(data.user);
        await fetchServerProjects();
        setRoute('dashboard');
        pushToast({ type: 'success', title: `Welcome back, ${data.user.name}` });
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach authentication server.' };
      }
    },
    [fetchServerProjects, pushToast]
  );

  const registerUser = useCallback(
    async (payload: { name: string; email: string; password: string; role: string; company: string }) => {
      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || 'Registration failed.' };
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
          description: 'Verify your email anytime from Profile or the workspace banner.',
        });
        return { ok: true, verificationCode: data.verificationCode };
      } catch {
        return { ok: false, error: 'Unable to register right now.' };
      }
    },
    [pushToast]
  );

  const logoutUser = useCallback(async () => {
    if (!isDemoMode) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    }
    localStorage.removeItem(DEMO_FLAG_KEY);
    setIsDemoMode(false);
    setUser(null);
    setProjects([]);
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
      pushToast({ type: 'success', title: 'Email verified successfully' });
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
      if (!res.ok) return false;
      const data = await res.json();
      setUser(data.user);
      pushToast({ type: 'success', title: 'Profile updated' });
      return true;
    },
    [isDemoMode, pushToast]
  );

  const saveNewProject = useCallback(
    async (project: StartupProject) => {
      if (isDemoMode) {
        const newAct: ActivityItem = {
          id: `act-${Date.now()}`,
          type: 'analysis',
          projectName: project.input.startupName,
          description: `Analyzed concept in ${project.analysis.predictedCategory} (${project.analysis.investorReadinessScore}/100 readiness)`,
          timestamp: new Date().toISOString(),
        };
        setProjects((prev) => {
          const next = [project, ...prev];
          setActivities((prevAct) => {
            const nextAct = [newAct, ...prevAct].slice(0, 30);
            persistDemoLocal(next, nextAct);
            return nextAct;
          });
          return next;
        });
        setActiveProjectId(project.id);
        return;
      }

      const res = await apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ project }),
      });
      if (res.ok) {
        const data = await res.json();
        setProjects((prev) => [data.project, ...prev]);
        setActivities(data.activities || []);
        setActiveProjectId(data.project.id);
      }
    },
    [isDemoMode, persistDemoLocal]
  );

  const updateProject = useCallback(
    async (project: StartupProject, activity?: { type: ActivityItem['type']; description: string }) => {
      if (isDemoMode) {
        const stamped = { ...project, updatedAt: new Date().toISOString() };
        setProjects((prev) => {
          const next = prev.map((p) => (p.id === stamped.id ? stamped : p));
          setActivities((prevAct) => {
            const nextAct = activity
              ? [
                  {
                    id: `act-${Date.now()}`,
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
        return;
      }

      const res = await apiFetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ project, activity }),
      });
      if (res.ok) {
        const data = await res.json();
        setProjects((prev) => prev.map((p) => (p.id === project.id ? data.project : p)));
        if (Array.isArray(data.activities)) setActivities(data.activities);
      }
    },
    [isDemoMode, persistDemoLocal]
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

      const res = await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setProjects((prev) => {
          const next = prev.filter((p) => p.id !== id);
          if (activeProjectId === id) setActiveProjectId(next[0]?.id ?? null);
          return next;
        });
        pushToast({ type: 'info', title: 'Startup project deleted' });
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
        projects,
        projectsLoading,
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
