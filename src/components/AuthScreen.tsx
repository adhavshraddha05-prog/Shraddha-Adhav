import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, Lock, Mail, Sparkles, User } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { isSupabaseConfigured, supabase } from '../lib/supabase.ts';
import { AiOrbCanvas } from './AiOrbCanvas.tsx';
import { BrandLogo } from './BrandLogo.tsx';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthScreen: React.FC = () => {
  const {
    setRoute,
    loginUser,
    registerUser,
    enterDemoMode,
    pushToast,
    supabaseReady,
    recoveryMode,
    clearRecoveryMode,
  } = useApp();

  const [mode, setMode] = useState<AuthMode>(recoveryMode ? 'reset' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('Startup Founder');
  const [company, setCompany] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [previewResetHint, setPreviewResetHint] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (recoveryMode) {
      setMode('reset');
    }
  }, [recoveryMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setLoading(true);

    try {
      if (mode === 'login') {
        const res = await loginUser(email, password);
        if (!res.ok) setError(res.error || 'Login failed');
      } else if (mode === 'register') {
        const res = await registerUser({ name, email, password, role, company });
        if (!res.ok) {
          setError(res.error || 'Registration failed');
        } else if (res.requiresEmailVerification) {
          setInfoNotice(
            `Account created for ${email}. Please check your email inbox and click the confirmation link before signing in.`
          );
          setMode('login');
          setPassword('');
        }
      } else if (mode === 'forgot') {
        const resp = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'PitchPilot' },
          body: JSON.stringify({ email }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setError(data.error || 'Could not start password recovery.');
        } else if (data.mode === 'supabase_email') {
          setInfoNotice(
            data.message || 'Password reset email sent. Click the link in your inbox to set a new password.'
          );
          pushToast({
            type: 'info',
            title: 'Password reset link sent',
            description: 'Open the recovery link sent to your email.',
          });
        } else {
          setPreviewResetHint(data.previewResetCode || null);
          setMode('reset');
          pushToast({
            type: 'info',
            title: 'Reset code ready',
            description: data.previewResetCode
              ? `Local preview code: ${data.previewResetCode}`
              : 'Check your email for the reset code.',
          });
        }
      } else if (mode === 'reset') {
        if (isSupabaseConfigured && supabase) {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData.session?.access_token) {
            const { error: updErr } = await supabase.auth.updateUser({ password });
            if (updErr) {
              setError(updErr.message);
            } else {
              clearRecoveryMode();
              if (typeof window !== 'undefined' && window.location.hash) {
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }
              pushToast({ type: 'success', title: 'Password updated. Welcome back to your workspace.' });
              setPassword('');
              setRoute('dashboard');
            }
            return;
          }
        }

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'PitchPilot',
        };
        if (isSupabaseConfigured && supabase) {
          const { data: s } = await supabase.auth.getSession();
          if (s.session?.access_token) {
            headers['Authorization'] = `Bearer ${s.session.access_token}`;
          }
        }

        const resp = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers,
          body: JSON.stringify({ email, code: resetCode, newPassword: password }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          setError(data.error || 'Password reset failed.');
        } else {
          clearRecoveryMode();
          pushToast({ type: 'success', title: 'Password updated. You can sign in now.' });
          setMode('login');
          setPassword('');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-[#060918]">
      {/* Left Split Visual Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative bg-[#070B1E] text-white p-12 flex-col justify-between overflow-hidden border-r border-slate-800">
        <div className="absolute inset-0 opacity-40 pointer-events-none">
          <AiOrbCanvas />
        </div>
        <div className="relative z-10">
          <BrandLogo onClick={() => setRoute('landing')} />
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <h2 className="font-display text-3xl font-bold leading-tight [text-wrap:balance]">
            Validate Before You Build. Pitch With Quantitative Conviction.
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Your workspace persists startup evaluations, TensorFlow.js readiness history, financial runway models, and investor pitch decks across sessions.
          </p>
          <div className="space-y-3 text-sm text-slate-300 pt-2">
            {[
              'Custom JavaScript ML classification & similarity detection',
              '24-month unit economics & break-even stress testing',
              'Voice-enabled VC interview defense & PPTX/PDF deck exports',
            ].map((point) => (
              <div key={point} className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{point}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          PitchPilot AI · Transform Ideas into Investor-Ready Startups
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-6 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setRoute('landing')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white mb-8 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>

          <div className="mb-8">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {mode === 'login' && 'Sign in to PitchPilot AI'}
              {mode === 'register' && 'Create your founder account'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Set a new password'}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              {mode === 'login' && 'Access your saved startup validations, financial models, and pitch decks.'}
              {mode === 'register' && 'Start tracking startup validation milestones and investor readiness.'}
              {mode === 'forgot' &&
                (supabaseReady
                  ? 'Enter your email address to receive a password recovery link.'
                  : 'Enter your account email to generate a 6-digit recovery code.')}
              {mode === 'reset' &&
                (supabaseReady
                  ? 'Choose a new password for your authenticated recovery session.'
                  : 'Enter the 6-digit recovery code and choose a new password.')}
            </p>
          </div>

          {/* Demo Mode Card */}
          <div className="mb-6 p-4 rounded-xl border border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-500 dark:text-cyan-400" />
                <span>Demo Mode Available</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Test all ML tools immediately using browser local storage.
              </p>
            </div>
            <button
              type="button"
              onClick={enterDemoMode}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Explore Demo
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {infoNotice && (
            <div className="mb-5 p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-sm text-emerald-700 dark:text-emerald-300">
              {infoNotice}
            </div>
          )}

          {previewResetHint && mode === 'reset' && (
            <div className="mb-5 p-3.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs text-cyan-800 dark:text-cyan-200">
              Demo recovery code generated: <span className="font-mono font-bold">{previewResetHint}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Shraddha Adhav"
                      className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Role</label>
                    <input
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      placeholder="Founder"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Venture / Org
                    </label>
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </>
            )}

            {!(mode === 'reset' && supabaseReady) && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="founder@startup.com"
                    className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            {mode === 'reset' && !supabaseReady && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  6-Digit Reset Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="123456"
                    className="w-full pl-10 pr-4 py-2.5 text-sm font-mono rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setInfoNotice(null);
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-indigo-600 dark:text-cyan-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 rounded-xl shadow-md shadow-indigo-600/20 disabled:opacity-60 transition-all"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : mode === 'forgot'
                ? supabaseReady
                  ? 'Send Reset Link'
                  : 'Send Reset Code'
                : 'Update Password'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-slate-600 dark:text-slate-400">
            {mode === 'login' ? (
              <>
                New to PitchPilot AI?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoNotice(null);
                    setMode('register');
                  }}
                  className="font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoNotice(null);
                    setMode('login');
                  }}
                  className="font-semibold text-indigo-600 dark:text-cyan-400 hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
