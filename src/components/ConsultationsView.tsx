import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  LifeBuoy,
  RefreshCw,
  Video,
} from 'lucide-react';
import type {
  ConsultationBooking,
  ConsultationCategory,
  ConsultationSlot,
  ConsultationStatus,
  Organization,
  SupportCase,
  SupportCaseCategory,
} from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  Modal,
  PageHeader,
  SectionHeader,
  Select,
  StatusTag,
  Textarea,
  type StatusTone,
} from './ui';

interface ConsultationsViewProps {
  organization: Organization;
  consultations: ConsultationBooking[];
  supportCases: SupportCase[];
  onBookConsultation: (input: {
    requesterName: string;
    requesterEmail: string;
    requesterPhone: string;
    category: ConsultationCategory;
    date: string;
    timeSlot: string;
    timezone: string;
    notes: string;
  }) => Promise<{ ok: true; booking: ConsultationBooking } | { ok: false; error: string }>;
  onUpdateConsultation: (
    bookingId: string,
    patch: { date?: string; timeSlot?: string; notes?: string; status?: ConsultationStatus }
  ) => Promise<{ ok: true; booking: ConsultationBooking } | { ok: false; error: string }>;
  onRequestSupportCase: (input: {
    category: SupportCaseCategory;
    severity: 'critical' | 'high' | 'medium' | 'low';
    title: string;
    supportingEvidence: string[];
    recommendedNextAction: string;
  }) => Promise<{ ok: true; supportCase: SupportCase } | { ok: false; error: string }>;
}

const CATEGORIES: ConsultationCategory[] = [
  'Onboarding & First Setup',
  'Property Portfolio & Pricing',
  'Branded Website & Domain',
  'Lead Follow-Up & Conversion',
  'Sales & Financial Tracking',
  'Technical Support',
];

function getNextBusinessDayIso(): string {
  const d = new Date(Date.now() + 24 * 3_600_000);
  if (d.getUTCDay() === 0) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

const STATUS_TONE: Record<ConsultationStatus, StatusTone> = {
  requested: 'warning',
  confirmed: 'success',
  rescheduled: 'accent',
  completed: 'neutral',
  cancelled: 'danger',
};

export const ConsultationsView: React.FC<ConsultationsViewProps> = ({
  organization,
  consultations,
  supportCases,
  onBookConsultation,
  onUpdateConsultation,
  onRequestSupportCase,
}) => {
  const [requesterName, setRequesterName] = useState(organization.ownerName || '');
  const [requesterEmail, setRequesterEmail] = useState(organization.contactEmail || '');
  const [requesterPhone, setRequesterPhone] = useState(organization.contactPhone || '');
  const [category, setCategory] = useState<ConsultationCategory>('Onboarding & First Setup');
  const [date, setDate] = useState<string>(getNextBusinessDayIso);
  const [timezone, setTimezone] = useState(organization.timezone || 'UTC');
  const [notes, setNotes] = useState('');

  const [slots, setSlots] = useState<ConsultationSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<ConsultationBooking | null>(null);

  const [rescheduleTarget, setRescheduleTarget] = useState<ConsultationBooking | null>(null);
  const [reschedDate, setReschedDate] = useState<string>(getNextBusinessDayIso);
  const [reschedSlots, setReschedSlots] = useState<ConsultationSlot[]>([]);
  const [reschedSlot, setReschedSlot] = useState<string>('');
  const [reschedBusy, setReschedBusy] = useState(false);
  const [reschedError, setReschedError] = useState<string | null>(null);

  const [caseCategory, setCaseCategory] = useState<SupportCaseCategory>('Customer Assistance Request');
  const [caseTitle, setCaseTitle] = useState('');
  const [caseDetail, setCaseDetail] = useState('');
  const [caseBusy, setCaseBusy] = useState(false);
  const [caseError, setCaseError] = useState<string | null>(null);

  const loadSlots = useCallback(
    async (targetDate: string, tz: string, setter: (s: ConsultationSlot[]) => void) => {
      const res = await fetch(
        `/api/consultations/slots?date=${encodeURIComponent(targetDate)}&tz=${encodeURIComponent(tz)}`
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Could not load consultation slots.');
      }
      const data = (await res.json()) as { slots?: ConsultationSlot[] };
      setter(data.slots ?? []);
    },
    []
  );

  useEffect(() => {
    let active = true;
    setSlotsLoading(true);
    setSlotsError(null);
    loadSlots(date, timezone, (nextSlots) => {
      if (!active) return;
      setSlots(nextSlots);
      const firstOpen = nextSlots.find((s) => s.available);
      setSelectedSlot((prev) =>
        nextSlots.some((s) => s.startTime === prev && s.available) ? prev : firstOpen?.startTime ?? ''
      );
    })
      .catch((err) => {
        if (!active) return;
        setSlots([]);
        setSlotsError(err instanceof Error ? err.message : 'Unable to fetch slots.');
      })
      .finally(() => {
        if (active) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, timezone, loadSlots, consultations.length]);

  useEffect(() => {
    if (!rescheduleTarget) return;
    let active = true;
    setReschedError(null);
    loadSlots(reschedDate, timezone, (nextSlots) => {
      if (!active) return;
      setReschedSlots(nextSlots);
      const firstOpen = nextSlots.find((s) => s.available);
      setReschedSlot(firstOpen?.startTime ?? '');
    }).catch((err) => {
      if (!active) return;
      setReschedSlots([]);
      setReschedError(err instanceof Error ? err.message : 'Unable to fetch slots.');
    });
    return () => {
      active = false;
    };
  }, [rescheduleTarget, reschedDate, timezone, loadSlots]);

  async function handleBookSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBookingError(null);
    if (!requesterName.trim() || !requesterEmail.trim()) {
      setBookingError('Enter your name and email so we can send your confirmation.');
      return;
    }
    if (!selectedSlot) {
      setBookingError('Select an available consultation time slot.');
      return;
    }
    setBookingBusy(true);
    try {
      const outcome = await onBookConsultation({
        requesterName,
        requesterEmail,
        requesterPhone,
        category,
        date,
        timeSlot: selectedSlot,
        timezone,
        notes,
      });
      if (!outcome.ok) {
        setBookingError(outcome.error);
        await loadSlots(date, timezone, setSlots).catch(() => {});
        return;
      }
      setConfirmedBooking(outcome.booking);
      setNotes('');
      await loadSlots(date, timezone, setSlots).catch(() => {});
    } finally {
      setBookingBusy(false);
    }
  }

  async function handleConfirmReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget || !reschedSlot) return;
    setReschedBusy(true);
    setReschedError(null);
    try {
      const res = await onUpdateConsultation(rescheduleTarget.id, {
        date: reschedDate,
        timeSlot: reschedSlot,
        status: 'rescheduled',
      });
      if (!res.ok) {
        setReschedError(res.error);
        return;
      }
      setRescheduleTarget(null);
    } finally {
      setReschedBusy(false);
    }
  }

  async function handleSupportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCaseError(null);
    if (!caseTitle.trim()) {
      setCaseError('Describe what you need help with.');
      return;
    }
    setCaseBusy(true);
    try {
      const res = await onRequestSupportCase({
        category: caseCategory,
        severity: 'medium',
        title: caseTitle.trim(),
        supportingEvidence: caseDetail.trim() ? [caseDetail.trim()] : [],
        recommendedNextAction: 'Support specialist to review customer request and follow up.',
      });
      if (!res.ok) {
        setCaseError(res.error);
        return;
      }
      setCaseTitle('');
      setCaseDetail('');
    } finally {
      setCaseBusy(false);
    }
  }

  return (
    <div className="space-y-6 animate-panel-in">
      <PageHeader
        eyebrow="Dedicated onboarding & assistance"
        title="Consultations"
        description="Book a live 1-on-1 setup session with an ESTSETUP specialist or open a trackable support case."
      />

      {confirmedBooking && (
        <section
          role="status"
          className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5 text-xs">
              <h2 className="text-sm font-semibold text-[#111318]">
                Consultation scheduled · Confirmation {confirmedBooking.confirmationCode}
              </h2>
              <p className="text-[#0F766E]">
                {confirmedBooking.category} on {confirmedBooking.date} at{' '}
                {confirmedBooking.timeSlot} ({confirmedBooking.timezone}).
              </p>
              <p className="text-[#4E5663]">
                {confirmedBooking.videoProviderConfigured && confirmedBooking.videoMeetingUrl
                  ? 'A live video meeting link is attached to your booking below.'
                  : 'Your specialist will assign a verified video meeting link upon confirmation.'}
              </p>
            </div>
          </div>
          <Button variant="subtle" size="sm" onClick={() => setConfirmedBooking(null)}>
            Dismiss
          </Button>
        </section>
      )}

      {/* Book Human Consultation + Written Support Case */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <Card padding="lg" className="lg:col-span-3">
          <form onSubmit={handleBookSubmit} className="space-y-5">
            <SectionHeader
              title="Book a live human consultation"
              description="Get 1-on-1 help setting up listings, branded website, lead workflow, or account questions."
              action={<Calendar className="w-5 h-5 text-[#0F766E] shrink-0" aria-hidden="true" />}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <FieldLabel htmlFor="cons-category">Consultation topic</FieldLabel>
                <Select
                  id="cons-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ConsultationCategory)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="cons-name">Your name</FieldLabel>
                <Input
                  id="cons-name"
                  type="text"
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="cons-email">Email address</FieldLabel>
                <Input
                  id="cons-email"
                  type="email"
                  required
                  value={requesterEmail}
                  onChange={(e) => setRequesterEmail(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="cons-phone">Phone (optional)</FieldLabel>
                <Input
                  id="cons-phone"
                  type="text"
                  value={requesterPhone}
                  onChange={(e) => setRequesterPhone(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <FieldLabel htmlFor="cons-tz">Timezone</FieldLabel>
                <Input
                  id="cons-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="cons-date">Preferred date (Mon–Sat)</FieldLabel>
                <Input
                  id="cons-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="font-mono"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#4E5663] mb-1.5">
                  Live time slots ({slots.filter((s) => s.available).length} open)
                </span>
                {slotsLoading ? (
                  <div className="h-9.5 flex items-center text-xs text-[#6E7785]">
                    Checking availability...
                  </div>
                ) : slotsError ? (
                  <div className="text-xs text-[#B91C1C]">{slotsError}</div>
                ) : slots.length === 0 ? (
                  <div className="p-2.5 text-xs text-[#6E7785] bg-[#F8F9FA] border border-[#E4E7EB] rounded-lg">
                    Closed on Sundays. Select Monday–Saturday.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {slots.map((slot) => (
                      <button
                        key={slot.slotId}
                        type="button"
                        disabled={!slot.available}
                        onClick={() => setSelectedSlot(slot.startTime)}
                        className={`h-9 px-2 text-xs font-mono rounded-lg border transition-colors ${
                          !slot.available
                            ? 'bg-[#F3F4F6] text-[#9CA3AF] border-[#E5E7EB] line-through cursor-not-allowed'
                            : selectedSlot === slot.startTime
                              ? 'bg-[#111318] text-white border-[#111318] cursor-pointer'
                              : 'bg-white text-[#111318] border-[#D4D9E1] hover:border-[#111318] cursor-pointer'
                        }`}
                      >
                        {slot.startTime}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <FieldLabel htmlFor="cons-notes">What would you like to cover?</FieldLabel>
                <Textarea
                  id="cons-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Walking through uploading property galleries and connecting my custom domain"
                />
              </div>
            </div>

            {bookingError && <ErrorBanner message={bookingError} />}

            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={bookingBusy || !selectedSlot}>
                {bookingBusy ? 'Booking slot...' : 'Confirm consultation booking'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Submit Written Support Request */}
        <Card padding="lg" className="lg:col-span-2 flex flex-col justify-between">
          <form onSubmit={handleSupportSubmit} className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <SectionHeader
                title="Request written support"
                description="Need help without a call? Open a trackable case for Customer Success."
                action={<LifeBuoy className="w-5 h-5 text-[#111318] shrink-0" aria-hidden="true" />}
              />

              <div className="space-y-3">
                <div>
                  <FieldLabel htmlFor="supp-cat">Request type</FieldLabel>
                  <Select
                    id="supp-cat"
                    value={caseCategory}
                    onChange={(e) => setCaseCategory(e.target.value as SupportCaseCategory)}
                  >
                    <option value="Customer Assistance Request">
                      Customer Assistance Request
                    </option>
                    <option value="Incomplete Onboarding">Setup &amp; Onboarding Help</option>
                    <option value="Operational Issue">
                      Listings, Leads or Sales Sync Issue
                    </option>
                    <option value="Repeated Technical Failures">
                      Technical Error / Bug Report
                    </option>
                  </Select>
                </div>

                <div>
                  <FieldLabel htmlFor="supp-title">Subject</FieldLabel>
                  <Input
                    id="supp-title"
                    type="text"
                    required
                    value={caseTitle}
                    onChange={(e) => setCaseTitle(e.target.value)}
                    placeholder="e.g., Need help verifying my brokerage domain"
                  />
                </div>

                <div>
                  <FieldLabel htmlFor="supp-detail">Details</FieldLabel>
                  <Textarea
                    id="supp-detail"
                    rows={4}
                    value={caseDetail}
                    onChange={(e) => setCaseDetail(e.target.value)}
                    placeholder="Share any listing names, screens, or error messages you saw..."
                  />
                </div>
              </div>

              {caseError && <ErrorBanner message={caseError} />}
            </div>

            <Button type="submit" variant="secondary" disabled={caseBusy} className="w-full mt-4">
              {caseBusy ? 'Submitting case...' : 'Submit support request'}
            </Button>
          </form>
        </Card>
      </div>

      {/* Consultation History */}
      <Card padding="lg" className="space-y-4">
        <SectionHeader
          title="Your consultation bookings"
          description="Reschedule open slots, cancel bookings, or launch your assigned video session link."
          action={
            <span className="text-xs text-[#6E7785] tabular-nums">
              {consultations.length} total
            </span>
          }
        />

        {consultations.length === 0 ? (
          <EmptyState
            icon={<Calendar className="w-5 h-5" aria-hidden="true" />}
            title="No consultations scheduled yet"
            description="Use the booking form above to pick an open time slot with our team."
          />
        ) : (
          <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
            {consultations.map((b) => {
              const canModify = b.status !== 'cancelled' && b.status !== 'completed';
              return (
                <div
                  key={b.id}
                  className="p-4 bg-white flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusTag tone={STATUS_TONE[b.status]} className="capitalize">
                        {b.status}
                      </StatusTag>
                      <span className="font-mono font-semibold text-[#111318]">
                        {b.confirmationCode}
                      </span>
                      <span className="text-[#D1D5DB]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-medium text-[#111318]">{b.category}</span>
                    </div>
                    <div className="text-xs text-[#4E5663] flex flex-wrap items-center gap-3 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#6E7785]" aria-hidden="true" />
                        {b.date} at {b.timeSlot} ({b.timezone})
                      </span>
                      {b.assignedSpecialist && (
                        <span>Specialist: {b.assignedSpecialist}</span>
                      )}
                    </div>
                    {b.notes && <p className="text-xs text-[#6E7785]">{b.notes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {b.videoMeetingUrl ? (
                      <a
                        href={b.videoMeetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D625B] transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Join video call</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-[11px] text-[#6E7785] px-2.5 py-1 bg-[#F8F9FA] border border-[#E4E7EB] rounded-md">
                        Meeting link assigned upon confirmation
                      </span>
                    )}

                    {canModify && (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          leadingIcon={<RefreshCw className="w-3 h-3" aria-hidden="true" />}
                          onClick={() => {
                            setRescheduleTarget(b);
                            setReschedDate(b.date);
                          }}
                        >
                          Reschedule
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void onUpdateConsultation(b.id, { status: 'cancelled' })
                          }
                          className="text-[#B91C1C] border-[#FECACA] hover:bg-[#FEF2F2]"
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Support Cases */}
      <Card padding="lg" className="space-y-4">
        <SectionHeader
          title="Support cases & status updates"
          description="Track requests submitted by your team alongside verified Customer Success actions."
        />

        {supportCases.length === 0 ? (
          <EmptyState
            icon={<LifeBuoy className="w-5 h-5" aria-hidden="true" />}
            title="No active support cases"
            description="Any written support requests or flagged health issues will be tracked here."
          />
        ) : (
          <div className="divide-y divide-[#E4E7EB] border border-[#E4E7EB] rounded-xl overflow-hidden">
            {supportCases.map((sc) => (
              <div key={sc.id} className="p-4 bg-white space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#111318]">{sc.title}</span>
                    <span className="text-[#6E7785]">· {sc.category}</span>
                    <StatusTag tone="neutral" className="capitalize">
                      {sc.status.replace('_', ' ')}
                    </StatusTag>
                    {sc.origin === 'ai_signal' && !sc.humanVerified && (
                      <StatusTag tone="warning">AI Signal · Pending Review</StatusTag>
                    )}
                    {sc.humanVerified && (
                      <StatusTag tone="success">Human Verified</StatusTag>
                    )}
                  </div>
                  <span className="text-[11px] text-[#6E7785] tabular-nums">
                    Updated {formatRelativeDate(sc.updatedAt)}
                  </span>
                </div>
                {sc.supportingEvidence.length > 0 && (
                  <p className="text-xs text-[#4E5663]">
                    Evidence: {sc.supportingEvidence.join(' · ')}
                  </p>
                )}
                {sc.activityHistory.length > 0 && (
                  <p className="text-[11px] text-[#6E7785]">
                    Latest update ({sc.activityHistory[sc.activityHistory.length - 1].actor}):{' '}
                    {sc.activityHistory[sc.activityHistory.length - 1].note}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Escape-Closable Reschedule Modal */}
      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={
          rescheduleTarget
            ? `Reschedule ${rescheduleTarget.confirmationCode}`
            : 'Reschedule consultation'
        }
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="reschedule-consultation-form"
              variant="primary"
              disabled={reschedBusy || !reschedSlot}
            >
              {reschedBusy ? 'Updating...' : 'Save new time'}
            </Button>
          </>
        }
      >
        <form id="reschedule-consultation-form" onSubmit={handleConfirmReschedule} className="space-y-4">
          <div>
            <FieldLabel htmlFor="resched-date">New date</FieldLabel>
            <Input
              id="resched-date"
              type="date"
              required
              value={reschedDate}
              onChange={(e) => setReschedDate(e.target.value)}
              className="font-mono"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#4E5663] mb-1.5">
              Available slots
            </span>
            {reschedSlots.length === 0 ? (
              <p className="text-xs text-[#6E7785]">No open slots on this date.</p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {reschedSlots.map((slot) => (
                  <button
                    key={slot.slotId}
                    type="button"
                    disabled={!slot.available}
                    onClick={() => setReschedSlot(slot.startTime)}
                    className={`h-9 text-xs font-mono rounded-lg border transition-colors ${
                      !slot.available
                        ? 'bg-[#F3F4F6] text-[#9CA3AF] border-[#E5E7EB] line-through cursor-not-allowed'
                        : reschedSlot === slot.startTime
                          ? 'bg-[#111318] text-white border-[#111318] cursor-pointer'
                          : 'bg-white text-[#111318] border-[#D4D9E1] hover:border-[#111318] cursor-pointer'
                    }`}
                  >
                    {slot.startTime}
                  </button>
                ))}
              </div>
            )}
          </div>

          {reschedError && <ErrorBanner message={reschedError} />}
        </form>
      </Modal>
    </div>
  );
};
