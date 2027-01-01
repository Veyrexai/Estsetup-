import React, { useEffect, useState } from 'react';
import { Activity, Globe, ShieldCheck } from 'lucide-react';
import type {
  AdminOverviewResponse,
  Organization,
  PlatformOrgSummary,
  SubscriptionStatus,
  UsageMetric,
} from '../types/domain';
import { optionalAuthFetch } from '../lib/firebase';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';

interface AdminDashboardViewProps {
  currentOrg: Organization;
  usage: UsageMetric;
  propertyCount: number;
  leadsCount: number;
  userEmail: string | null;
  onSignIn: () => void;
  onShowToast: (text: string, tone?: 'success' | 'error') => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentOrg,
  usage,
  propertyCount,
  leadsCount,
  userEmail,
  onSignIn,
  onShowToast,
}) => {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [orgStatuses, setOrgStatuses] = useState<Record<string, SubscriptionStatus>>({});
  const [loading, setLoading] = useState(true);

  const [planName, setPlanName] = useState(currentOrg.planName);
  const [setupFee, setSetupFee] = useState(currentOrg.setupFee);
  const [monthlyFee, setMonthlyFee] = useState(currentOrg.monthlyFee);
  const [includedMessages, setIncludedMessages] = useState(currentOrg.includedMessages);
  const [overagePerMessage, setOveragePerMessage] = useState(currentOrg.overagePerMessage);
  const [savingPricing, setSavingPricing] = useState(false);

  useEffect(() => {
    let active = true;
    optionalAuthFetch('/api/admin/overview')
      .then((res) => res.json())
      .then((data: AdminOverviewResponse) => {
        if (!active) return;
        setOverview(data);
        setPlanName(data.pricing.planName);
        setSetupFee(data.pricing.setupFee);
        setMonthlyFee(data.pricing.monthlyFee);
        setIncludedMessages(data.pricing.includedMessages);
        setOveragePerMessage(data.pricing.overagePerMessage);
      })
      .catch(() => {
        if (!active) return;
        setOverview(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userEmail]);

  const organizations: PlatformOrgSummary[] = [
    {
      id: currentOrg.id,
      businessName: currentOrg.businessName,
      ownerName: currentOrg.ownerName,
      contactEmail: currentOrg.contactEmail || userEmail || 'local-demo',
      planName: currentOrg.planName,
      subscriptionStatus: orgStatuses[currentOrg.id] ?? currentOrg.subscriptionStatus ?? 'active',
      monthlyFee: currentOrg.monthlyFee,
      includedMessages: currentOrg.includedMessages,
      messagesUsed: usage.messagesUsed,
      widgetCount: 1,
      propertyCount,
      leadsCount,
      lastActiveAt: usage.updatedAt,
    },
  ];

  const totalMrr = organizations
    .filter((o) => o.subscriptionStatus !== 'suspended')
    .reduce((sum, o) => sum + o.monthlyFee, 0);

  function toggleSuspend(orgId: string) {
    const current = orgStatuses[orgId] ?? 'active';
    const next: SubscriptionStatus = current === 'suspended' ? 'active' : 'suspended';
    setOrgStatuses((prev) => ({ ...prev, [orgId]: next }));
    onShowToast(next === 'suspended' ? 'Organization suspended in session.' : 'Organization reactivated.');
  }

  async function handleSavePricing(e: React.FormEvent) {
    e.preventDefault();
    setSavingPricing(true);
    try {
      const res = await optionalAuthFetch('/api/admin/pricing', {
        method: 'POST',
        body: JSON.stringify({
          planName,
          setupFee: Number(setupFee),
          monthlyFee: Number(monthlyFee),
          includedMessages: Number(includedMessages),
          overagePerMessage: Number(overagePerMessage),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data?.error || 'Platform admin sign-in required to update pricing.', 'error');
        return;
      }
      onShowToast('Platform pricing updated.');
    } catch {
      onShowToast('Could not update pricing.', 'error');
    } finally {
      setSavingPricing(false);
    }
  }

  const authorized = Boolean(overview?.authorized);

  return (
    <div className="space-y-6 animate-panel-in">
      {/* Authorization Banner */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`w-5 h-5 mt-0.5 shrink-0 ${authorized ? 'text-[#0F766E]' : 'text-[#B45309]'}`}
            aria-hidden="true"
          />
          <div>
            <h2 className="text-sm font-semibold text-[#111318]">
              {authorized
                ? 'Platform administrator verified'
                : 'Read-only preview — platform admin sign-in required for global mutations'}
            </h2>
            <p className="text-xs text-[#6E7785] mt-0.5">
              {authorized
                ? `Signed in as ${userEmail}. Server verifies platform admin token on every pricing and control call.`
                : 'Sign in with a verified platform administrator account (PLATFORM_ADMIN_EMAILS) to view telemetry and manage pricing.'}
            </p>
          </div>
        </div>
        {!authorized && (
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2 text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] cursor-pointer whitespace-nowrap"
          >
            Admin sign in
          </button>
        )}
      </section>

      {/* Platform KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Active workspace MRR', value: formatCurrency(totalMrr, 'USD'), sub: `${organizations.length} active org shown` },
          {
            label: 'Est. infra cost / mo',
            value: authorized && overview ? `$${overview.estimatedInfraCostMonthly.toFixed(2)}` : 'Admin only',
            sub: authorized ? 'Base compute + API estimate' : 'Verify admin to view',
          },
          {
            label: 'AI requests logged',
            value: authorized ? String(overview?.providerHealth.totalRequests ?? 0) : 'Admin only',
            sub: authorized ? `${overview?.providerHealth.fallbackCount ?? 0} OpenRouter fallbacks` : 'Protected telemetry',
          },
          {
            label: 'API errors (session)',
            value: authorized ? String(overview?.providerHealth.errorCount ?? 0) : 'Admin only',
            sub: authorized
              ? overview?.providerHealth.avgLatencyMs ? `Avg ${overview.providerHealth.avgLatencyMs}ms` : 'No live calls yet'
              : 'Protected telemetry',
          },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E4E7EB] rounded-xl p-5 space-y-2">
            <span className="text-xs font-medium text-[#6E7785]">{kpi.label}</span>
            <div className="font-display text-2xl font-semibold text-[#111318] tabular-nums">{kpi.value}</div>
            <div className="text-xs text-[#6E7785]">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Registered Organizations */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl overflow-x-auto">
        <div className="px-6 py-4 border-b border-[#E4E7EB]">
          <h3 className="text-base font-semibold text-[#111318]">Registered organizations</h3>
          <p className="text-xs text-[#6E7785] mt-0.5">
            Live client accounts synced to your current session
          </p>
        </div>
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-[#E4E7EB] text-xs font-medium text-[#6E7785]">
              <th className="py-3 px-4">Organization</th>
              <th className="py-3 px-4">Plan · Fee</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Usage</th>
              <th className="py-3 px-4">Records</th>
              <th className="py-3 px-4 text-right">Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F3F5] text-sm">
            {organizations.map((org) => (
              <tr key={org.id}>
                <td className="py-3.5 px-4">
                  <div className="font-medium text-[#111318]">{org.businessName}</div>
                  <div className="text-xs text-[#6E7785]">
                    {org.ownerName} · {org.contactEmail}
                  </div>
                </td>
                <td className="py-3.5 px-4 text-xs text-[#4E5663]">
                  {org.planName} · ${org.monthlyFee}/mo
                </td>
                <td className="py-3.5 px-4 text-xs">
                  <span
                    className={
                      org.subscriptionStatus === 'suspended'
                        ? 'text-[#B91C1C] font-medium'
                        : 'text-[#0F766E] font-medium'
                    }
                  >
                    {org.subscriptionStatus === 'suspended' ? 'Suspended' : 'Active'}
                  </span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-[#111318] tabular-nums">
                  {org.messagesUsed} / {org.includedMessages}
                </td>
                <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">
                  {org.propertyCount} props · {org.leadsCount} leads
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSuspend(org.id)}
                    className="px-3 py-1.5 text-xs font-medium border border-[#D1D5DB] rounded-lg hover:bg-[#F8F9FA] cursor-pointer"
                  >
                    {org.subscriptionStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* AI Provider Health + Pricing Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#111318]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#111318]">AI provider health</h3>
          </div>
          {loading ? (
            <p className="text-xs text-[#6E7785]">Checking provider telemetry...</p>
          ) : (
            <div className="space-y-4">
              <dl className="divide-y divide-[#F1F3F5] text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">Groq primary ({overview?.providerHealth.groqModel})</dt>
                  <dd className={overview?.providerHealth.groqConfigured ? 'text-[#0F766E] font-medium' : 'text-[#B45309] font-medium'}>
                    {overview?.providerHealth.groqConfigured ? 'Configured' : 'Key missing'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#4E5663]">OpenRouter fallback ({overview?.providerHealth.openRouterModel})</dt>
                  <dd className={overview?.providerHealth.openRouterConfigured ? 'text-[#0F766E] font-medium' : 'text-[#B45309] font-medium'}>
                    {overview?.providerHealth.openRouterConfigured ? 'Configured' : 'Key missing'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-[#111318]">Recent inference events</h4>
                {(overview?.providerHealth.recentEvents ?? []).length === 0 ? (
                  <p className="text-xs text-[#6E7785]">No live Groq/OpenRouter events recorded yet in this server process.</p>
                ) : (
                  <div className="divide-y divide-[#F1F3F5] text-xs max-h-48 overflow-y-auto">
                    {overview?.providerHealth.recentEvents.map((ev) => (
                      <div key={ev.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {ev.provider} · {ev.agentContext} · {ev.status}
                        </span>
                        <span className="font-mono text-[#6E7785] tabular-nums shrink-0">
                          {ev.latencyMs}ms · {formatRelativeDate(ev.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        <form onSubmit={handleSavePricing} className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#111318]">Configurable platform pricing</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <label htmlFor="adm-plan" className="block font-medium text-[#4E5663] mb-1">
                Plan name
              </label>
              <input
                id="adm-plan"
                type="text"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                className="w-full h-9 px-3 border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="adm-setup" className="block font-medium text-[#4E5663] mb-1">
                Setup fee ($)
              </label>
              <input
                id="adm-setup"
                type="number"
                value={setupFee}
                onChange={(e) => setSetupFee(Number(e.target.value))}
                className="w-full h-9 px-3 font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="adm-monthly" className="block font-medium text-[#4E5663] mb-1">
                Monthly fee ($)
              </label>
              <input
                id="adm-monthly"
                type="number"
                value={monthlyFee}
                onChange={(e) => setMonthlyFee(Number(e.target.value))}
                className="w-full h-9 px-3 font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="adm-msgs" className="block font-medium text-[#4E5663] mb-1">
                Included messages
              </label>
              <input
                id="adm-msgs"
                type="number"
                value={includedMessages}
                onChange={(e) => setIncludedMessages(Number(e.target.value))}
                className="w-full h-9 px-3 font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="adm-overage" className="block font-medium text-[#4E5663] mb-1">
                Overage rate ($/msg)
              </label>
              <input
                id="adm-overage"
                type="number"
                step="0.01"
                value={overagePerMessage}
                onChange={(e) => setOveragePerMessage(Number(e.target.value))}
                className="w-full h-9 px-3 font-mono border border-[#D1D5DB] rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingPricing || !authorized}
            className="w-full py-2 text-xs font-medium bg-[#111318] text-white rounded-lg disabled:opacity-40 cursor-pointer"
          >
            {savingPricing ? 'Updating...' : authorized ? 'Save platform pricing' : 'Admin sign-in required'}
          </button>
        </form>
      </div>

      {/* Domain Architecture Readiness */}
      <section className="bg-white border border-[#E4E7EB] rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[#111318]">Domain routing configuration</h3>
        </div>
        <div className="divide-y divide-[#F1F3F5] text-xs">
          {(overview?.domains ?? []).map((d) => (
            <div key={d.host} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-mono font-semibold text-[#111318]">{d.host}</span>
                <span className="ml-2 text-[#6E7785]">{d.role}</span>
              </div>
              <span className="text-[#4E5663]">{d.description}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#6E7785]">
          Support desk: support@estsetup.com · Domains are prepared in host-routing middleware and activate automatically once DNS records are assigned.
        </p>
      </section>
    </div>
  );
};
