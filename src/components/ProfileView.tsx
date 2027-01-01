import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Cpu,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type {
  AIStatusResponse,
  CurrencyCode,
  FinancialTransaction,
  Organization,
  OrganizationAiSettings,
  OrganizationSecuritySettings,
  Property,
  UsageMetric,
  WebsiteBotConfig,
  WorkspaceMode,
} from '../types/domain';
import { calculateBillingSummary } from '../lib/pricing';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';
import {
  computeFinancialStatementData,
  downloadFinancialStatementCsv,
  downloadFinancialStatementPdf,
  downloadPropertyListingsCsv,
  downloadPropertyListingsPdf,
  type StatementPeriod,
} from '../lib/reportExport';
import { optionalAuthFetch } from '../lib/firebase';

interface SecurityLogItem {
  id: string;
  timestamp: string;
  type: string;
  widgetId?: string;
  origin?: string;
  detail: string;
}

interface ProfileViewProps {
  organization: Organization;
  properties: Property[];
  transactions: FinancialTransaction[];
  bots: WebsiteBotConfig[];
  usage: UsageMetric;
  aiStatus: AIStatusResponse | null;
  workspaceMode: WorkspaceMode;
  userEmail: string | null;
  onSaveSettings: (
    patch: Pick<
      Organization,
      | 'businessName'
      | 'ownerName'
      | 'contactEmail'
      | 'contactPhone'
      | 'currency'
      | 'timezone'
      | 'notifySales'
      | 'notifyPayments'
      | 'notifyUsage'
      | 'aiSettings'
      | 'securitySettings'
    >
  ) => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => void;
  onResetDemo: () => void;
  onNotifyExport?: (message: string) => void;
}

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'AED', 'CAD'];

type SettingsTab = 'general' | 'ai' | 'billing' | 'security' | 'exports';

export const ProfileView: React.FC<ProfileViewProps> = ({
  organization,
  properties,
  transactions,
  bots,
  usage,
  aiStatus,
  workspaceMode,
  userEmail,
  onSaveSettings,
  onSignIn,
  onSignOut,
  onResetDemo,
  onNotifyExport,
}) => {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [businessName, setBusinessName] = useState(organization.businessName);
  const [ownerName, setOwnerName] = useState(organization.ownerName);
  const [contactEmail, setContactEmail] = useState(organization.contactEmail);
  const [contactPhone, setContactPhone] = useState(organization.contactPhone);
  const [currency, setCurrency] = useState<CurrencyCode>(organization.currency);
  const [timezone, setTimezone] = useState(organization.timezone);
  const [notifySales, setNotifySales] = useState(organization.notifySales);
  const [notifyPayments, setNotifyPayments] = useState(organization.notifyPayments);
  const [notifyUsage, setNotifyUsage] = useState(organization.notifyUsage);

  const [aiSettings, setAiSettings] = useState<OrganizationAiSettings>(
    organization.aiSettings ?? {
      defaultProvider: 'groq',
      groqModel: 'openai/gpt-oss-20b',
      openRouterModel: 'meta-llama/llama-3.3-70b-instruct',
      defaultTemperature: 0.2,
      monthlyMessageLimit: organization.includedMessages || 2000,
    }
  );

  const [securitySettings, setSecuritySettings] = useState<OrganizationSecuritySettings>(
    organization.securitySettings ?? {
      enforceDomainAllowlist: true,
      requireOriginHeader: true,
      spamProtectionEnabled: true,
    }
  );

  const [saving, setSaving] = useState(false);
  const [statementPeriod, setStatementPeriod] = useState<StatementPeriod>('all');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [secLogs, setSecLogs] = useState<SecurityLogItem[]>([]);
  const [secLogsLoading, setSecLogsLoading] = useState(false);
  const [secLogsNote, setSecLogsNote] = useState<string | null>(null);

  const billing = calculateBillingSummary(organization, usage);
  const statementPreview = useMemo(
    () =>
      computeFinancialStatementData({
        properties,
        transactions,
        period: statementPeriod,
      }),
    [properties, transactions, statementPeriod]
  );

  async function loadSecurityLogs() {
    setSecLogsLoading(true);
    setSecLogsNote(null);
    try {
      const widgetIds = bots.map((b) => b.widgetId).join(',');
      const res = await optionalAuthFetch(`/api/security/logs?widgetIds=${encodeURIComponent(widgetIds)}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSecLogsNote(data?.error || 'Sign in to view server security audit events.');
        setSecLogs([]);
        return;
      }
      const data = (await res.json()) as { logs?: SecurityLogItem[] };
      setSecLogs(data.logs ?? []);
    } catch {
      setSecLogsNote('Unable to load security logs right now.');
    } finally {
      setSecLogsLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'security') {
      void loadSecurityLogs();
    }
  }, [tab]);

  function handleExport(kind: 'statement_csv' | 'statement_pdf' | 'listings_csv' | 'listings_pdf') {
    let file = '';
    if (kind === 'statement_csv') {
      file = downloadFinancialStatementCsv({
        organization,
        properties,
        transactions,
        usage,
        period: statementPeriod,
      });
    } else if (kind === 'statement_pdf') {
      file = downloadFinancialStatementPdf({
        organization,
        properties,
        transactions,
        usage,
        period: statementPeriod,
      });
    } else if (kind === 'listings_csv') {
      file = downloadPropertyListingsCsv({
        organization,
        properties,
        filterSummary: 'All portfolio properties',
      });
    } else {
      file = downloadPropertyListingsPdf({
        organization,
        properties,
        filterSummary: 'All portfolio properties',
      });
    }
    const msg = `Downloaded ${file}`;
    setExportStatus(msg);
    onNotifyExport?.(msg);
  }

  async function handleSave(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!businessName.trim() || !ownerName.trim()) return;
    setSaving(true);
    try {
      await onSaveSettings({
        businessName,
        ownerName,
        contactEmail,
        contactPhone,
        currency,
        timezone,
        notifySales,
        notifyPayments,
        notifyUsage,
        aiSettings,
        securitySettings,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl animate-panel-in">
      {/* Account & Workspace Card */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-[#111318]">
            {organization.ownerName}
          </h2>
          <p className="text-xs text-[#6E7785]">
            {workspaceMode === 'cloud' ? userEmail : 'Local demo workspace'}
            <span className="mx-1.5 text-[#D1D5DB]" aria-hidden="true">
              ·
            </span>
            <span>{organization.businessName}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {workspaceMode === 'demo' ? (
            <>
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#D1D5DB] text-[#4E5663] rounded-lg hover:text-[#111318] hover:bg-[#F8F9FA] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset demo</span>
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Log out</span>
            </button>
          )}
        </div>
      </section>

      {/* Settings Tabs */}
      <div className="flex items-center overflow-x-auto">
        <div className="inline-flex items-center gap-1 p-1 bg-[#ECEEF1] rounded-lg" role="tablist" aria-label="Settings sections">
          {(
            [
              { id: 'general', label: 'Account & Profile', icon: Sliders },
              { id: 'ai', label: 'AI Configuration', icon: Cpu },
              { id: 'billing', label: 'Usage & Billing', icon: CreditCard },
              { id: 'security', label: 'Security & Logs', icon: ShieldCheck },
              { id: 'exports', label: 'Reports & Exports', icon: FileSpreadsheet },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  tab === item.id ? 'bg-white text-[#111318] shadow-xs' : 'text-[#4E5663] hover:text-[#111318]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* General Profile Form */}
      {tab === 'general' && (
        <form onSubmit={handleSave} className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-[#111318]">Business &amp; account settings</h3>
            <p className="text-xs text-[#6E7785] mt-0.5">
              These details personalize your dashboard, AI replies, and currency formatting.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-owner" className="block text-xs font-medium text-[#4E5663] mb-1">
                Owner name
              </label>
              <input
                id="prof-owner"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>

            <div>
              <label htmlFor="prof-biz" className="block text-xs font-medium text-[#4E5663] mb-1">
                Business name
              </label>
              <input
                id="prof-biz"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>

            <div>
              <label htmlFor="prof-email" className="block text-xs font-medium text-[#4E5663] mb-1">
                Business email
              </label>
              <input
                id="prof-email"
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>

            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-[#4E5663] mb-1">
                Business phone
              </label>
              <input
                id="prof-phone"
                type="text"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>

            <div>
              <label htmlFor="prof-currency" className="block text-xs font-medium text-[#4E5663] mb-1">
                Currency
              </label>
              <select
                id="prof-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg bg-white focus:outline-none focus:border-[#111318]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prof-tz" className="block text-xs font-medium text-[#4E5663] mb-1">
                Timezone
              </label>
              <input
                id="prof-tz"
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#D1D5DB] rounded-lg focus:outline-none focus:border-[#111318]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#F1F3F5] space-y-3">
            <h4 className="text-xs font-semibold text-[#111318]">Notification preferences</h4>
            <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
              <span>Notify when a property sale or reservation closes</span>
              <input
                type="checkbox"
                checked={notifySales}
                onChange={(e) => setNotifySales(e.target.checked)}
                className="w-4 h-4 accent-[#111318]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
              <span>Notify on payment receipts and outstanding balance updates</span>
              <input
                type="checkbox"
                checked={notifyPayments}
                onChange={(e) => setNotifyPayments(e.target.checked)}
                className="w-4 h-4 accent-[#111318]"
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
              <span>Alert when monthly AI usage passes 80% of plan allowance</span>
              <input
                type="checkbox"
                checked={notifyUsage}
                onChange={(e) => setNotifyUsage(e.target.checked)}
                className="w-4 h-4 accent-[#111318]"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#F1F3F5]">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save changes'}
            </button>
          </div>
        </form>
      )}

      {/* AI Configuration */}
      {tab === 'ai' && (
        <form onSubmit={handleSave} className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-[#111318]">Per-client AI infrastructure</h3>
            <p className="text-xs text-[#6E7785] mt-0.5">
              Groq runs as primary inference with automatic OpenRouter fallback. Server API keys are never exposed in client code.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ai-groq-model" className="block text-xs font-medium text-[#4E5663] mb-1">
                Primary Groq model
              </label>
              <select
                id="ai-groq-model"
                value={aiSettings.groqModel}
                onChange={(e) => setAiSettings({ ...aiSettings, groqModel: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-white border border-[#D1D5DB] rounded-lg"
              >
                <option value="openai/gpt-oss-20b">openai/gpt-oss-20b</option>
                <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
                <option value="llama-3.1-8b-instant">llama-3.1-8b-instant</option>
                <option value="mixtral-8x7b-32768">mixtral-8x7b-32768</option>
              </select>
            </div>

            <div>
              <label htmlFor="ai-or-model" className="block text-xs font-medium text-[#4E5663] mb-1">
                OpenRouter fallback model
              </label>
              <input
                id="ai-or-model"
                type="text"
                value={aiSettings.openRouterModel}
                onChange={(e) => setAiSettings({ ...aiSettings, openRouterModel: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="ai-default-temp" className="text-xs font-medium text-[#4E5663]">
                  Default temperature
                </label>
                <span className="text-xs font-mono text-[#111318] tabular-nums">
                  {aiSettings.defaultTemperature.toFixed(1)}
                </span>
              </div>
              <input
                id="ai-default-temp"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={aiSettings.defaultTemperature}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, defaultTemperature: Number(e.target.value) })
                }
                className="w-full h-10 accent-[#111318]"
              />
            </div>

            <div>
              <label htmlFor="ai-msg-limit" className="block text-xs font-medium text-[#4E5663] mb-1">
                Monthly widget message cap
              </label>
              <input
                id="ai-msg-limit"
                type="number"
                min={100}
                max={500000}
                value={aiSettings.monthlyMessageLimit}
                onChange={(e) =>
                  setAiSettings({ ...aiSettings, monthlyMessageLimit: Number(e.target.value) })
                }
                className="w-full h-10 px-3 text-sm font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>
          </div>

          <div className="p-4 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg text-xs text-[#4E5663] space-y-1">
            <div>
              <span className="font-semibold text-[#111318]">Server provider status:</span>{' '}
              {aiStatus?.groqConfigured ? 'Groq key configured' : 'GROQ_API_KEY not set'} ·{' '}
              {aiStatus?.openRouterConfigured ? 'OpenRouter key configured' : 'OPENROUTER_API_KEY not set'}
            </div>
            <div>{aiStatus?.message}</div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#F1F3F5]">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save AI configuration'}
            </button>
          </div>
        </form>
      )}

      {/* Subscription, Billing & AI Usage */}
      {tab === 'billing' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Subscription &amp; billing</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">{organization.planName}</p>
            </div>
            <dl className="divide-y divide-[#F1F3F5] text-sm">
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#4E5663]">One-time setup fee</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  {formatCurrency(organization.setupFee, 'USD')}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#4E5663]">Monthly subscription</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  {formatCurrency(organization.monthlyFee, 'USD')} / mo
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#4E5663]">Included AI messages</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  {organization.includedMessages.toLocaleString()} / mo
                </dd>
              </div>
              <div className="py-2.5 flex justify-between">
                <dt className="text-[#4E5663]">Overage rate</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  ${organization.overagePerMessage.toFixed(2)} / msg
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">AI usage statistics</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">Billing cycle: {usage.monthKey}</p>
            </div>

            <div className="space-y-2">
              <div className="flex items-end justify-between">
                <span className="font-display text-2xl font-semibold text-[#111318] tabular-nums">
                  {billing.messagesUsed.toLocaleString()}
                </span>
                <span className="text-xs text-[#6E7785] tabular-nums">
                  of {billing.includedMessages.toLocaleString()} included ({billing.utilizationPercent}%)
                </span>
              </div>
              <div className="h-2 w-full bg-[#F1F3F5] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    billing.status === 'overage'
                      ? 'bg-[#B91C1C]'
                      : billing.status === 'approaching_limit'
                        ? 'bg-[#B45309]'
                        : 'bg-[#0F766E]'
                  }`}
                  style={{ width: `${billing.utilizationPercent}%` }}
                />
              </div>
            </div>

            <dl className="divide-y divide-[#F1F3F5] text-xs pt-1">
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">Groq primary calls</dt>
                <dd className="font-mono text-[#111318] tabular-nums">{usage.groqCalls}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">OpenRouter fallback calls</dt>
                <dd className="font-mono text-[#111318] tabular-nums">{usage.openRouterFallbackCalls}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">Local preview calls</dt>
                <dd className="font-mono text-[#111318] tabular-nums">{usage.localPreviewCalls}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">Projected monthly total</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  ${billing.projectedMonthlyTotal.toFixed(2)}
                </dd>
              </div>
            </dl>
          </div>
        </section>
      )}

      {/* Security & Audit Logs */}
      {tab === 'security' && (
        <div className="space-y-6">
          <form onSubmit={handleSave} className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-[#111318]">Widget &amp; tenant security controls</h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Server-side enforcement rules protecting embedded chatbots, lead endpoints, and multi-tenant isolation.
              </p>
            </div>

            <div className="space-y-3">
              <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                <span>Enforce strict per-chatbot domain allowlist on all widget requests</span>
                <input
                  type="checkbox"
                  checked={securitySettings.enforceDomainAllowlist}
                  onChange={(e) =>
                    setSecuritySettings({ ...securitySettings, enforceDomainAllowlist: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#111318]"
                />
              </label>
              <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                <span>Reject cross-origin calls missing verified Origin / Referer headers</span>
                <input
                  type="checkbox"
                  checked={securitySettings.requireOriginHeader}
                  onChange={(e) =>
                    setSecuritySettings({ ...securitySettings, requireOriginHeader: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#111318]"
                />
              </label>
              <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                <span>Enable honeypot &amp; duplicate-lead cooldown spam protection</span>
                <input
                  type="checkbox"
                  checked={securitySettings.spamProtectionEnabled}
                  onChange={(e) =>
                    setSecuritySettings({ ...securitySettings, spamProtectionEnabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#111318]"
                />
              </label>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#F1F3F5]">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save security settings'}
              </button>
            </div>
          </form>

          <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#111318]">Security &amp; domain event log</h3>
                <p className="text-xs text-[#6E7785] mt-0.5">
                  Recent domain blocks, spam rejections, duplicate lead blocks, and verified installs.
                </p>
              </div>
              <button
                type="button"
                onClick={loadSecurityLogs}
                disabled={secLogsLoading}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${secLogsLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            {secLogsNote && (
              <div className="p-3 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg text-xs text-[#4E5663]">
                {secLogsNote}
              </div>
            )}

            {secLogs.length === 0 && !secLogsNote ? (
              <p className="text-xs text-[#6E7785] py-4">No security events recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#F1F3F5] text-xs">
                {secLogs.slice(0, 15).map((ev) => (
                  <div key={ev.id} className="py-2.5 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="font-medium text-[#111318]">
                        <span className="font-mono text-[11px] uppercase mr-2">{ev.type}</span>
                        {ev.detail}
                      </div>
                      <div className="text-[#6E7785]">
                        {ev.widgetId ? `Bot: ${ev.widgetId}` : 'System'}
                        {ev.origin ? ` · Origin: ${ev.origin}` : ''}
                      </div>
                    </div>
                    <span className="text-[#86909C] tabular-nums shrink-0">
                      {formatRelativeDate(ev.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Financial Statements & Property Listings Export Center */}
      {tab === 'exports' && (
        <section
          aria-labelledby="profile-exports-heading"
          className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 id="profile-exports-heading" className="text-base font-semibold text-[#111318]">
                Financial statements &amp; reports
              </h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Download formatted CSV spreadsheets or presentation-ready PDF reports from live records.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="statement-period-select" className="text-xs font-medium text-[#4E5663]">
                Statement period
              </label>
              <select
                id="statement-period-select"
                value={statementPeriod}
                onChange={(e) => setStatementPeriod(e.target.value as StatementPeriod)}
                className="h-9 px-3 text-xs font-medium bg-white border border-[#D5DAE2] rounded-lg text-[#111318] focus:outline-none focus:border-[#111318]"
              >
                <option value="all">All time</option>
                <option value="this_month">This month</option>
                <option value="last_30_days">Last 30 days</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3.5 py-2.5">
              <div className="text-[11px] text-[#6E7785]">Portfolio valuation</div>
              <div className="text-sm font-semibold text-[#111318] tabular-nums mt-0.5">
                {formatCurrency(statementPreview.totalValuation, organization.currency)}
              </div>
            </div>
            <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3.5 py-2.5">
              <div className="text-[11px] text-[#6E7785]">Collected payments</div>
              <div className="text-sm font-semibold text-[#0F766E] tabular-nums mt-0.5">
                {formatCurrency(statementPreview.collectedPayments, organization.currency)}
              </div>
            </div>
            <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3.5 py-2.5">
              <div className="text-[11px] text-[#6E7785]">Period net inflow</div>
              <div className="text-sm font-semibold text-[#111318] tabular-nums mt-0.5">
                {formatCurrency(statementPreview.netSettledInflow, organization.currency)}
              </div>
            </div>
            <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3.5 py-2.5">
              <div className="text-[11px] text-[#6E7785]">Records included</div>
              <div className="text-sm font-semibold text-[#111318] tabular-nums mt-0.5">
                {statementPreview.totalProperties} listings · {statementPreview.filteredTransactions.length} tx
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[#FAFAFB] border border-[#E4E7EB] rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111318]">
                  <FileText className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
                  <span>Detailed financial statement</span>
                </div>
                <p className="text-xs text-[#6E7785] leading-relaxed">
                  Includes executive KPIs, revenue &amp; balance breakdown by property, SaaS usage, and the {statementPreview.periodLabel.toLowerCase()} transaction ledger.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('statement_csv')}
                  aria-label="Download Financial Statement CSV"
                  className="flex-1 min-w-[130px] h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-white border border-[#D5DAE2] text-[#111318] rounded-lg hover:border-[#111318] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('statement_pdf')}
                  aria-label="Download Financial Statement PDF"
                  className="flex-1 min-w-[130px] h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>

            <div className="bg-[#FAFAFB] border border-[#E4E7EB] rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111318]">
                  <Building2 className="w-4 h-4 text-[#111318]" aria-hidden="true" />
                  <span>Property listings report</span>
                </div>
                <p className="text-xs text-[#6E7785] leading-relaxed">
                  Complete portfolio directory with asking prices, collected amounts, remaining balances, buyer &amp; seller contacts, and photo counts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('listings_csv')}
                  aria-label="Download Property Listings CSV"
                  className="flex-1 min-w-[130px] h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-white border border-[#D5DAE2] text-[#111318] rounded-lg hover:border-[#111318] transition-colors cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('listings_pdf')}
                  aria-label="Download Property Listings PDF"
                  className="flex-1 min-w-[130px] h-9 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>
          </div>

          {exportStatus && (
            <p role="status" className="text-xs text-[#0F766E] font-medium">
              {exportStatus}
            </p>
          )}
        </section>
      )}
    </div>
  );
};
