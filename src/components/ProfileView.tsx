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
import {
  Button,
  Card,
  FieldLabel,
  Input,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  StatusTag,
} from './ui';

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
  onNavigateHealth?: () => void;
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
  onNavigateHealth,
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
      openRouterModel: 'openrouter/free',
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
      const res = await optionalAuthFetch(
        `/api/security/logs?widgetIds=${encodeURIComponent(widgetIds)}`
      );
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
      <PageHeader
        eyebrow="Workspace configuration"
        title="Settings"
        description="Manage brokerage profile, AI providers, usage & billing, domain security, and downloadable reports."
      />

      {/* Account & Workspace Card */}
      <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-[#111318]">
              {organization.ownerName}
            </h2>
            <StatusTag tone={workspaceMode === 'cloud' ? 'success' : 'neutral'}>
              {workspaceMode === 'cloud' ? 'Cloud account' : 'Demo mode'}
            </StatusTag>
          </div>
          <p className="text-xs text-[#6E7785]">
            {workspaceMode === 'cloud' ? userEmail : 'Local demo workspace'}
            <span className="mx-1.5 text-[#D1D5DB]" aria-hidden="true">
              ·
            </span>
            <span>{organization.businessName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {workspaceMode === 'demo' ? (
            <>
              <Button
                variant="secondary"
                leadingIcon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={onResetDemo}
              >
                Reset demo
              </Button>
              <Button
                variant="primary"
                leadingIcon={<LogIn className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={onSignIn}
              >
                Sign in with Google
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              leadingIcon={<LogOut className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={onSignOut}
            >
              Log out
            </Button>
          )}
        </div>
      </Card>

      {/* Settings Tabs */}
      <div className="overflow-x-auto pb-1">
        <SegmentedTabs
          ariaLabel="Settings sections"
          value={tab}
          onChange={(val) => setTab(val)}
          options={[
            {
              id: 'general',
              label: 'Account & Profile',
              icon: <Sliders className="w-3.5 h-3.5" aria-hidden="true" />,
            },
            {
              id: 'ai',
              label: 'AI Configuration',
              icon: <Cpu className="w-3.5 h-3.5" aria-hidden="true" />,
            },
            {
              id: 'billing',
              label: 'Usage & Billing',
              icon: <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />,
            },
            {
              id: 'security',
              label: 'Security & Logs',
              icon: <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />,
            },
            {
              id: 'exports',
              label: 'Reports & Exports',
              icon: <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />,
            },
          ]}
        />
      </div>

      {/* General Profile Form */}
      {tab === 'general' && (
        <Card padding="lg">
          <form onSubmit={handleSave} className="space-y-6">
            <SectionHeader
              title="Business & account settings"
              description="These details personalize your dashboard, branded site, AI replies, and currency formatting."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="prof-owner">Owner name</FieldLabel>
                <Input
                  id="prof-owner"
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  required
                />
              </div>

              <div>
                <FieldLabel htmlFor="prof-biz">Business name</FieldLabel>
                <Input
                  id="prof-biz"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  required
                />
              </div>

              <div>
                <FieldLabel htmlFor="prof-email">Business email</FieldLabel>
                <Input
                  id="prof-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="prof-phone">Business phone</FieldLabel>
                <Input
                  id="prof-phone"
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <FieldLabel htmlFor="prof-currency">Currency</FieldLabel>
                <Select
                  id="prof-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="prof-tz">Timezone</FieldLabel>
                <Input
                  id="prof-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
            </div>

            <div className="pt-4 border-t border-[#F1F3F5] space-y-3">
              <h3 className="text-xs font-semibold text-[#111318]">Notification preferences</h3>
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

            <div className="pt-4 border-t border-[#F1F3F5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#4E5663]">
                <span className="font-semibold text-[#111318] block">
                  Business Care &amp; Privacy Controls
                </span>
                <span>
                  Manage proactive health monitoring, alert digest frequency, and diagnostics sharing.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onNavigateHealth && (
                  <Button variant="secondary" onClick={onNavigateHealth}>
                    Open Business Health
                  </Button>
                )}
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save changes'}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* AI Configuration */}
      {tab === 'ai' && (
        <Card padding="lg">
          <form onSubmit={handleSave} className="space-y-6">
            <SectionHeader
              title="Per-client AI infrastructure"
              description="Groq runs as primary inference with automatic OpenRouter fallback. Server API keys are never exposed in client code."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="ai-groq-model">Primary Groq model</FieldLabel>
                <Select
                  id="ai-groq-model"
                  value={aiSettings.groqModel}
                  onChange={(e) => setAiSettings({ ...aiSettings, groqModel: e.target.value })}
                >
                  <option value="openai/gpt-oss-20b">openai/gpt-oss-20b</option>
                  <option value="llama-3.3-70b-versatile">llama-3.3-70b-versatile</option>
                  <option value="llama-3.1-8b-instant">llama-3.1-8b-instant</option>
                  <option value="mixtral-8x7b-32768">mixtral-8x7b-32768</option>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="ai-or-model">OpenRouter fallback model</FieldLabel>
                <Input
                  id="ai-or-model"
                  type="text"
                  value={aiSettings.openRouterModel}
                  onChange={(e) =>
                    setAiSettings({ ...aiSettings, openRouterModel: e.target.value })
                  }
                  className="font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="ai-default-temp"
                    className="text-xs font-medium text-[#4E5663]"
                  >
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
                  className="w-full h-9.5 accent-[#111318]"
                />
              </div>

              <div>
                <FieldLabel htmlFor="ai-msg-limit">Monthly widget message cap</FieldLabel>
                <Input
                  id="ai-msg-limit"
                  type="number"
                  min={100}
                  max={500000}
                  value={aiSettings.monthlyMessageLimit}
                  onChange={(e) =>
                    setAiSettings({
                      ...aiSettings,
                      monthlyMessageLimit: Number(e.target.value),
                    })
                  }
                  className="font-mono"
                />
              </div>
            </div>

            <div className="p-4 bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg text-xs text-[#4E5663] space-y-1">
              <div>
                <span className="font-semibold text-[#111318]">Server provider status:</span>{' '}
                {aiStatus?.groqConfigured
                  ? `Groq configured (${aiStatus.groqModel || 'Configuration incomplete'})`
                  : 'GROQ_API_KEY not set'}{' '}
                ·{' '}
                {aiStatus?.openRouterConfigured
                  ? `OpenRouter configured (${aiStatus.openRouterModel || 'Configuration incomplete'})`
                  : 'OPENROUTER_API_KEY not set'}
              </div>
              <div>{aiStatus?.configError || aiStatus?.message}</div>
            </div>

            <div className="flex justify-end pt-2 border-t border-[#F1F3F5]">
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save AI configuration'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Subscription, Billing & AI Usage */}
      {tab === 'billing' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card padding="lg" className="space-y-4">
            <SectionHeader title="Subscription & billing" description={organization.planName} />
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
          </Card>

          <Card padding="lg" className="space-y-4">
            <SectionHeader
              title="AI usage statistics"
              description={`Billing cycle: ${usage.monthKey}`}
            />

            <div className="space-y-2">
              <div className="flex items-end justify-between">
                <span className="font-display text-2xl font-semibold text-[#111318] tabular-nums">
                  {billing.messagesUsed.toLocaleString()}
                </span>
                <span className="text-xs text-[#6E7785] tabular-nums">
                  of {billing.includedMessages.toLocaleString()} included ({billing.utilizationPercent}
                  %)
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
                <dd className="font-mono text-[#111318] tabular-nums">
                  {usage.openRouterFallbackCalls}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">Local preview calls</dt>
                <dd className="font-mono text-[#111318] tabular-nums">
                  {usage.localPreviewCalls}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#4E5663]">Projected monthly total</dt>
                <dd className="font-mono font-medium text-[#111318] tabular-nums">
                  ${billing.projectedMonthlyTotal.toFixed(2)}
                </dd>
              </div>
            </dl>
          </Card>
        </section>
      )}

      {/* Security & Audit Logs */}
      {tab === 'security' && (
        <div className="space-y-6">
          <Card padding="lg">
            <form onSubmit={handleSave} className="space-y-5">
              <SectionHeader
                title="Widget & tenant security controls"
                description="Server-side enforcement rules protecting embedded chatbots, lead endpoints, and multi-tenant isolation."
              />

              <div className="space-y-3">
                <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                  <span>Enforce strict per-chatbot domain allowlist on all widget requests</span>
                  <input
                    type="checkbox"
                    checked={securitySettings.enforceDomainAllowlist}
                    onChange={(e) =>
                      setSecuritySettings({
                        ...securitySettings,
                        enforceDomainAllowlist: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#111318]"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                  <span>
                    Reject cross-origin calls missing verified Origin / Referer headers
                  </span>
                  <input
                    type="checkbox"
                    checked={securitySettings.requireOriginHeader}
                    onChange={(e) =>
                      setSecuritySettings({
                        ...securitySettings,
                        requireOriginHeader: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#111318]"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-sm text-[#4E5663] cursor-pointer">
                  <span>
                    Enable honeypot &amp; duplicate-lead cooldown spam protection
                  </span>
                  <input
                    type="checkbox"
                    checked={securitySettings.spamProtectionEnabled}
                    onChange={(e) =>
                      setSecuritySettings({
                        ...securitySettings,
                        spamProtectionEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#111318]"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-2 border-t border-[#F1F3F5]">
                <Button type="submit" variant="primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save security settings'}
                </Button>
              </div>
            </form>
          </Card>

          <Card padding="lg" className="space-y-4">
            <SectionHeader
              title="Security & domain event log"
              description="Recent domain blocks, spam rejections, duplicate lead blocks, and verified installs."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={loadSecurityLogs}
                  disabled={secLogsLoading}
                  leadingIcon={
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${secLogsLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  }
                >
                  Refresh
                </Button>
              }
            />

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
          </Card>
        </div>
      )}

      {/* Financial Statements & Property Listings Export Center */}
      {tab === 'exports' && (
        <Card padding="lg" aria-labelledby="profile-exports-heading" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 id="profile-exports-heading" className="text-base font-semibold text-[#111318]">
                Financial statements &amp; reports
              </h3>
              <p className="text-xs text-[#6E7785] mt-0.5">
                Download formatted CSV spreadsheets or presentation-ready PDF reports from live records.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="statement-period-select"
                className="text-xs font-medium text-[#4E5663] whitespace-nowrap"
              >
                Statement period
              </label>
              <Select
                id="statement-period-select"
                value={statementPeriod}
                onChange={(e) => setStatementPeriod(e.target.value as StatementPeriod)}
                className="w-auto min-w-[140px] h-9 text-xs font-medium"
              >
                <option value="all">All time</option>
                <option value="this_month">This month</option>
                <option value="last_30_days">Last 30 days</option>
              </Select>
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
                {statementPreview.totalProperties} listings ·{' '}
                {statementPreview.filteredTransactions.length} tx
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
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleExport('statement_csv')}
                  aria-label="Download Financial Statement CSV"
                  leadingIcon={
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                  }
                  className="flex-1 min-w-[130px]"
                >
                  Download CSV
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleExport('statement_pdf')}
                  aria-label="Download Financial Statement PDF"
                  leadingIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                  className="flex-1 min-w-[130px]"
                >
                  Download PDF
                </Button>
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
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleExport('listings_csv')}
                  aria-label="Download Property Listings CSV"
                  leadingIcon={
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                  }
                  className="flex-1 min-w-[130px]"
                >
                  Download CSV
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => handleExport('listings_pdf')}
                  aria-label="Download Property Listings PDF"
                  leadingIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                  className="flex-1 min-w-[130px]"
                >
                  Download PDF
                </Button>
              </div>
            </div>
          </div>

          {exportStatus && (
            <p role="status" className="text-xs text-[#0F766E] font-medium">
              {exportStatus}
            </p>
          )}
        </Card>
      )}
    </div>
  );
};
