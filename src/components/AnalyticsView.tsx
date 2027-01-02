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
import { ArrowRight } from 'lucide-react';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import type {
  AppRoute,
  FinancialTransaction,
  Lead,
  Organization,
  Property,
  UsageMetric,
} from '../types/domain';
import {
  calculatePortfolioStats,
  formatCompactCurrency,
  formatCurrency,
} from '../lib/businessLogic';
import { calculateBillingSummary } from '../lib/pricing';
import { Button, Card, KpiCard, PageHeader, SectionHeader } from './ui';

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
  const billing = useMemo(
    () => calculateBillingSummary(organization, usage),
    [organization, usage]
  );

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
      <PageHeader
        eyebrow="Portfolio telemetry"
        title="Analytics"
        description="Track closed deal averages, payment collection efficiency, lead pipeline conversion, and AI usage."
        actions={
          <Button
            variant="secondary"
            trailingIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => onNavigate('profile')}
          >
            Export reports
          </Button>
        }
      />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Analytics summary">
        <KpiCard
          label="Average closed sale"
          value={formatCompactCurrency(avgSalePrice, currency)}
          detail={`${stats.soldProperties} closed deals`}
        />
        <KpiCard
          label="Collected rate"
          value={(() => {
            const committedValue = properties
              .filter((p) => p.status === 'Sold' || p.status === 'Reserved')
              .reduce((sum, p) => sum + Math.max(0, p.price), 0);
            if (committedValue <= 0) return '0%';
            return `${Math.min(100, Math.round((stats.collectedPayments / committedValue) * 100))}%`;
          })()}
          detail={`${formatCurrency(stats.collectedPayments, currency)} collected`}
          tone="accent"
        />
        <KpiCard
          label="Lead progression"
          value={`${conversionRate}%`}
          detail={`${leads.length} total inquiries`}
        />
        <KpiCard
          label="AI utilization"
          value={`${billing.utilizationPercent}%`}
          detail={`${usage.tokensEstimated.toLocaleString()} tokens`}
        />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <PortfolioGrowthChart
          properties={properties}
          currency={currency}
          onViewPortfolio={() => onNavigate('portfolio')}
        />

        <Card padding="lg" className="flex flex-col justify-between">
          <SectionHeader
            title="Lead funnel"
            description="Active contacts across pipeline stages"
          />
          <div className="h-56 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadFunnel} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F3F5" vertical={false} />
                <XAxis
                  dataKey="stage"
                  interval={0}
                  tick={{ fontSize: 10, fill: '#6E7785' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#6E7785' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8F9FA' }}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E4E7EB',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="count"
                  name="Contacts"
                  fill="#111318"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={36}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <Button
            variant="secondary"
            onClick={() => onNavigate('leads')}
            className="w-full mt-4"
          >
            Open leads pipeline
          </Button>
        </Card>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="lg" className="space-y-4">
          <SectionHeader
            title="Portfolio value by asset type"
            description="Distribution across registered property categories"
          />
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
        </Card>

        <Card padding="lg" className="space-y-4">
          <SectionHeader
            title="Transaction volume & AI telemetry"
            description="Completed ledger volume and monthly messaging consumption"
          />
          <dl className="divide-y divide-[#F1F3F5] text-sm">
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Completed ledger transactions</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">
                {transactions.filter((t) => t.status === 'Completed').length}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Internal AI messages ({usage.monthKey})</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">
                {usage.messagesUsed}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Website bot messages</dt>
              <dd className="font-mono font-medium text-[#111318] tabular-nums">
                {usage.widgetMessagesUsed ?? 0}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between">
              <dt className="text-[#4E5663]">Estimated monthly billing</dt>
              <dd className="font-mono font-medium text-[#0F766E] tabular-nums">
                ${billing.projectedMonthlyTotal.toFixed(2)}
              </dd>
            </div>
          </dl>
        </Card>
      </section>
    </div>
  );
};
