import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Loader2, Lock, ShieldCheck, Sparkles, PieChart } from 'lucide-react';
import { auth, googleProvider } from '../firebase.ts';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setError(null);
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

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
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

            {error && (
              <p role="alert" className="text-sm text-crimson-brand font-medium">
                {error}
              </p>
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
                  Enter your exact balances and split monthly or logged income across savings, personal spending, and emergency funds.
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
                  Ask the AI coach questions based strictly on your own transactions, goals, and subscriptions.
                </p>
              </div>
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
