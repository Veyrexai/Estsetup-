import React, { useMemo, useState } from 'react';
import { ArrowRight, Send } from 'lucide-react';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import type {
  AppRoute,
  AuditLog,
  CurrencyCode,
  Organization,
  Property,
  WorkspaceMode,
} from '../types/domain';
import {
  calculatePortfolioStats,
  formatCompactCurrency,
  formatCurrency,
  formatRelativeDate,
  generateBusinessInsights,
} from '../lib/businessLogic';

interface HomeViewProps {
  organization: Organization;
  properties: Property[];
  auditLogs: AuditLog[];
  workspaceMode: WorkspaceMode;
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onQuickPrompt: (prompt: string) => void;
  onLoadSampleData: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const ACTOR_LABEL: Record<AuditLog['actor'], string> = {
  user: 'Manual update',
  ai_groq: 'AI (Groq)',
  ai_openrouter: 'AI (OpenRouter)',
  local_preview: 'Local preview',
  website_bot: 'Website AI Bot',
  platform_admin: 'Platform Admin',
};

export const HomeView: React.FC<HomeViewProps> = ({
  organization,
  properties,
  auditLogs,
  workspaceMode,
  loading,
  onNavigate,
  onQuickPrompt,
  onLoadSampleData,
}) => {
  const [quickInput, setQuickInput] = useState('');
  const currency: CurrencyCode = organization.currency;

  const stats = useMemo(() => calculatePortfolioStats(properties), [properties]);
  const insights = useMemo(
    () => generateBusinessInsights(properties, stats, currency),
    [properties, stats, currency]
  );

  const firstName = organization.ownerName.split(' ')[0] || 'there';

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    if (!text) {
      onNavigate('chat');
      return;
    }
    setQuickInput('');
    onQuickPrompt(text);
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="h-16 bg-[#E5E7EB] rounded-xl w-2/3" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-24 bg-[#E5E7EB] rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 bg-[#E5E7EB] rounded-xl" />
          <div className="h-72 bg-[#E5E7EB] rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-panel-in">
      {/* Greeting & Conversational Quick Launch */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl lg:text-3xl font-semibold tracking-tight text-[#111318]">
            {getGreeting()}, {firstName}
          </h2>
          <p className="text-sm text-[#4E5663]">
            {organization.businessName}
            <span className="mx-2 text-[#C9CDD4]" aria-hidden="true">
              ·
            </span>
            Manage your business through conversation
          </p>
        </div>

        <form onSubmit={handleQuickSubmit} className="w-full lg:max-w-md flex items-center gap-2">
          <label htmlFor="quick-update-input" className="sr-only">
            Send a business update to AI Chat
          </label>
          <input
            id="quick-update-input"
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Type here your business update..."
            className="flex-1 h-11 px-3.5 text-sm bg-white border border-[#D1D5DB] rounded-lg text-[#111318] placeholder:text-[#86909C] focus:outline-none focus:border-[#111318] transition-colors"
          />
          <button
            type="submit"
            aria-label="Send update to AI Chat"
            className="h-11 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        </form>
      </section>

      {/* Empty Cloud Onboarding Prompt */}
      {properties.length === 0 && (
        <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#111318]">
              Start building your property portfolio
            </h3>
            <p className="text-sm text-[#4E5663]">
              Add your first listing manually, describe it in AI Chat, or load sample properties to explore immediately.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {workspaceMode === 'cloud' && (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] bg-white rounded-lg hover:bg-[#F8F9FA] transition-colors cursor-pointer whitespace-nowrap"
              >
                Load sample portfolio
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer whitespace-nowrap"
            >
              Add first property
            </button>
          </div>
        </section>
      )}

      {/* Primary KPI Strip (strictly computed from real records) */}
      <section aria-label="Portfolio summary metrics" className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Total properties',
            value: String(stats.totalProperties),
            sub: `${stats.reservedProperties} reserved`,
          },
          {
            label: 'Available',
            value: String(stats.availableProperties),
            sub:
              formatCompactCurrency(
                properties
                  .filter((p) => p.status === 'Available')
                  .reduce((sum, p) => sum + Math.max(0, p.price), 0),
                currency
              ) + ' listed',
          },
          {
            label: 'Sold',
            value: String(stats.soldProperties),
            sub: `${stats.soldThisMonthCount} this month`,
          },
          {
            label: 'Total portfolio value',
            value: formatCompactCurrency(stats.totalPortfolioValue, currency),
            sub: formatCurrency(stats.soldVolumeValue, currency) + ' closed',
          },
          {
            label: 'Monthly revenue',
            value: formatCompactCurrency(stats.monthlyRevenue, currency),
            sub: formatCurrency(stats.outstandingReceivables, currency) + ' open',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-[#E4E7EB] rounded-xl p-5 flex flex-col justify-between gap-3"
          >
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div>
              <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums tracking-tight">
                {kpi.value}
              </div>
              <div className="mt-1 text-xs text-[#6E7785] tabular-nums">{kpi.sub}</div>
            </div>
          </div>
        ))}
      </section>

      {/* Main Content Split: Interactive Revenue & Portfolio Growth Chart + AI Business Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <PortfolioGrowthChart
          properties={properties}
          currency={currency}
          onViewPortfolio={() => onNavigate('portfolio')}
        />

        {/* AI Business Insights Panel */}
        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#111318]">AI business insights</h3>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer whitespace-nowrap"
              >
                Open chat
              </button>
            </div>
            <div className="divide-y divide-[#F1F3F5]">
              {insights.map((item) => (
                <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <p className="text-sm font-medium text-[#111318] leading-snug">{item.headline}</p>
                  <p className="text-xs text-[#6E7785] leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onQuickPrompt('How much revenue did I generate this month?')}
            className="w-full py-2.5 px-4 text-xs font-medium text-[#111318] bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg hover:bg-[#F1F3F5] transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Ask for revenue breakdown</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Bottom Split: Portfolio Breakdown + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Status & Type Breakdown */}
        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-5">
          <h3 className="text-base font-semibold text-[#111318]">Portfolio mix</h3>
          <div className="space-y-4">
            {stats.statusBreakdown.map((item) => {
              const pct =
                stats.totalProperties > 0
                  ? Math.round((item.count / stats.totalProperties) * 100)
                  : 0;
              const barColor =
                item.name === 'Sold'
                  ? 'bg-[#0F766E]'
                  : item.name === 'Reserved'
                    ? 'bg-[#B45309]'
                    : 'bg-[#111318]';
              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#111318]">{item.name}</span>
                    <span className="text-[#6E7785] tabular-nums">
                      {item.count} · {formatCompactCurrency(item.value, currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F1F3F5] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {stats.typeBreakdown.length > 0 && (
            <div className="pt-4 border-t border-[#F1F3F5] space-y-2">
              <div className="text-xs font-medium text-[#6E7785]">By asset type</div>
              {stats.typeBreakdown.slice(0, 4).map((t) => (
                <div key={t.name} className="flex items-center justify-between text-xs py-1">
                  <span className="text-[#4E5663]">{t.name}</span>
                  <span className="font-mono text-[#111318] tabular-nums">
                    {t.count} · {formatCompactCurrency(t.value, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity / Audit Trail */}
        <div className="lg:col-span-2 bg-white border border-[#E4E7EB] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Recent activity</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Verified manual edits and AI-executed updates
              </p>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6E7785]">
              No activity recorded yet. Updates made in Portfolio or AI Chat will appear here.
            </div>
          ) : (
            <div className="divide-y divide-[#F1F3F5]">
              {auditLogs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm text-[#111318] leading-snug">{log.summary}</p>
                    <p className="text-xs text-[#6E7785]">
                      <span>{ACTOR_LABEL[log.actor]}</span>
                      <span className="mx-1.5 text-[#D1D5DB]" aria-hidden="true">
                        ·
                      </span>
                      <span>{log.entityName}</span>
                      <span className="mx-1.5 text-[#D1D5DB]" aria-hidden="true">
                        ·
                      </span>
                      <span className="tabular-nums">{formatRelativeDate(log.createdAt)}</span>
                    </p>
                  </div>
                  {log.amount > 0 && (
                    <span className="font-mono text-xs font-medium text-[#111318] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                      {formatCurrency(log.amount, currency)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
