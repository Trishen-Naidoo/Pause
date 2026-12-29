import { useState, type FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Eye, EyeOff, KeyRound, Loader2, Lock, PieChart, ShieldCheck, Sparkles } from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';
import { LegalSection } from './LegalSection.tsx';

export interface JudgeSessionUser {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  token: string;
  expiresAt: number;
}

interface AuthGateProps {
  onJudgeSignIn: (session: JudgeSessionUser) => void;
}

export function AuthGate({ onJudgeSignIn }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showTestLogin, setShowTestLogin] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setError(null);
    setTestError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(null);
      } else if (code === 'auth/popup-blocked') {
        setError('Your browser blocked the sign-in popup. Allow popups for this site and try again.');
      } else {
        setError('Could not sign in right now. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleJudgeSubmit(e: FormEvent) {
    e.preventDefault();
    setTestError(null);
    setError(null);
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setTestError('Enter both username and password.');
      return;
    }

    setTestLoading(true);
    try {
      const res = await fetch('/api/auth/test-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUser, password }),
      });
      const data = (await res.json().catch(() => null)) as {
        token?: string;
        expiresAt?: number;
        user?: { uid: string; username: string; displayName: string; email: string };
        error?: string;
      } | null;

      if (!res.ok || !data?.token || !data?.user || typeof data.expiresAt !== 'number') {
        setTestError(data?.error || 'Invalid username or password.');
        return;
      }

      onJudgeSignIn({
        uid: data.user.uid,
        username: data.user.username,
        displayName: data.user.displayName,
        email: data.user.email,
        token: data.token,
        expiresAt: data.expiresAt,
      });
    } catch {
      setTestError('Could not reach the server. Please try again.');
    } finally {
      setTestLoading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col">
      <header className="h-16 bg-navy-950 border-b border-navy-800">
        <div className="max-w-6xl mx-auto h-full px-5 flex items-center justify-between">
          <span className="font-display text-xl font-bold tracking-tight text-white">
            PAUSE
          </span>
          <span className="text-xs text-slate-400">Personal Finance · MUR</span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 py-12 sm:py-20 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
        <div className="max-w-xl space-y-6">
          <h1 className="font-display text-4xl sm:text-[3.1rem] leading-[1.08] font-bold tracking-tight text-ink [text-wrap:balance]">
            Your money, private to you.
          </h1>
          <p className="text-base sm:text-lg leading-relaxed text-ink-secondary">
            Sign in with your Google account to enter your own balance, track real income and expenses, plan your budget and get personalised AI advice powered by Sarvam AI, with Google Gemini as backup.
          </p>

          <div className="pt-2 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn || testLoading}
                className="w-full sm:w-auto min-h-[52px] px-7 rounded-xl bg-emerald-brand hover:bg-emerald-hover disabled:opacity-70 text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-colors active:scale-[0.99] cursor-pointer"
              >
                {signingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Continue with Google</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowTestLogin((prev) => !prev);
                  setTestError(null);
                  setError(null);
                }}
                disabled={signingIn || testLoading}
                className="w-full sm:w-auto min-h-[52px] px-5 rounded-xl bg-surface border border-line hover:bg-surface-muted disabled:opacity-70 text-ink text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4 text-emerald-brand" />
                <span>{showTestLogin ? 'Hide test login' : 'Judge / Test Login'}</span>
              </button>
            </div>

            {error && (
              <p role="alert" className="text-sm text-crimson-brand font-medium">
                {error}
              </p>
            )}

            {showTestLogin && (
              <form
                onSubmit={handleJudgeSubmit}
                className="rounded-2xl bg-surface border border-line p-5 space-y-3.5 max-w-md"
                autoComplete="off"
              >
                <div>
                  <h2 className="text-sm font-semibold text-ink">Judge / Test Account Login</h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Sign in without Google to explore PAUSE and all Sarvam AI features.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="judge-username"
                      className="block text-xs font-medium text-ink-secondary mb-1"
                    >
                      Username
                    </label>
                    <input
                      id="judge-username"
                      name="username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter test username"
                      autoComplete="username"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-canvas border border-line text-sm text-ink focus:outline-none focus:border-emerald-brand"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="judge-password"
                      className="block text-xs font-medium text-ink-secondary mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="judge-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter test password"
                        autoComplete="current-password"
                        className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-canvas border border-line text-sm text-ink focus:outline-none focus:border-emerald-brand"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[32px] min-h-[32px] rounded-lg text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {testError && (
                  <p role="alert" className="text-xs text-crimson-brand font-medium">
                    {testError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={testLoading}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-70 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {testLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <span>Sign in to Test Account</span>
                  )}
                </button>
              </form>
            )}

            <p className="flex items-center gap-2 text-xs text-ink-muted pt-1">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Every account starts blank and stays completely private to you.</span>
            </p>
          </div>
        </div>

        <div className="rounded-3xl bg-navy-900 text-white p-7 sm:p-9 space-y-6">
          <p className="text-sm font-medium text-emerald-400">Inside your PAUSE account</p>
          <ul className="divide-y divide-navy-800">
            <li className="py-4 first:pt-0 flex items-start gap-3.5">
              <PieChart className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-base font-semibold">Balance, income & smart budget</p>
                <p className="mt-0.5 text-sm text-slate-300">
                  Enter your exact balances and split monthly or one-time income across your Total savings account, personal spending, and emergency funds.
                </p>
              </div>
            </li>
            <li className="py-4 flex items-start gap-3.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-base font-semibold">Before You Buy & 24-hour pauses</p>
                <p className="mt-0.5 text-sm text-slate-300">
                  Check whether a purchase fits your real budget before spending, and track every rupee you save by skipping.
                </p>
              </div>
            </li>
            <li className="py-4 last:pb-0 flex items-start gap-3.5">
              <Sparkles className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-base font-semibold">Personalised AI Financial Coach</p>
                <p className="mt-0.5 text-sm text-slate-300">
                  Ask questions based strictly on your own transactions, goals, and subscriptions, with Google Gemini as backup.
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div className="lg:col-span-2">
          <LegalSection />
        </div>
      </main>
    </div>
  );
}
