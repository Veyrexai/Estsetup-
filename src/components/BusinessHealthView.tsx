import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  LifeBuoy,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {
  AppRoute,
  BusinessHealthIssue,
  BusinessHealthReport,
  CareNotificationPreferences,
  HealthIssueSeverity,
  Organization,
} from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import { createDefaultCarePreferences } from '../data/seedData';
import {
  Button,
  Card,
  EmptyState,
  KpiCard,
  PageHeader,
  SectionHeader,
  SegmentedTabs,
  Select,
  StatusTag,
  type StatusTone,
} from './ui';

interface BusinessHealthViewProps {
  organization: Organization;
  report: BusinessHealthReport;
  onNavigate: (route: AppRoute) => void;
  onResolveIssue: (ruleKey: string) => Promise<void> | void;
  onReopenIssue: (ruleKey: string) => void;
  onToggleOnboardingStep: (stepId: string) => Promise<void>;
  onSaveCarePreferences: (prefs: CareNotificationPreferences) => Promise<void>;
  onOpenAiGuide: (initialQuestion?: string) => void;
  onRequestSupportForIssue: (issue: BusinessHealthIssue) => Promise<void>;
}

const SEVERITY_MAP: Record<HealthIssueSeverity, { label: string; tone: StatusTone }> = {
  critical: { label: 'Critical', tone: 'danger' },
  high: { label: 'High', tone: 'warning' },
  medium: { label: 'Medium', tone: 'accent' },
  low: { label: 'Low', tone: 'neutral' },
};

const CATEGORY_LABEL: Record<BusinessHealthIssue['category'], string> = {
  incomplete_listing: 'Listing photography',
  missing_property_info: 'Property details',
  unfollowed_inquiry: 'Buyer follow-up',
  stale_lead: 'Lead pipeline',
  inconsistent_status: 'Status & ledger sync',
  missing_business_contact: 'Business contact',
  website_setup: 'Website & AI assistant',
  sales_anomaly: 'Sales & payments',
  application_errors: 'Application errors',
  incomplete_onboarding: 'Workspace setup',
};

export const BusinessHealthView: React.FC<BusinessHealthViewProps> = ({
  organization,
  report,
  onNavigate,
  onResolveIssue,
  onReopenIssue,
  onToggleOnboardingStep,
  onSaveCarePreferences,
  onOpenAiGuide,
  onRequestSupportForIssue,
}) => {
  const [severityFilter, setSeverityFilter] = useState<'all' | HealthIssueSeverity>('all');
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [requestedIds, setRequestedIds] = useState<string[]>([]);

  const savedPrefs = organization.carePreferences ?? createDefaultCarePreferences();
  const [prefs, setPrefs] = useState<CareNotificationPreferences>(savedPrefs);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const filteredIssues =
    severityFilter === 'all'
      ? report.openIssues
      : report.openIssues.filter((i) => i.severity === severityFilter);

  const pendingMilestones = report.onboardingMilestones.filter((m) => !m.completed);

  const overallTone: StatusTone =
    report.overallStatus === 'Critical'
      ? 'danger'
      : report.overallStatus === 'Needs Attention'
        ? 'warning'
        : 'success';

  async function handleRequestSupport(issue: BusinessHealthIssue) {
    setRequestingId(issue.id);
    try {
      await onRequestSupportForIssue(issue);
      setRequestedIds((prev) => (prev.includes(issue.id) ? prev : [...prev, issue.id]));
    } finally {
      setRequestingId(null);
    }
  }

  async function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await onSaveCarePreferences({
        ...prefs,
        monitoringDisclosedAt: prefs.monitoringDisclosedAt || new Date().toISOString(),
      });
    } finally {
      setSavingPrefs(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Proactive auditing"
        title="Business Health"
        description={report.summaryHeadline}
        nextStep={`Last audited ${formatRelativeDate(report.auditedAt)} across live listings, inquiries, payments, website status, and error logs.`}
        actions={
          <>
            <StatusTag tone={overallTone}>{report.overallStatus}</StatusTag>
            <Button
              variant="secondary"
              leadingIcon={<Compass className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />}
              onClick={() => onOpenAiGuide()}
            >
              Open AI Guide
            </Button>
            <Button
              variant="primary"
              leadingIcon={<Calendar className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => onNavigate('consultations')}
            >
              Book Consultation
            </Button>
          </>
        }
      />

      {/* Summary Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Health metrics">
        <KpiCard
          label="Open issues"
          value={report.counts.totalOpen}
          detail={`${report.counts.critical} critical · ${report.counts.high} high`}
          tone={report.counts.critical > 0 ? 'warning' : 'default'}
        />
        <KpiCard
          label="Pending actions"
          value={pendingMilestones.length}
          detail="Setup milestones left"
        />
        <KpiCard
          label="Recent improvements"
          value={report.completedImprovements.length}
          detail="Verified & resolved checks"
          tone="accent"
        />
        <Card padding="md" className="flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between text-xs text-[#6E7785]">
            <span>Workspace setup</span>
            <span className="font-semibold text-[#111318] tabular-nums">
              {report.onboardingCompletionPercent}%
            </span>
          </div>
          <div className="h-2 w-full bg-[#ECEEF2] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0F766E] transition-all"
              style={{ width: `${report.onboardingCompletionPercent}%` }}
            />
          </div>
          <div className="text-xs text-[#6E7785] tabular-nums">
            {report.onboardingMilestones.length - pendingMilestones.length} of{' '}
            {report.onboardingMilestones.length} milestones complete
          </div>
        </Card>
      </section>

      {/* Open Issues & Recommendations */}
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <SectionHeader
            title="Important issues & recommendations"
            description="Ordered by operational severity and business impact from your current database records."
          />

          <SegmentedTabs
            ariaLabel="Filter issues by severity"
            value={severityFilter}
            onChange={(val) => setSeverityFilter(val)}
            options={[
              { id: 'all', label: 'All', count: report.openIssues.length },
              { id: 'critical', label: 'Critical', count: report.counts.critical },
              { id: 'high', label: 'High', count: report.counts.high },
              { id: 'medium', label: 'Medium', count: report.counts.medium },
              { id: 'low', label: 'Low', count: report.counts.low },
            ]}
          />
        </div>

        {filteredIssues.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="w-5 h-5 text-[#0F766E]" aria-hidden="true" />}
            title={
              severityFilter === 'all'
                ? 'No open business health issues right now'
                : `No ${severityFilter}-severity issues found`
            }
            description="ESTSETUP alerts you automatically if listings lose photography, buyer inquiries wait too long, or payment records diverge."
          />
        ) : (
          <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
            {filteredIssues.map((issue) => {
              const sev = SEVERITY_MAP[issue.severity];
              const isSent = requestedIds.includes(issue.id);
              return (
                <article key={issue.id} className="p-5 bg-white space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <StatusTag tone={sev.tone}>{sev.label}</StatusTag>
                        <span className="text-[#4E5663] font-medium">
                          {CATEGORY_LABEL[issue.category]}
                        </span>
                        <span className="text-[#D1D5DB]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#6E7785] tabular-nums">
                          {issue.evidenceCount} record{issue.evidenceCount === 1 ? '' : 's'} affected
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-[#111318]">{issue.title}</h3>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onResolveIssue(issue.ruleKey)}
                    >
                      Mark resolved
                    </Button>
                  </div>

                  <p className="text-xs text-[#4E5663] leading-relaxed">{issue.description}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg p-3.5">
                    <div>
                      <span className="font-semibold text-[#111318] block mb-0.5">
                        Business impact
                      </span>
                      <span className="text-[#4E5663]">{issue.businessImpact}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-[#111318] block mb-0.5">
                        Recommended action
                      </span>
                      <span className="text-[#4E5663]">{issue.recommendedAction}</span>
                    </div>
                  </div>

                  {issue.evidenceItems.length > 0 && (
                    <div className="text-xs text-[#6E7785] space-y-1">
                      <span className="font-medium text-[#4E5663]">Affected records:</span>{' '}
                      <span>{issue.evidenceItems.join(' · ')}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      size="sm"
                      trailingIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => onNavigate(issue.targetRoute)}
                    >
                      Fix now
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Compass className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />}
                      onClick={() =>
                        onOpenAiGuide(`Help me fix: ${issue.title}. ${issue.recommendedAction}`)
                      }
                    >
                      Ask AI Guide
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />}
                      disabled={requestingId === issue.id || isSent}
                      onClick={() => handleRequestSupport(issue)}
                    >
                      {isSent
                        ? 'Support requested'
                        : requestingId === issue.id
                          ? 'Sending...'
                          : 'Request support'}
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      leadingIcon={<Calendar className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />}
                      onClick={() => onNavigate('consultations')}
                      className="text-[#0F766E]"
                    >
                      Book consultation
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Card>

      {/* Split: Pending Actions (Onboarding) + Recent Improvements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="lg" className="space-y-4">
          <SectionHeader
            title="Pending setup milestones"
            description="Core steps to keep your portfolio, website, and buyer pipeline running smoothly."
            action={
              <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
                {report.onboardingCompletionPercent}%
              </span>
            }
          />

          <div className="divide-y divide-[#F1F3F5]">
            {report.onboardingMilestones.map((step) => (
              <div
                key={step.id}
                className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
              >
                <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                  <input
                    type="checkbox"
                    checked={step.completed}
                    onChange={() => void onToggleOnboardingStep(step.id)}
                    className="mt-0.5 w-4 h-4 accent-[#0F766E]"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-medium ${
                        step.completed ? 'line-through text-[#6E7785]' : 'text-[#111318]'
                      }`}
                    >
                      Step {step.stepNumber}: {step.title}
                    </div>
                    <p className="text-[11px] text-[#6E7785] mt-0.5">{step.plainSummary}</p>
                  </div>
                </label>
                {!step.completed && (
                  <button
                    type="button"
                    onClick={() => onNavigate(step.targetRoute)}
                    className="text-xs font-medium text-[#0F766E] hover:underline shrink-0 cursor-pointer pt-0.5"
                  >
                    {step.actionLabel}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card padding="lg" className="space-y-4">
          <SectionHeader
            title="Completed checks & recent improvements"
            description="Healthy operational controls verified from live workspace data or marked resolved by your team."
          />

          {report.completedImprovements.length === 0 ? (
            <p className="text-xs text-[#6E7785] py-6 text-center">
              Completed milestones and resolved recommendations will appear here.
            </p>
          ) : (
            <div className="divide-y divide-[#F1F3F5]">
              {report.completedImprovements.map((item) => {
                const isResolvedRule = item.id.startsWith('resolved-');
                const ruleKey = isResolvedRule ? item.id.slice('resolved-'.length) : null;
                return (
                  <div
                    key={item.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CheckCircle2
                        className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#111318]">{item.title}</div>
                        <p className="text-[11px] text-[#6E7785] mt-0.5">{item.detail}</p>
                      </div>
                    </div>
                    {ruleKey && (
                      <button
                        type="button"
                        onClick={() => onReopenIssue(ruleKey)}
                        className="inline-flex items-center gap-1 text-xs text-[#6E7785] hover:text-[#111318] shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reopen</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Monitoring Privacy, Disclosure & Preferences */}
      <Card padding="lg">
        <form onSubmit={handleSavePrefs} className="space-y-5">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#111318]">
                Monitoring privacy, disclosure &amp; alert preferences
              </h3>
              <p className="text-xs text-[#4E5663] leading-relaxed">
                ESTSETUP Business Care audits only your organization&apos;s own property listings, buyer inquiries, payment sync, website status, and error counts to surface operational recommendations.
                {savedPrefs.monitoringDisclosedAt && (
                  <span className="text-[#6E7785]">
                    {' '}
                    Disclosure active since{' '}
                    {new Date(savedPrefs.monitoringDisclosedAt).toLocaleDateString()}.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <label className="flex items-start justify-between gap-4 p-3.5 rounded-lg border border-[#E4E7EB] bg-[#FAFAFB] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[#111318]">
                  Enable Business Health monitoring
                </div>
                <div className="text-[11px] text-[#6E7785] mt-0.5">
                  Audit portfolio completeness, unfollowed inquiries, and ledger consistency.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.enableHealthMonitoring}
                onChange={(e) =>
                  setPrefs({ ...prefs, enableHealthMonitoring: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-[#111318]"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3.5 rounded-lg border border-[#E4E7EB] bg-[#FAFAFB] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[#111318]">
                  Proactive home dashboard alerts
                </div>
                <div className="text-[11px] text-[#6E7785] mt-0.5">
                  Show actionable reminders on Overview when urgent items need attention.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.enableProactiveAlerts}
                onChange={(e) =>
                  setPrefs({ ...prefs, enableProactiveAlerts: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-[#111318]"
              />
            </label>

            <label className="flex items-start justify-between gap-4 p-3.5 rounded-lg border border-[#E4E7EB] bg-[#FAFAFB] cursor-pointer">
              <div>
                <div className="text-xs font-medium text-[#111318]">
                  Share health summary with ESTSETUP Support
                </div>
                <div className="text-[11px] text-[#6E7785] mt-0.5">
                  Opt out anytime. Disabling stops automatic Customer Success case flagging for your workspace.
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.allowSupportDiagnostics}
                onChange={(e) =>
                  setPrefs({ ...prefs, allowSupportDiagnostics: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-[#111318]"
              />
            </label>

            <div className="p-3.5 rounded-lg border border-[#E4E7EB] bg-[#FAFAFB] flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="care-digest-freq"
                  className="text-xs font-medium text-[#111318] block"
                >
                  Digest frequency
                </label>
                <span className="text-[11px] text-[#6E7785]">How often summary alerts surface</span>
              </div>
              <Select
                id="care-digest-freq"
                value={prefs.digestFrequency}
                onChange={(e) =>
                  setPrefs({
                    ...prefs,
                    digestFrequency: e.target.value as CareNotificationPreferences['digestFrequency'],
                  })
                }
                className="w-auto min-w-[140px] h-9 text-xs"
              >
                <option value="realtime">Real-time</option>
                <option value="daily">Daily summary</option>
                <option value="weekly">Weekly summary</option>
              </Select>
            </div>
          </div>

          {!prefs.allowSupportDiagnostics && (
            <div className="flex items-center gap-2 text-xs text-[#4E5663] bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg px-3.5 py-2.5">
              <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
              <span>
                Support diagnostics sharing is turned off. ESTSETUP will not open automated Customer Success alerts for your workspace unless you manually request support.
              </span>
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={savingPrefs}>
              {savingPrefs ? 'Saving preferences...' : 'Save care preferences'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};
