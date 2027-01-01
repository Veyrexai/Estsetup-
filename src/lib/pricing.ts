import type { Organization, UsageMetric } from '../types/domain';

export interface PricingTierConfig {
  planName: string;
  setupFee: number;
  monthlyFee: number;
  includedMessages: number;
  overagePerMessage: number;
}

export const DEFAULT_PRICING_CONFIG: PricingTierConfig = {
  planName: 'Executive Portfolio',
  setupFee: 1200,
  monthlyFee: 450,
  includedMessages: 2000,
  overagePerMessage: 0.08,
};

export interface BillingSummary {
  includedMessages: number;
  messagesUsed: number;
  messagesRemaining: number;
  overageMessages: number;
  overageCost: number;
  utilizationPercent: number;
  projectedMonthlyTotal: number;
  status: 'healthy' | 'approaching_limit' | 'overage';
}

export function calculateBillingSummary(
  org: Pick<Organization, 'monthlyFee' | 'includedMessages' | 'overagePerMessage'>,
  usage: Pick<UsageMetric, 'messagesUsed'>
): BillingSummary {
  const includedMessages = Math.max(0, org.includedMessages);
  const messagesUsed = Math.max(0, usage.messagesUsed);
  const messagesRemaining = Math.max(0, includedMessages - messagesUsed);
  const overageMessages = Math.max(0, messagesUsed - includedMessages);
  const overageCost = Number((overageMessages * org.overagePerMessage).toFixed(2));
  const utilizationPercent =
    includedMessages > 0 ? Math.min(100, Math.round((messagesUsed / includedMessages) * 100)) : 0;
  const projectedMonthlyTotal = Number((org.monthlyFee + overageCost).toFixed(2));

  let status: BillingSummary['status'] = 'healthy';
  if (overageMessages > 0) {
    status = 'overage';
  } else if (utilizationPercent >= 80) {
    status = 'approaching_limit';
  }

  return {
    includedMessages,
    messagesUsed,
    messagesRemaining,
    overageMessages,
    overageCost,
    utilizationPercent,
    projectedMonthlyTotal,
    status,
  };
}
