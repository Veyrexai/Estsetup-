import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Send } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PortfolioGrowthChart } from './PortfolioGrowthChart';
import type {
  AppRoute,
  AuditLog,
  CurrencyCode,
  Lead,
  Organization,
  Property,
  UsageMetric,
  VisitorConversation,
  WebsiteBotConfig,
  WorkspaceMode,
} from '../types/domain';
import {
  calculatePortfolioStats,
  formatCompactCurrency,
  formatCurrency,
  formatRelativeDate,
  generateBusinessInsights,
} from '../lib/businessLogic';
import { calculateBillingSummary } from '../lib/pricing';

interface HomeViewProps {
  organization: Organization;
  properties: Property[];
  leads: Lead[];
  websiteBots: WebsiteBotConfig[];
  visitorConversations: VisitorConversation[];
  usage: UsageMetric;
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
  leads,
  websiteBots,
  visitorConversations,
  usage,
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
  const billing = useMemo(
    () => calculateBillingSummary(organization, usage),
    [organization, usage]
  );

  const chatbotTotals = useMemo(() => {
    const activeChatbots = websiteBots.filter((b) => b.enabled).length;
    const totalBots = websiteBots.length;
    const botConvCount = websiteBots.reduce((sum, b) => sum + b.totalConversations, 0);
    const totalConversations = Math.max(visitorConversations.length, botConvCount);
    const capturedLeads = leads.length;
    return { activeChatbots, totalBots, totalConversations, capturedLeads };
  }, [websiteBots, visitorConversations.length, leads.length]);

  const conversationTimeline = useMemo(() => {
    const days = 7;
    const points: Array<{ day: string; dateKey: string; conversations: number; leads: number }> = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const dateKey = d.toISOString().slice(0, 10);
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
      const convs = visitorConversations.filter(
        (c) => (c.updatedAt || c.createdAt).slice(0, 10) === dateKey
      ).length;
      const dayLeads = leads.filter(
        (l) => (l.createdAt || '').slice(0, 10) === dateKey
      ).length;
      points.push({
        day: dayLabel,
        dateKey,
        conversations: convs,
        leads: dayLeads,
      });
    }
    return points;
  }, [visitorConversations, leads]);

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
        <div className="h-14 bg-[#E5E7EB] rounded-xl w-2/3" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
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
    <div className="space-y-7 animate-panel-in">
      {/* Greeting & Conversational Quick Launch */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111318]">
            {getGreeting()}, {firstName}
          </h2>
          <p className="text-xs text-[#6E7785]">
            {organization.businessName}
            <span className="mx-2 text-[#D1D5DB]" aria-hidden="true">
              ·
            </span>
            Manage your chatbots and real estate portfolio through conversation
          </p>
        </div>

        <form onSubmit={handleQuickSubmit} className="w-full lg:max-w-md flex items-center gap-2">
          <label htmlFor="quick-update-input" className="sr-only">
            Send a business update to AI Manager
          </label>
          <input
            id="quick-update-input"
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Type a business update or ask AI..."
            className="flex-1 h-10 px-3.5 text-sm bg-white border border-[#D1D5DB] rounded-lg text-[#111318] placeholder:text-[#86909C] focus:outline-none focus:border-[#111318] transition-colors"
          />
          <button
            type="submit"
            aria-label="Send update to AI Manager"
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        </form>
      </section>

      {/* Primary Chatbot SaaS KPI Row */}
      <section aria-label="Chatbot SaaS metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total conversations',
            value: String(chatbotTotals.totalConversations),
            sub: `${visitorConversations.filter((c) => c.leadCaptured).length} converted to leads`,
            route: 'conversations' as AppRoute,
          },
          {
            label: 'Total leads',
            value: String(chatbotTotals.capturedLeads),
            sub: `${leads.filter((l) => l.source === 'Website Bot').length} via website widgets`,
            route: 'leads' as AppRoute,
          },
          {
            label: 'Active chatbots',
            value: `${chatbotTotals.activeChatbots} / ${chatbotTotals.totalBots}`,
            sub: `${websiteBots.filter((b) => b.domainVerificationStatus === 'verified').length} domain verified`,
            route: 'chatbots' as AppRoute,
          },
          {
            label: 'AI usage',
            value: `${billing.messagesUsed.toLocaleString()}`,
            sub: `${billing.utilizationPercent}% of ${billing.includedMessages.toLocaleString()} monthly limit`,
            route: 'profile' as AppRoute,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigate(kpi.route)}
            className="text-left bg-white border border-[#E4E7EB] hover:border-[#9CA3AF] rounded-xl p-5 flex flex-col justify-between gap-2.5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#86909C]" aria-hidden="true" />
            </div>
            <div>
              <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums tracking-tight">
                {kpi.value}
              </div>
              <div className="mt-1 text-xs text-[#6E7785] tabular-nums">{kpi.sub}</div>
            </div>
          </button>
        ))}
      </section>

      {/* Empty Cloud Onboarding Prompt */}
      {properties.length === 0 && (
        <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#111318]">
              Start building your property portfolio
            </h3>
            <p className="text-sm text-[#4E5663]">
              Add your first listing manually, describe it in AI Manager, or load sample properties to explore immediately.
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

      {/* Portfolio KPI Strip (strictly preserved real estate metrics) */}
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
            className="bg-white border border-[#E4E7EB] rounded-xl p-4 flex flex-col justify-between gap-2"
          >
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div>
              <div className="font-display text-xl font-semibold text-[#111318] tabular-nums tracking-tight">
                {kpi.value}
              </div>
              <div className="mt-0.5 text-[11px] text-[#6E7785] tabular-nums">{kpi.sub}</div>
            </div>
          </div>
        ))}
      </section>

      {/* Main Content Split: Monthly Revenue & Portfolio Growth Chart + Conversation Analytics */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <PortfolioGrowthChart
          properties={properties}
          currency={currency}
          onViewPortfolio={() => onNavigate('portfolio')}
        />

        {/* Conversation & Lead Activity Chart */}
        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Conversation analytics</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">7-day visitor chats &amp; captured leads</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('conversations')}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer whitespace-nowrap"
            >
              Transcripts
            </button>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={conversationTimeline} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="convFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#111318" stopOpacity={0.14} />
                    <stop offset="100%" stopColor="#111318" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1F3F5" vertical={false} />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#6E7785', fontSize: 11 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#6E7785', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E4E7EB',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="conversations"
                  name="Conversations"
                  stroke="#111318"
                  strokeWidth={2}
                  fill="url(#convFill)"
                />
                <Area
                  type="monotone"
                  dataKey="leads"
                  name="Leads"
                  stroke="#0F766E"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-[#F1F3F5] flex items-center justify-between text-xs text-[#6E7785]">
            <span>{websiteBots.length} configured bots</span>
            <button
              type="button"
              onClick={() => onNavigate('install')}
              className="font-medium text-[#111318] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Installation wizard</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Bottom Split: AI Business Insights + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#111318]">AI business insights</h3>
              <button
                type="button"
                onClick={() => onNavigate('chat')}
                className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer whitespace-nowrap"
              >
                Open manager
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

        {/* Recent Activity / Audit Trail */}
        <div className="lg:col-span-2 bg-white border border-[#E4E7EB] rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Recent activity</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Chatbot lead captures, verified updates, and AI-executed actions
              </p>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6E7785]">
              No activity recorded yet. Updates made in Chatbots, Portfolio, or AI Manager will appear here.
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
