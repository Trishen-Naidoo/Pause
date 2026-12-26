import { evaluatePurchaseMath, formatMoney } from './finance.ts';
import type { BeforeYouBuyResult, FinancialSnapshotPayload } from './types.ts';

/** A purchase check without the item name, which stays on the device. */
export type PurchaseReply = Omit<BeforeYouBuyResult, 'item'>;

/** Pause's own answer to a purchase check. The verdict and numbers never come from AI. */
export function buildPurchaseReply(
  snapshot: FinancialSnapshotPayload,
  price: number,
  essential: boolean
): PurchaseReply {
  const math = evaluatePurchaseMath(snapshot, price, essential);
  const money = (n: number) => formatMoney(n, snapshot.currency);
  const weeks = `${math.weeksToSave} week${math.weeksToSave === 1 ? '' : 's'}`;
  const verdictLabel = {
    affordable: 'Affordable right now',
    wait: 'Consider waiting',
    not_recommended: 'Not recommended right now',
  }[math.verdict];

  return {
    price,
    essential,
    ...math,
    headline: verdictLabel,
    explanation: {
      not_recommended: `Spending ${money(price)} leaves ${money(math.remainingPersonalAfter)} in your personal budget and ${money(math.remainingBalanceAfter)} in available balance while ${money(snapshot.upcomingSubscriptionsTotal)} in subscriptions renew soon.`,
      wait: `This equals ${math.daysOfAllowance} days of your daily allowance (${money(snapshot.dailyAllowance)}/day). A 24-hour pause helps confirm it beats your existing goals.`,
      affordable: `This fits inside your remaining personal budget (${money(snapshot.budget.personal - snapshot.actualByBucket.personal)}) without disrupting your savings goals.`,
    }[math.verdict],
    savingsPlan: `Set aside ${money(math.suggestedWeeklySave)} per week to afford this in about ${weeks} without touching your emergency fund or monthly savings target.`,
    impactNote:
      math.remainingPersonalAfter < 0
        ? `Exceeds remaining personal budget by ${money(Math.abs(math.remainingPersonalAfter))}.`
        : `Leaves ${money(math.remainingPersonalAfter)} in personal budget this month.`,
    source: 'local',
  };
}
