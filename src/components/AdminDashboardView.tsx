import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Globe,
  HeartPulse,
  LifeBuoy,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminOverviewResponse,
  ConsultationBooking,
  ConsultationStatus,
  Organization,
  PlatformOrgSummary,
  SubscriptionStatus,
  SupportCase,
  SupportCaseStatus,
  UsageMetric,
} from '../types/domain';
import { optionalAuthFetch } from '../lib/firebase';
import { formatCurrency, formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  FieldLabel,
  Input,
  KpiCard,
  Modal,
  PageHeader,
  SectionHeader,
  Select,
  StatusTag,
  Textarea,
} from './ui';

interface TenantHealthRow {
  orgId: string;
  businessName: string;
  ownerName: string;
  contactEmail: string;
  overallStatus: 'Strong' | 'Needs Attention' | 'Critical';
  onboardingCompletionPercent: number;
  openIssuesCount: number;
  criticalCount: number;
  highCount: number;
  unfollowedLeadsCount: number;
  errorCount7d: number;
  allowSupportDiagnostics: boolean;
  monitoringDisclosedAt: string;
  topSignals: Array<{
    ruleKey: string;
    severity: string;
    title: string;
    category: string;
    evidenceCount: number;
    recommendedAction: string;
  }>;
  lastSyncedAt: string;
}

interface AdminAuditLogRow {
  id: string;
  adminEmail: string;
  action: string;
  targetOrgId: string;
  detail: string;
  createdAt: string;
}

interface CustomerSuccessData {
  tenants: TenantHealthRow[];
  supportCases: SupportCase[];
  consultations: ConsultationBooking[];
  adminAuditLogs: AdminAuditLogRow[];
}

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

  const [csData, setCsData] = useState<CustomerSuccessData | null>(null);
  const [csLoading, setCsLoading] = useState(false);

  const [editingCase, setEditingCase] = useState<SupportCase | null>(null);
  const [caseStatus, setCaseStatus] = useState<SupportCaseStatus>('open');
  const [caseRep, setCaseRep] = useState('');
  const [caseHumanVerified, setCaseHumanVerified] = useState(false);
  const [caseNextAction, setCaseNextAction] = useState('');
  const [caseNote, setCaseNote] = useState('');
  const [caseSaving, setCaseSaving] = useState(false);

  const [editingBooking, setEditingBooking] = useState<ConsultationBooking | null>(null);
  const [bookingStatus, setBookingStatus] = useState<ConsultationStatus>('confirmed');
  const [bookingSpecialist, setBookingSpecialist] = useState('');
  const [bookingMeetingUrl, setBookingMeetingUrl] = useState('');
  const [bookingSaving, setBookingSaving] = useState(false);

  const loadCustomerSuccess = useCallback(async () => {
    setCsLoading(true);
    try {
      const res = await optionalAuthFetch('/api/admin/customer-success');
      if (!res.ok) {
        setCsData(null);
        return;
      }
      const data = (await res.json()) as CustomerSuccessData;
      setCsData({
        tenants: data.tenants ?? [],
        supportCases: data.supportCases ?? [],
        consultations: data.consultations ?? [],
        adminAuditLogs: data.adminAuditLogs ?? [],
      });
    } catch {
      setCsData(null);
    } finally {
      setCsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);

    fetch('/api/pricing')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.pricing) return;
        setPlanName(data.pricing.planName);
        setSetupFee(data.pricing.setupFee);
        setMonthlyFee(data.pricing.monthlyFee);
        setIncludedMessages(data.pricing.includedMessages);
        setOveragePerMessage(data.pricing.overagePerMessage);
      })
      .catch(() => {});

    if (!userEmail) {
      setOverview(null);
      setCsData(null);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    optionalAuthFetch('/api/admin/overview')
      .then(async (res) => {
        if (!res.ok) {
          return null;
        }
        return (await res.json()) as AdminOverviewResponse;
      })
      .then((data) => {
        if (!active) return;
        if (!data || !data.authorized) {
          setOverview(null);
          setCsData(null);
          return;
        }
        setOverview(data);
        setPlanName(data.pricing.planName);
        setSetupFee(data.pricing.setupFee);
        setMonthlyFee(data.pricing.monthlyFee);
        setIncludedMessages(data.pricing.includedMessages);
        setOveragePerMessage(data.pricing.overagePerMessage);
        void loadCustomerSuccess();
      })
      .catch(() => {
        if (!active) return;
        setOverview(null);
        setCsData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userEmail, loadCustomerSuccess]);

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
    onShowToast(
      next === 'suspended' ? 'Organization suspended in session.' : 'Organization reactivated.'
    );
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
        onShowToast(
          data?.error || 'Platform admin sign-in required to update pricing.',
          'error'
        );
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

  function openCaseEditor(sc: SupportCase) {
    setEditingCase(sc);
    setCaseStatus(sc.status);
    setCaseRep(sc.assignedRep || userEmail || 'Customer Success Lead');
    setCaseHumanVerified(sc.humanVerified);
    setCaseNextAction(sc.recommendedNextAction);
    setCaseNote('');
  }

  async function handleSaveCaseUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCase) return;
    setCaseSaving(true);
    try {
      const res = await optionalAuthFetch(
        `/api/admin/support-cases/${encodeURIComponent(editingCase.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: caseStatus,
            assignedRep: caseRep,
            humanVerified: caseHumanVerified,
            recommendedNextAction: caseNextAction,
            note: caseNote || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onShowToast(data?.error || 'Could not update support case.', 'error');
        return;
      }
      setEditingCase(null);
      onShowToast('Support case updated and logged.');
      await loadCustomerSuccess();
    } finally {
      setCaseSaving(false);
    }
  }

  function openBookingEditor(b: ConsultationBooking) {
    setEditingBooking(b);
    setBookingStatus(b.status === 'requested' ? 'confirmed' : b.status);
    setBookingSpecialist(b.assignedSpecialist || userEmail || 'ESTSETUP Specialist');
    setBookingMeetingUrl(b.videoMeetingUrl || '');
  }

  async function handleSaveBookingUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBooking) return;
    setBookingSaving(true);
    try {
      const res = await optionalAuthFetch(
        `/api/admin/consultations/${encodeURIComponent(editingBooking.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: bookingStatus,
            assignedSpecialist: bookingSpecialist,
            videoMeetingUrl: bookingMeetingUrl,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onShowToast(data?.error || 'Could not update consultation.', 'error');
        return;
      }
      setEditingBooking(null);
      onShowToast('Consultation updated.');
      await loadCustomerSuccess();
    } finally {
      setBookingSaving(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Platform administration"
        title="Admin Console"
        description="Monitor tenant health snapshots, verify AI customer success signals, configure global pricing, and inspect domain routing."
        actions={
          !authorized ? (
            <Button variant="primary" onClick={onSignIn}>
              Admin sign in
            </Button>
          ) : (
            <StatusTag tone="success">Verified Admin</StatusTag>
          )
        }
      />

      {/* Authorization Banner */}
      <Card padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`w-5 h-5 mt-0.5 shrink-0 ${
              authorized ? 'text-[#0F766E]' : 'text-[#B45309]'
            }`}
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
      </Card>

      {/* Platform KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Platform telemetry">
        <KpiCard
          label="Active workspace MRR"
          value={formatCurrency(totalMrr, 'USD')}
          detail={`${organizations.length} active org shown`}
          tone="accent"
        />
        <KpiCard
          label="Est. infra cost / mo"
          value={
            authorized && overview ? `$${overview.estimatedInfraCostMonthly.toFixed(2)}` : 'Admin only'
          }
          detail={authorized ? 'Base compute + API estimate' : 'Verify admin to view'}
        />
        <KpiCard
          label="AI requests logged"
          value={authorized ? (overview?.providerHealth.totalRequests ?? 0) : 'Admin only'}
          detail={
            authorized
              ? `${overview?.providerHealth.fallbackCount ?? 0} OpenRouter fallbacks`
              : 'Protected telemetry'
          }
        />
        <KpiCard
          label="API errors (session)"
          value={authorized ? (overview?.providerHealth.errorCount ?? 0) : 'Admin only'}
          detail={
            authorized
              ? overview?.providerHealth.avgLatencyMs
                ? `Avg ${overview.providerHealth.avgLatencyMs}ms`
                : 'No live calls yet'
              : 'Protected telemetry'
          }
        />
      </section>

      {/* Registered Organizations: Mobile Cards + Desktop Table */}
      <Card padding="none">
        <div className="px-5 py-4 border-b border-[#E4E7EB]">
          <SectionHeader
            title="Registered organizations"
            description="Live client accounts synced to your current session"
          />
        </div>

        <div className="md:hidden divide-y divide-[#F1F3F5]">
          {organizations.map((org) => (
            <div key={org.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#111318]">{org.businessName}</div>
                  <div className="text-[#6E7785]">
                    {org.ownerName} · {org.contactEmail}
                  </div>
                </div>
                <StatusTag tone={org.subscriptionStatus === 'suspended' ? 'danger' : 'success'}>
                  {org.subscriptionStatus === 'suspended' ? 'Suspended' : 'Active'}
                </StatusTag>
              </div>
              <div className="flex items-center justify-between text-[#4E5663] tabular-nums">
                <span>
                  {org.planName} · ${org.monthlyFee}/mo
                </span>
                <span className="font-mono">
                  {org.messagesUsed}/{org.includedMessages} msgs
                </span>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[#6E7785] tabular-nums">
                  {org.propertyCount} props · {org.leadsCount} leads
                </span>
                <Button variant="secondary" size="sm" onClick={() => toggleSuspend(org.id)}>
                  {org.subscriptionStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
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
                <tr key={org.id} className="hover:bg-[#F8F9FA]">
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
                    <StatusTag
                      tone={org.subscriptionStatus === 'suspended' ? 'danger' : 'success'}
                    >
                      {org.subscriptionStatus === 'suspended' ? 'Suspended' : 'Active'}
                    </StatusTag>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-[#111318] tabular-nums">
                    {org.messagesUsed} / {org.includedMessages}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[#6E7785] tabular-nums">
                    {org.propertyCount} props · {org.leadsCount} leads
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <Button variant="secondary" size="sm" onClick={() => toggleSuspend(org.id)}>
                      {org.subscriptionStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Internal Customer Success & Support Monitoring */}
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HeartPulse className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-[#111318]">
                Customer Success &amp; Business Care Monitoring
              </h2>
              <p className="text-xs text-[#6E7785] mt-0.5">
                AI signals require explicit human verification before support actions or customer outreach.
              </p>
            </div>
          </div>
          {authorized && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadCustomerSuccess()}
              disabled={csLoading}
              className="self-start sm:self-center"
            >
              {csLoading ? 'Refreshing...' : 'Refresh queue'}
            </Button>
          )}
        </div>

        {!authorized ? (
          <div className="p-4 rounded-xl bg-[#F8F9FA] border border-[#E4E7EB] flex items-start gap-3 text-xs text-[#4E5663]">
            <ShieldAlert className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-semibold text-[#111318] block">
                Cross-tenant Customer Success telemetry is access-controlled
              </span>
              Sign in with a verified platform administrator account (PLATFORM_ADMIN_EMAILS) to audit tenant health snapshots, verify AI support signals, and assign consultation specialists.
            </div>
          </div>
        ) : csData === null ? (
          <p className="text-xs text-[#6E7785]">Loading Customer Success workspace records...</p>
        ) : (
          <div className="space-y-6">
            {/* Flagged Tenants */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E7785]">
                Monitored organizations ({csData.tenants.length})
              </h3>
              {csData.tenants.length === 0 ? (
                <p className="text-xs text-[#6E7785] py-3">
                  No tenant health snapshots synced yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
                  {csData.tenants.map((t) => (
                    <div
                      key={t.orgId}
                      className="p-4 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#111318]">{t.businessName}</span>
                          <StatusTag
                            tone={
                              t.overallStatus === 'Critical'
                                ? 'danger'
                                : t.overallStatus === 'Needs Attention'
                                  ? 'warning'
                                  : 'success'
                            }
                          >
                            {t.overallStatus}
                          </StatusTag>
                          {!t.allowSupportDiagnostics && (
                            <StatusTag tone="neutral">Diagnostics opted out</StatusTag>
                          )}
                        </div>
                        <div className="text-[#6E7785] tabular-nums">
                          {t.ownerName} · {t.contactEmail || 'No email'} · Setup{' '}
                          {t.onboardingCompletionPercent}% · {t.openIssuesCount} open issues ·{' '}
                          {t.unfollowedLeadsCount} unfollowed leads · {t.errorCount7d} errors (7d)
                        </div>
                        {t.topSignals.length > 0 && (
                          <div className="text-[#4E5663]">
                            Top AI signals: {t.topSignals.slice(0, 3).map((s) => s.title).join(' · ')}
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6E7785] tabular-nums shrink-0">
                        Synced {formatRelativeDate(t.lastSyncedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Support Cases Queue */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <LifeBuoy className="w-4 h-4 text-[#111318]" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E7785]">
                  Support cases &amp; AI signals ({csData.supportCases.length})
                </h3>
              </div>
              {csData.supportCases.length === 0 ? (
                <p className="text-xs text-[#6E7785] py-3">No open or historical support cases.</p>
              ) : (
                <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
                  {csData.supportCases.map((sc) => (
                    <div
                      key={sc.id}
                      className="p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#111318]">{sc.title}</span>
                          <StatusTag tone="neutral" className="capitalize">
                            {sc.status.replace('_', ' ')}
                          </StatusTag>
                          <StatusTag tone="neutral">
                            {sc.origin === 'ai_signal' ? 'AI Signal' : 'Customer Request'}
                          </StatusTag>
                          {sc.humanVerified ? (
                            <StatusTag
                              tone="success"
                              icon={<CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                            >
                              Human Verified
                            </StatusTag>
                          ) : (
                            <StatusTag tone="warning">Requires Human Review</StatusTag>
                          )}
                        </div>
                        <div className="text-[#6E7785]">
                          {sc.businessName} ({sc.orgId}) · {sc.category} · Severity: {sc.severity}
                          {sc.assignedRep ? ` · Rep: ${sc.assignedRep}` : ''}
                        </div>
                        {sc.supportingEvidence.length > 0 && (
                          <div className="text-[#4E5663]">
                            Evidence: {sc.supportingEvidence.join(' · ')}
                          </div>
                        )}
                        <div className="text-[#4E5663]">Next step: {sc.recommendedNextAction}</div>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openCaseEditor(sc)}
                        className="self-start lg:self-center"
                      >
                        {sc.humanVerified ? 'Update case' : 'Verify & manage'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Consultation Booking Queue */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#111318]" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E7785]">
                  Consultation queue ({csData.consultations.length})
                </h3>
              </div>
              {csData.consultations.length === 0 ? (
                <p className="text-xs text-[#6E7785] py-3">
                  No customer consultation bookings yet.
                </p>
              ) : (
                <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
                  {csData.consultations.map((b) => (
                    <div
                      key={b.id}
                      className="p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#111318]">
                            {b.confirmationCode}
                          </span>
                          <span className="font-semibold text-[#111318]">{b.businessName}</span>
                          <StatusTag tone="neutral" className="capitalize">
                            {b.status}
                          </StatusTag>
                        </div>
                        <div className="text-[#6E7785] tabular-nums">
                          {b.requesterName} ({b.requesterEmail}) · {b.category} · {b.date}{' '}
                          {b.timeSlot} ({b.timezone})
                        </div>
                        <div className="text-[#4E5663]">
                          {b.assignedSpecialist ? `Specialist: ${b.assignedSpecialist}` : 'Unassigned'}{' '}
                          ·{' '}
                          {b.videoMeetingUrl
                            ? `Meeting: ${b.videoMeetingUrl}`
                            : 'No video link attached'}
                        </div>
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => openBookingEditor(b)}
                        className="self-start lg:self-center"
                      >
                        Assign / confirm
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {csData.adminAuditLogs.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E7785]">
                  Admin access &amp; action audit trail
                </h3>
                <div className="divide-y divide-[#F1F3F5] border border-[#E4E7EB] rounded-xl px-4 max-h-48 overflow-y-auto text-xs">
                  {csData.adminAuditLogs.slice(0, 12).map((log) => (
                    <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                      <span className="truncate text-[#4E5663]">
                        <strong className="text-[#111318]">{log.adminEmail}</strong> · {log.action}{' '}
                        · {log.detail}
                      </span>
                      <span className="text-[#6E7785] tabular-nums shrink-0">
                        {formatRelativeDate(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* AI Provider Health + Pricing Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#111318]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#111318]">AI provider health</h2>
          </div>
          {loading ? (
            <p className="text-xs text-[#6E7785]">Checking provider telemetry...</p>
          ) : (
            <div className="space-y-4">
              <dl className="divide-y divide-[#F1F3F5] text-xs">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#4E5663]">
                    Groq primary (
                    {overview?.providerHealth.groqModel?.trim() || 'Configuration incomplete'})
                  </dt>
                  <dd
                    className={
                      overview?.providerHealth.groqConfigured &&
                      overview?.providerHealth.groqModel?.trim()
                        ? 'text-[#0F766E] font-medium shrink-0'
                        : 'text-[#B45309] font-medium shrink-0'
                    }
                  >
                    {overview?.providerHealth.groqConfigured
                      ? overview?.providerHealth.groqModel?.trim()
                        ? 'Configured'
                        : 'Config incomplete'
                      : 'Key missing'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-[#4E5663]">
                    OpenRouter fallback (
                    {overview?.providerHealth.openRouterModel?.trim() || 'Configuration incomplete'})
                  </dt>
                  <dd
                    className={
                      overview?.providerHealth.openRouterConfigured &&
                      overview?.providerHealth.openRouterModel?.trim()
                        ? 'text-[#0F766E] font-medium shrink-0'
                        : 'text-[#B45309] font-medium shrink-0'
                    }
                  >
                    {overview?.providerHealth.openRouterConfigured
                      ? overview?.providerHealth.openRouterModel?.trim()
                        ? 'Configured'
                        : 'Config incomplete'
                      : 'Key missing'}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#111318]">Recent inference events</h3>
                {(overview?.providerHealth.recentEvents ?? []).length === 0 ? (
                  <p className="text-xs text-[#6E7785]">
                    No live Groq/OpenRouter events recorded yet in this server process.
                  </p>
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
        </Card>

        <Card padding="lg">
          <form onSubmit={handleSavePricing} className="space-y-4">
            <SectionHeader title="Configurable platform pricing" />
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <FieldLabel htmlFor="adm-plan">Plan name</FieldLabel>
                <Input
                  id="adm-plan"
                  type="text"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="adm-setup">Setup fee ($)</FieldLabel>
                <Input
                  id="adm-setup"
                  type="number"
                  value={setupFee}
                  onChange={(e) => setSetupFee(Number(e.target.value))}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="adm-monthly">Monthly fee ($)</FieldLabel>
                <Input
                  id="adm-monthly"
                  type="number"
                  value={monthlyFee}
                  onChange={(e) => setMonthlyFee(Number(e.target.value))}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="adm-msgs">Included messages</FieldLabel>
                <Input
                  id="adm-msgs"
                  type="number"
                  value={includedMessages}
                  onChange={(e) => setIncludedMessages(Number(e.target.value))}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="adm-overage">Overage rate ($/msg)</FieldLabel>
                <Input
                  id="adm-overage"
                  type="number"
                  step="0.01"
                  value={overagePerMessage}
                  onChange={(e) => setOveragePerMessage(Number(e.target.value))}
                  className="font-mono"
                />
              </div>
            </div>
            <Button
              type="submit"
              variant="primary"
              disabled={savingPricing || !authorized}
              className="w-full"
            >
              {savingPricing
                ? 'Updating...'
                : authorized
                  ? 'Save platform pricing'
                  : 'Admin sign-in required'}
            </Button>
          </form>
        </Card>
      </div>

      {/* Domain Architecture Readiness */}
      <Card padding="lg" className="space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#111318]">Domain routing configuration</h2>
        </div>
        <div className="divide-y divide-[#F1F3F5] text-xs">
          {(overview?.domains ?? []).map((d) => (
            <div
              key={d.host}
              className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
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
      </Card>

      {/* Support Case Human Verification Modal */}
      <Modal
        open={Boolean(editingCase)}
        onClose={() => setEditingCase(null)}
        title="Verify & manage support case"
        subtitle={editingCase ? `${editingCase.businessName}: ${editingCase.title}` : undefined}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingCase(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-case-verify-form"
              variant="primary"
              disabled={caseSaving}
            >
              {caseSaving ? 'Saving...' : 'Save case update'}
            </Button>
          </>
        }
      >
        <form id="admin-case-verify-form" onSubmit={handleSaveCaseUpdate} className="space-y-4">
          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={caseHumanVerified}
              onChange={(e) => setCaseHumanVerified(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0F766E]"
            />
            <span>
              <strong className="text-[#111318] block">Confirm human review &amp; verification</strong>
              <span className="text-[#0F766E]">
                Required before marking AI-detected operational signals as verified.
              </span>
            </span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <FieldLabel htmlFor="adm-case-status">Case status</FieldLabel>
              <Select
                id="adm-case-status"
                value={caseStatus}
                onChange={(e) => setCaseStatus(e.target.value as SupportCaseStatus)}
              >
                <option value="open">Open</option>
                <option value="in_review">In Review</option>
                <option value="waiting_customer">Waiting Customer</option>
                <option value="resolved">Resolved</option>
              </Select>
            </div>
            <div>
              <FieldLabel htmlFor="adm-case-rep">Assigned rep</FieldLabel>
              <Input
                id="adm-case-rep"
                type="text"
                value={caseRep}
                onChange={(e) => setCaseRep(e.target.value)}
              />
            </div>
          </div>

          <div>
            <FieldLabel htmlFor="adm-case-next">Recommended next action</FieldLabel>
            <Input
              id="adm-case-next"
              type="text"
              value={caseNextAction}
              onChange={(e) => setCaseNextAction(e.target.value)}
            />
          </div>

          <div>
            <FieldLabel htmlFor="adm-case-note">Activity log note</FieldLabel>
            <Textarea
              id="adm-case-note"
              rows={2}
              value={caseNote}
              onChange={(e) => setCaseNote(e.target.value)}
              placeholder="Summarize verification findings or customer outreach..."
            />
          </div>
        </form>
      </Modal>

      {/* Consultation Assignment Modal */}
      <Modal
        open={Boolean(editingBooking)}
        onClose={() => setEditingBooking(null)}
        title={
          editingBooking
            ? `Manage consultation ${editingBooking.confirmationCode}`
            : 'Manage consultation'
        }
        subtitle={
          editingBooking
            ? `${editingBooking.businessName} · ${editingBooking.date} at ${editingBooking.timeSlot}`
            : undefined
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditingBooking(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-booking-manage-form"
              variant="primary"
              disabled={bookingSaving}
            >
              {bookingSaving ? 'Saving...' : 'Save consultation'}
            </Button>
          </>
        }
      >
        <form
          id="admin-booking-manage-form"
          onSubmit={handleSaveBookingUpdate}
          className="space-y-4"
        >
          <div>
            <FieldLabel htmlFor="adm-book-status">Status</FieldLabel>
            <Select
              id="adm-book-status"
              value={bookingStatus}
              onChange={(e) => setBookingStatus(e.target.value as ConsultationStatus)}
            >
              <option value="requested">Requested</option>
              <option value="confirmed">Confirmed</option>
              <option value="rescheduled">Rescheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>

          <div>
            <FieldLabel htmlFor="adm-book-spec">Assigned specialist</FieldLabel>
            <Input
              id="adm-book-spec"
              type="text"
              value={bookingSpecialist}
              onChange={(e) => setBookingSpecialist(e.target.value)}
            />
          </div>

          <div>
            <FieldLabel htmlFor="adm-book-url">Video meeting URL (https://)</FieldLabel>
            <Input
              id="adm-book-url"
              type="url"
              placeholder="https://meet.example.com/estsetup-session"
              value={bookingMeetingUrl}
              onChange={(e) => setBookingMeetingUrl(e.target.value)}
              className="font-mono"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
