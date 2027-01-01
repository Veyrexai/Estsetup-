import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import type {
  AppRoute,
  FinancialTransaction,
  Lead,
  Organization,
  Property,
  UsageMetric,
} from '../types/domain';
import { calculatePortfolioStats, formatCompactCurrency, formatCurrency } from '../lib/businessLogic';
import { calculateBillingSummary } from '../lib/pricing';

interface AnalyticsViewProps {
  organization: Organization;
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  usage: UsageMetric;
  onNavigate: (route: AppRoute) => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  organization,
  properties,
  leads,
  transactions,
  usage,
  onNavigate,
}) => {
  const currency = organization.currency;
  const stats = useMemo(() => calculatePortfolioStats(properties), [properties]);
  const billing = useMemo(() => calculateBillingSummary(organization, usage), [organization, usage]);

  const leadFunnel = useMemo(() => {
    const stages = ['New', 'Contacted', 'Viewing Scheduled', 'Offer Made', 'Won'] as const;
    return stages.map((stage) => ({
      stage: stage === 'Viewing Scheduled' ? 'Viewing' : stage === 'Offer Made' ? 'Offer' : stage,
      count: leads.filter((l) => l.stage === stage).length,
    }));
  }, [leads]);

  const conversionRate = useMemo(() => {
    if (leads.length === 0) return 0;
    const won = leads.filter((l) => l.stage === 'Won' || l.stage === 'Offer Made').length;
    return Math.round((won / leads.length) * 100);
  }, [leads]);

  const avgSalePrice = useMemo(() => {
    const sold = properties.filter((p) => p.status === 'Sold');
    if (sold.length === 0) return 0;
    return sold.reduce((s, p) => s + p.price, 0) / sold.length;
  }, [properties]);

  return (
    <div className="space-y-6 animate-panel-in">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Average closed sale', value: formatCompactCurrency(avgSalePrice, currency), sub: `${stats.soldProperties} closed deals` },
          { label: 'Collected rate', value: stats.soldVolumeValue > 0 ? `${Math.min(100, Math.round((stats.collectedPayments / (stats.soldVolumeValue + 1)) * 100))}%` : '0%', sub: formatCurrency(stats.collectedPayments, currency) },
          { label: 'Lead progression', value: `${conversionRate}%`, sub: `${leads.length} total inquiries` },
          { label: 'AI utilization', value: `${billing.utilizationPercent}%`, sub: `${usage.tokensEstimated.toLocaleString()} tokens` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <PortfolioGrowthChart
          properties={properties}
          currency={currency}
          onViewPortfolio={() => onNavigate('portfolio')}
        />

        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#111318]">Lead funnel</h3>
            <p className="text-xs text-[#6E7785] mt-0.5">Active contacts across pipeline stages</p>
          </div>
          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadFunnel} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F3F5" vertical={false} />
                <XAxis dataKey="stage" interval={0} tick={{ fontSize: 10, fill: '#6E7785' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6E7785' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#F8F9FA' }}
                  contentStyle={{ borderRadius: '10px', border: '1px solid #E4E7EB', fontSize: '12px' }}
                />
                <Bar dataKey="count" name="Contacts" fill="#1E293B" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('leads')}
            className="mt-4 w-full py-2 text-xs font-medium bg-[#F8F9FA] border border-[#E4E7EB] text-[#111318] rounded-lg hover:bg-[#F1F3F5] cursor-pointer"
          >
            Open leads pipeline
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#111318]">Portfolio value by asset type</h3>
          <div className="divide-y divide-[#F1F3F5] text-sm">
            {stats.typeBreakdown.map((item) => (
              <div key={item.name} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <span className="font-medium text-[#111318]">{item.name}</span>
                  <span className="ml-2 text-xs text-[#6E7785]">{item.count} units</span>
                </div>
                <span className="font-mono text-xs font-semibold text-[#111318] tabular-nums">
                  {formatCurrency(item.value, currency)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#111318]">Transaction volume &amp; AI telemetry</h3>
          <dl className="divide-y divide-[#F1F3F5] text-sm">
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Completed ledger transactions</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">
                {transactions.filter((t) => t.status === 'Completed').length}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Internal AI messages ({usage.monthKey})</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">{usage.messagesUsed}</dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Website bot messages</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">{usage.widgetMessagesUsed ?? 0}</dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Estimated monthly billing</dt>
              <dd className="font-mono font-medium text-[#0F766E] tabular-nums">
                ${billing.projectedMonthlyTotal.toFixed(2)}
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
};
