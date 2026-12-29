import type { PauseState } from '../../shared/types.ts';
import { createEmptyState } from '../../shared/emptyState.ts';

const JUDGE_STATE_KEY = 'pause_judge_workspace_v1';

// Held strictly in JS memory (never persisted to localStorage/sessionStorage).
let activeJudgeToken: string | null = null;
let activeJudgeTokenExpiresAt = 0;

export function setJudgeToken(token: string, expiresAt: number): void {
  activeJudgeToken = token;
  activeJudgeTokenExpiresAt = expiresAt;
}

export function getJudgeToken(): string | null {
  if (!activeJudgeToken) return null;
  if (Date.now() >= activeJudgeTokenExpiresAt) {
    activeJudgeToken = null;
    activeJudgeTokenExpiresAt = 0;
    return null;
  }
  return activeJudgeToken;
}

export function clearJudgeToken(): void {
  activeJudgeToken = null;
  activeJudgeTokenExpiresAt = 0;
}

export function loadJudgeWorkspaceState(): PauseState {
  try {
    const raw = localStorage.getItem(JUDGE_STATE_KEY);
    if (!raw) return createEmptyState();
    const parsed = JSON.parse(raw) as Partial<PauseState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.budget || !Array.isArray(parsed.transactions)) {
      return createEmptyState();
    }
    const base = createEmptyState();
    return {
      currency: parsed.currency ?? base.currency,
      isDemoMode: false,
      budget: {
        ...base.budget,
        ...parsed.budget,
        startingBalance:
          typeof parsed.budget.startingBalance === 'number' && Number.isFinite(parsed.budget.startingBalance)
            ? Math.max(0, parsed.budget.startingBalance)
            : 0,
        startingSavings:
          typeof parsed.budget.startingSavings === 'number' && Number.isFinite(parsed.budget.startingSavings)
            ? Math.max(0, parsed.budget.startingSavings)
            : 0,
        startingEmergency:
          typeof parsed.budget.startingEmergency === 'number' && Number.isFinite(parsed.budget.startingEmergency)
            ? Math.max(0, parsed.budget.startingEmergency)
            : 0,
        splitMonthlyIncome:
          typeof parsed.budget.splitMonthlyIncome === 'boolean' ? parsed.budget.splitMonthlyIncome : false,
        incomeSources: Array.isArray(parsed.budget.incomeSources) ? parsed.budget.incomeSources : [],
        autoLogFixedIncome:
          typeof parsed.budget.autoLogFixedIncome === 'boolean'
            ? parsed.budget.autoLogFixedIncome
            : undefined,
        paydayDay:
          typeof parsed.budget.paydayDay === 'number' &&
          Number.isFinite(parsed.budget.paydayDay) &&
          parsed.budget.paydayDay >= 1 &&
          parsed.budget.paydayDay <= 31
            ? Math.round(parsed.budget.paydayDay)
            : undefined,
        lastAutoPaydayMonth:
          typeof parsed.budget.lastAutoPaydayMonth === 'string' &&
          /^\d{4}-\d{2}$/.test(parsed.budget.lastAutoPaydayMonth)
            ? parsed.budget.lastAutoPaydayMonth
            : undefined,
        paydayTargetAccount:
          parsed.budget.paydayTargetAccount === 'personal' ||
          parsed.budget.paydayTargetAccount === 'savings' ||
          parsed.budget.paydayTargetAccount === 'emergency'
            ? parsed.budget.paydayTargetAccount
            : undefined,
      },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      waiting: Array.isArray(parsed.waiting) ? parsed.waiting : [],
      gamification: parsed.gamification
        ? {
            ...base.gamification,
            ...parsed.gamification,
            challenges: Array.isArray(parsed.gamification.challenges)
              ? parsed.gamification.challenges
              : base.gamification.challenges,
          }
        : base.gamification,
      savedInsights: Array.isArray(parsed.savedInsights) ? parsed.savedInsights : [],
      onboardingCompleted:
        typeof parsed.onboardingCompleted === 'boolean' ? parsed.onboardingCompleted : undefined,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return createEmptyState();
  }
}

export function saveJudgeWorkspaceState(state: PauseState): void {
  try {
    localStorage.setItem(JUDGE_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function resetJudgeWorkspaceState(empty: PauseState): void {
  saveJudgeWorkspaceState(empty);
}
