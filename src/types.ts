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
  | 'budget'
  | 'goals'
  | 'coach'
  | 'buy'
  | 'subscriptions'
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

export interface Transaction {
  id: string;
  type: TransactionType;
  category: TransactionCategory;
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  debitAccount?: DebitAccount;
  skipAllocation?: boolean;
  targetAccount?: DebitAccount;
  customSavingsPct?: number;
  customPersonalPct?: number;
  customEmergencyPct?: number;
  createdAt: number;
}

export interface IncomeSource {
  id: string;
  name: string;
  amount: number;
  frequency: 'monthly' | 'irregular';
}

export type AllowanceRolloverMode = 'carry_forward' | 'sweep_to_savings';

export interface BudgetPlan {
  startingBalance: number;
  startingSavings: number;
  monthlyIncome: number;
  incomeSources: IncomeSource[];
  savingsPct: number;
  essentialsPct: number;
  personalPct: number;
  emergencyPct: number;
  allowanceRollover: AllowanceRolloverMode;
  sweptToSavings: number;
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
  source: 'sarvam' | 'local';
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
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
  updatedAt: number;
}

export interface FinancialSnapshotPayload {
  currency: CurrencyCode;
  totalBalance: number;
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
  recentTransactions: {
    date: string;
    type: TransactionType;
    category: string;
    description: string;
    amount: number;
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
