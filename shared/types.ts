export type CurrencyCode = 'MUR' | 'USD' | 'EUR' | 'GBP' | 'INR' | 'ZAR';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  label: string;
}

export const CURRENCIES: CurrencyMeta[] = [
  { code: 'MUR', symbol: 'Rs', label: 'Mauritian Rupee' },
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'ZAR', symbol: 'R', label: 'South African Rand' },
];

export type SectionId =
  | 'dashboard'
  | 'transactions'
  | 'bank'
  | 'budget'
  | 'goals'
  | 'coach'
  | 'buy'
  | 'subscriptions'
  | 'debt'
  | 'guide'
  | 'settings';

export type TransactionType = 'income' | 'expense';

export type TransactionCategory =
  | 'Food'
  | 'Transport'
  | 'Fuel'
  | 'Shopping'
  | 'Entertainment'
  | 'Education'
  | 'Bills'
  | 'Health'
  | 'Subscriptions'
  | 'Salary'
  | 'Freelance Income'
  | 'Other';

export const TRANSACTION_CATEGORIES: TransactionCategory[] = [
  'Food',
  'Transport',
  'Fuel',
  'Shopping',
  'Entertainment',
  'Education',
  'Bills',
  'Health',
  'Subscriptions',
  'Salary',
  'Freelance Income',
  'Other',
];

export const EXPENSE_CATEGORIES: TransactionCategory[] = [
  'Food',
  'Transport',
  'Fuel',
  'Shopping',
  'Entertainment',
  'Education',
  'Bills',
  'Health',
  'Subscriptions',
  'Other',
];

export const INCOME_CATEGORIES: TransactionCategory[] = [
  'Salary',
  'Freelance Income',
  'Other',
];

export const ESSENTIAL_CATEGORIES: TransactionCategory[] = [
  'Food',
  'Transport',
  'Fuel',
  'Education',
  'Bills',
  'Health',
];

export type PaymentMethod = 'Cash' | 'Bank transfer' | 'Card';

export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'Bank transfer', 'Card'];

export type DebitAccount = 'personal' | 'savings' | 'emergency';

export type IncomeFrequency = 'monthly' | 'one_time';

export interface Transaction {
  id: string;
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  debitAccount?: DebitAccount;
  incomeFrequency?: IncomeFrequency;
  skipAllocation?: boolean;
  targetAccount?: DebitAccount;
  customSavingsPct?: number;
  customPersonalPct?: number;
  customEmergencyPct?: number;
  createdAt: number;
}

export interface ScannedReceipt {
  merchant: string;
  description: string;
  amount: number;
  date: string; // YYYY-MM-DD
  category: TransactionCategory;
  paymentMethod: PaymentMethod;
  itemsSummary?: string;
  source: 'sarvam' | 'gemini';
}

export interface IncomeSource {
  id: string;
  name: string;
  amount: number;
  frequency: 'monthly' | 'irregular';
}

export type AllowanceRolloverMode = 'carry_forward' | 'sweep_to_savings';

export type AllowanceMode = 'auto' | 'weekly' | 'daily';

export interface BudgetPlan {
  startingBalance: number;
  startingSavings: number;
  startingEmergency?: number;
  monthlyIncome: number;
  splitMonthlyIncome: boolean;
  incomeSources: IncomeSource[];
  savingsPct: number;
  essentialsPct: number;
  personalPct: number;
  emergencyPct: number;
  allowanceRollover: AllowanceRolloverMode;
  allowanceMode?: AllowanceMode;
  customAllowanceAmount?: number;
  sweptToSavings: number;
  autoLogFixedIncome?: boolean;
  paydayDay?: number; // 1–31 (clamped to month's last day for shorter months)
  lastAutoPaydayMonth?: string; // YYYY-MM
  paydayTargetAccount?: DebitAccount;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD
  category: 'Tech' | 'Emergency' | 'Education' | 'Travel' | 'Lifestyle';
  createdAt: number;
}

export interface SubscriptionItem {
  id: string;
  name: string;
  monthlyCost: number;
  renewalDate: string; // YYYY-MM-DD
  category: string;
  active: boolean;
  usageRating: 'frequent' | 'occasional' | 'rarely';
  notes?: string;
}

export type Verdict = 'affordable' | 'wait' | 'not_recommended';

export type AiProviderSource = 'sarvam' | 'gemini' | 'local' | 'demo';

export interface PauseDecisionProbabilities {
  buy: number;
  pause: number;
  cooler24h: number;
}

export interface PauseDecisionGoalImpact {
  impactedGoal?: string;
  delayDaysEstimate?: number;
  monthlySavingsPctOfGoal?: number;
  summary: string;
}

export interface BeforeYouBuyResult {
  item: string;
  price: number;
  essential: boolean;
  verdict: Verdict;
  headline: string;
  explanation: string;
  savingsPlan: string;
  suggestedWeeklySave: number;
  weeksToSave: number;
  daysOfAllowance: number;
  remainingPersonalAfter: number;
  remainingBalanceAfter: number;
  impactNote: string;
  source: AiProviderSource;
  model?: string;
  language?: string;
  nudge?: string;
  probabilities?: PauseDecisionProbabilities;
  goalImpact?: PauseDecisionGoalImpact;
}

export interface WaitingItem {
  id: string;
  item: string;
  price: number;
  essential: boolean;
  verdict: Verdict;
  reason: string;
  createdAt: number;
  unlockAt: number;
}

export interface AIInsight {
  title: string;
  body: string;
  tone: 'positive' | 'caution' | 'tip';
}

export interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  rewardLabel: string;
  type: 'daily' | 'weekly' | 'no_spend';
  completed: boolean;
}

export interface GamificationState {
  streakDays: number;
  lastCheckInDate: string; // YYYY-MM-DD
  skippedSavingsTotal: number;
  skippedCount: number;
  challenges: ChallengeItem[];
}

export type CoachAction =
  | {
      id: string;
      kind: 'add_transaction';
      label: string;
      txId?: string;
      txType: TransactionType;
      category: TransactionCategory;
      amount: number;
      description: string;
      paymentMethod: PaymentMethod;
      debitAccount?: DebitAccount;
      accountSpecified?: boolean;
      skipAllocation?: boolean;
      targetAccount?: DebitAccount;
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'update_transaction';
      label: string;
      txId: string;
      amount?: number;
      description?: string;
      category?: TransactionCategory;
      paymentMethod?: PaymentMethod;
      debitAccount?: DebitAccount;
      skipAllocation?: boolean;
      targetAccount?: DebitAccount;
      previousSnapshot?: {
        amount: number;
        description: string;
        category: TransactionCategory;
        paymentMethod: PaymentMethod;
        debitAccount?: DebitAccount;
        skipAllocation?: boolean;
        targetAccount?: DebitAccount;
      };
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'delete_transaction';
      label: string;
      txId: string;
      description?: string;
      amount?: number;
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'add_waiting';
      label: string;
      item: string;
      price: number;
      essential: boolean;
      verdict: Verdict;
      reason: string;
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'update_budget_split';
      label: string;
      savingsPct: number;
      personalPct: number;
      emergencyPct: number;
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'contribute_goal';
      label: string;
      goalName: string;
      amount: number;
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    }
  | {
      id: string;
      kind: 'import_transactions';
      label: string;
      fileName?: string;
      items: {
        date: string;
        type: TransactionType;
        category: TransactionCategory;
        amount: number;
        description: string;
        paymentMethod: PaymentMethod;
        debitAccount?: DebitAccount;
        skipAllocation?: boolean;
        targetAccount?: DebitAccount;
      }[];
      importedTxIds?: string[];
      status?: 'pending' | 'applied' | 'dismissed' | 'undone';
    };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  actions?: CoachAction[];
  provider?: AiProviderSource;
  model?: string;
}

export interface CoachChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface PauseState {
  currency: CurrencyCode;
  isDemoMode: boolean;
  budget: BudgetPlan;
  transactions: Transaction[];
  goals: SavingsGoal[];
  subscriptions: SubscriptionItem[];
  waiting: WaitingItem[];
  gamification: GamificationState;
  savedInsights: AIInsight[];
  onboardingCompleted?: boolean;
  updatedAt: number;
}

export interface FinancialSnapshotPayload {
  currency: CurrencyCode;
  totalBalance: number;
  personalBalance?: number;
  savingsBalance?: number;
  emergencyBalance?: number;
  splitMonthlyIncome?: boolean;
  budgetSplitPcts?: {
    savingsPct: number;
    personalPct: number;
    emergencyPct: number;
  };
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlySavings: number;
  monthlySavingsRate: number;
  plannedIncome: number;
  budget: {
    savings: number;
    essentials: number;
    personal: number;
    emergency: number;
  };
  actualByBucket: {
    essentials: number;
    personal: number;
  };
  dailyAllowance: number;
  spentToday: number;
  remainingDailyAllowance: number;
  daysRemaining: number;
  topCategories: { category: string; amount: number }[];
  monthlyHistory?: { label: string; income: number; expenses: number }[];
  recentTransactions: {
    id?: string;
    date: string;
    type: TransactionType;
    category: string;
    description: string;
    amount: number;
    debitAccount?: DebitAccount;
    incomeFrequency?: IncomeFrequency;
    skipAllocation?: boolean;
    targetAccount?: DebitAccount;
  }[];
  goals: {
    name: string;
    currentAmount: number;
    targetAmount: number;
    targetDate: string;
  }[];
  subscriptions: {
    name: string;
    monthlyCost: number;
    active: boolean;
    usageRating: string;
  }[];
  upcomingSubscriptionsTotal: number;
  monthlySubscriptionsTotal: number;
  skippedSavingsTotal: number;
}

export interface TranslateResult {
  translatedText: string;
  detectedLanguage: string;
  targetLanguage: string;
  mode: 'translate' | 'transliterate';
  provider: AiProviderSource;
  model: string;
}

export interface VoiceAgentTurnResult {
  reply: string;
  audioBase64?: string | null;
  mimeType?: string;
  language: string;
  provider: AiProviderSource;
  model: string;
  recommendedAction?: 'skip' | 'wait24h' | 'buy' | 'continue';
}

export interface ContentStudioVoiceSummary {
  id: string;
  name: string;
  language?: string;
}

export interface CoolerAudioReminderResult {
  script: string;
  audioBase64?: string | null;
  mimeType?: string;
  language: string;
  speaker: string;
  voiceSource?: 'voice-cloning' | 'bulbul';
  provider: AiProviderSource;
  model: string;
}

export interface CoworkCheckupStep {
  label: string;
  status: 'done';
  detail: string;
}

export interface CoworkCheckupAction {
  id: string;
  kind: 'review_subscription' | 'pause_subscription' | 'move_to_goal' | 'sweep_allowance';
  title: string;
  description: string;
  estimatedImpact: number;
  subscriptionId?: string;
  goalId?: string;
  amount?: number;
  priority: 'high' | 'medium' | 'low';
}

export interface CoworkCheckupResult {
  summary: string;
  priorityLabel: 'High savings opportunity' | 'Steady progress' | 'Keep momentum';
  steps: CoworkCheckupStep[];
  actions: CoworkCheckupAction[];
  potentialMonthlySavings: number;
  provider: AiProviderSource;
  model: string;
}
