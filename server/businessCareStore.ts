import {
  flushPersistentStore,
  getPersistentStore,
  type AdminAuditRecord,
  type TenantHealthSnapshot,
} from './persistentStore.ts';
import type {
  AppErrorEvent,
  ConsultationBooking,
  ConsultationCategory,
  ConsultationSlot,
  ConsultationStatus,
  HealthIssueSeverity,
  SupportCase,
  SupportCaseCategory,
  SupportCaseStatus,
} from '../src/types/domain.ts';

const STANDARD_SLOTS: Array<{ startTime: string; endTime: string }> = [
  { startTime: '09:00', endTime: '09:45' },
  { startTime: '10:30', endTime: '11:15' },
  { startTime: '13:00', endTime: '13:45' },
  { startTime: '14:30', endTime: '15:15' },
  { startTime: '16:00', endTime: '16:45' },
];

const ACTIVE_BOOKING_STATUSES = new Set<ConsultationStatus>([
  'requested',
  'confirmed',
  'rescheduled',
]);

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSundayUtc(dateStr: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return true;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(d.getTime()) || d.getUTCDay() === 0;
}

function buildConfirmationCode(id: string): string {
  const tail = id.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase();
  return `EST-${tail || '10001'}`;
}

export function getConsultationSlots(date: string, timezone = 'UTC'): ConsultationSlot[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isSundayUtc(date)) {
    return [];
  }
  const store = getPersistentStore();
  const occupiedSlots = new Set(
    store.consultations
      .filter((c) => c.date === date && ACTIVE_BOOKING_STATUSES.has(c.status))
      .map((c) => c.timeSlot)
  );

  return STANDARD_SLOTS.map((slot) => ({
    slotId: `${date}_${slot.startTime}`,
    date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    timezone,
    available: !occupiedSlots.has(slot.startTime),
  }));
}

export function listConsultationsForOrg(orgId: string): ConsultationBooking[] {
  const store = getPersistentStore();
  return store.consultations
    .filter((c) => c.orgId === orgId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function createConsultationBooking(input: {
  orgId: string;
  businessName: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string;
  category: ConsultationCategory;
  date: string;
  timeSlot: string;
  timezone: string;
  notes: string;
}):
  | { ok: true; booking: ConsultationBooking }
  | { ok: false; status: number; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false, status: 400, error: 'Select a valid YYYY-MM-DD date.' };
  }
  const slots = getConsultationSlots(input.date, input.timezone);
  const matchingSlot = slots.find((s) => s.startTime === input.timeSlot);
  if (!matchingSlot) {
    return {
      ok: false,
      status: 400,
      error: 'Selected time slot is outside consultation hours (Mon–Sat).',
    };
  }
  if (!matchingSlot.available) {
    return {
      ok: false,
      status: 409,
      error: `Time slot ${input.timeSlot} on ${input.date} is already booked. Choose another open slot.`,
    };
  }

  const store = getPersistentStore();
  const id = `cons_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const baseMeetingUrl = (process.env.CONSULTATION_MEETING_BASE_URL || '').trim();
  const videoConfigured = Boolean(baseMeetingUrl) && isSafeHttpUrl(baseMeetingUrl);
  const videoMeetingUrl = videoConfigured
    ? `${baseMeetingUrl.replace(/\/+$/, '')}/${encodeURIComponent(id)}`
    : '';

  const booking: ConsultationBooking = {
    id,
    orgId: input.orgId,
    businessName: input.businessName.trim().slice(0, 120) || 'ESTSETUP Workspace',
    requesterName: input.requesterName.trim().slice(0, 120),
    requesterEmail: input.requesterEmail.trim().slice(0, 160),
    requesterPhone: input.requesterPhone.trim().slice(0, 40),
    category: input.category,
    date: input.date,
    timeSlot: input.timeSlot,
    timezone: input.timezone.trim().slice(0, 64) || 'UTC',
    notes: input.notes.trim().slice(0, 1200),
    status: 'requested',
    confirmationCode: buildConfirmationCode(id),
    videoMeetingUrl,
    videoProviderConfigured: videoConfigured,
    assignedSpecialist: '',
    createdAt: now,
    updatedAt: now,
  };

  store.consultations.unshift(booking);
  if (store.consultations.length > 500) {
    store.consultations.length = 500;
  }
  flushPersistentStore();
  return { ok: true, booking };
}

export function updateConsultationBooking(input: {
  bookingId: string;
  callerOrgId: string | null;
  isPlatformAdmin: boolean;
  adminEmail?: string;
  date?: string;
  timeSlot?: string;
  timezone?: string;
  notes?: string;
  status?: ConsultationStatus;
  assignedSpecialist?: string;
  videoMeetingUrl?: string;
}):
  | { ok: true; booking: ConsultationBooking }
  | { ok: false; status: number; error: string } {
  const store = getPersistentStore();
  const existing = store.consultations.find((c) => c.id === input.bookingId);
  if (!existing) {
    return { ok: false, status: 404, error: 'Consultation booking not found.' };
  }

  if (!input.isPlatformAdmin && existing.orgId !== input.callerOrgId) {
    return { ok: false, status: 403, error: 'Forbidden: booking belongs to another organization.' };
  }

  const nextDate = input.date ?? existing.date;
  const nextSlot = input.timeSlot ?? existing.timeSlot;
  const scheduleChanged = nextDate !== existing.date || nextSlot !== existing.timeSlot;

  if (scheduleChanged) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate) || isSundayUtc(nextDate)) {
      return { ok: false, status: 400, error: 'Selected reschedule date is unavailable.' };
    }
    const validTime = STANDARD_SLOTS.some((s) => s.startTime === nextSlot);
    if (!validTime) {
      return { ok: false, status: 400, error: 'Selected time slot is invalid.' };
    }
    const conflict = store.consultations.find(
      (c) =>
        c.id !== existing.id &&
        c.date === nextDate &&
        c.timeSlot === nextSlot &&
        ACTIVE_BOOKING_STATUSES.has(c.status)
    );
    if (conflict) {
      return {
        ok: false,
        status: 409,
        error: `Slot ${nextSlot} on ${nextDate} is already taken.`,
      };
    }
  }

  if (input.videoMeetingUrl !== undefined) {
    if (!input.isPlatformAdmin) {
      return { ok: false, status: 403, error: 'Only platform specialists can configure meeting links.' };
    }
    if (!isSafeHttpUrl(input.videoMeetingUrl)) {
      return { ok: false, status: 400, error: 'Video meeting URL must use http:// or https://.' };
    }
  }

  if (!input.isPlatformAdmin && input.status && !['cancelled', 'rescheduled'].includes(input.status)) {
    return { ok: false, status: 403, error: 'Customers may only cancel or reschedule a booking.' };
  }

  existing.date = nextDate;
  existing.timeSlot = nextSlot;
  if (input.timezone !== undefined) existing.timezone = input.timezone.slice(0, 64);
  if (input.notes !== undefined) existing.notes = input.notes.slice(0, 1200);
  if (input.status !== undefined) {
    existing.status = input.status;
  } else if (scheduleChanged && existing.status !== 'cancelled' && existing.status !== 'completed') {
    existing.status = 'rescheduled';
  }

  if (input.isPlatformAdmin) {
    if (input.assignedSpecialist !== undefined) {
      existing.assignedSpecialist = input.assignedSpecialist.trim().slice(0, 100);
    }
    if (input.videoMeetingUrl !== undefined) {
      const cleaned = input.videoMeetingUrl.trim().slice(0, 300);
      existing.videoMeetingUrl = cleaned;
      existing.videoProviderConfigured = Boolean(cleaned);
    }
    appendAdminAudit({
      adminEmail: input.adminEmail || 'platform_admin',
      action: `consultation_${existing.status}`,
      targetOrgId: existing.orgId,
      detail: `Updated consultation ${existing.confirmationCode} (${existing.date} ${existing.timeSlot}).`,
    });
  }

  existing.updatedAt = new Date().toISOString();
  flushPersistentStore();
  return { ok: true, booking: existing };
}

export function listSupportCasesForOrg(orgId: string): SupportCase[] {
  const store = getPersistentStore();
  return store.supportCases
    .filter((c) => c.orgId === orgId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createCustomerSupportCase(input: {
  orgId: string;
  businessName: string;
  contactEmail: string;
  category: SupportCaseCategory;
  severity: HealthIssueSeverity;
  title: string;
  supportingEvidence: string[];
  recommendedNextAction: string;
  linkedIssueId?: string;
  origin?: 'customer_request' | 'ai_signal';
}): SupportCase {
  const store = getPersistentStore();
  const origin = input.origin ?? 'customer_request';
  const now = new Date().toISOString();

  // Deduplicate open cases for the same linkedIssueId or origin/category
  const existingOpen = store.supportCases.find(
    (c) =>
      c.orgId === input.orgId &&
      c.status !== 'resolved' &&
      ((input.linkedIssueId && c.linkedIssueId === input.linkedIssueId) ||
        (origin === 'ai_signal' && c.origin === 'ai_signal' && c.category === input.category))
  );

  if (existingOpen) {
    existingOpen.supportingEvidence = Array.from(
      new Set([...existingOpen.supportingEvidence, ...input.supportingEvidence])
    ).slice(0, 12);
    existingOpen.updatedAt = now;
    flushPersistentStore();
    return existingOpen;
  }

  const supportCase: SupportCase = {
    id: `case_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    orgId: input.orgId,
    businessName: input.businessName.trim().slice(0, 120) || 'ESTSETUP Workspace',
    contactEmail: input.contactEmail.trim().slice(0, 160),
    category: input.category,
    severity: input.severity,
    origin,
    humanVerified: false,
    requiresHumanReview: true,
    title: input.title.trim().slice(0, 180),
    supportingEvidence: input.supportingEvidence.slice(0, 15).map((s) => s.slice(0, 240)),
    recommendedNextAction: input.recommendedNextAction.trim().slice(0, 500),
    status: 'open',
    assignedRep: '',
    linkedIssueId: input.linkedIssueId?.slice(0, 128),
    activityHistory: [
      {
        id: `act_${Date.now()}`,
        actor: origin === 'ai_signal' ? 'Business Care AI Monitor' : input.businessName || 'Workspace Owner',
        actorRole: origin === 'ai_signal' ? 'ai_monitor' : 'customer',
        note:
          origin === 'ai_signal'
            ? 'Operational signal flagged for Customer Success human review.'
            : 'Customer requested human assistance from workspace.',
        createdAt: now,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  store.supportCases.unshift(supportCase);
  if (store.supportCases.length > 500) {
    store.supportCases.length = 500;
  }
  flushPersistentStore();
  return supportCase;
}

export function updateSupportCaseByAdmin(input: {
  caseId: string;
  adminEmail: string;
  status?: SupportCaseStatus;
  assignedRep?: string;
  humanVerified?: boolean;
  recommendedNextAction?: string;
  note?: string;
}):
  | { ok: true; supportCase: SupportCase }
  | { ok: false; status: number; error: string } {
  const store = getPersistentStore();
  const target = store.supportCases.find((c) => c.id === input.caseId);
  if (!target) {
    return { ok: false, status: 404, error: 'Support case not found.' };
  }

  const now = new Date().toISOString();
  if (input.status !== undefined) target.status = input.status;
  if (input.assignedRep !== undefined) target.assignedRep = input.assignedRep.trim().slice(0, 100);
  if (input.humanVerified !== undefined) {
    target.humanVerified = input.humanVerified;
    target.requiresHumanReview = !input.humanVerified;
  }
  if (input.recommendedNextAction !== undefined) {
    target.recommendedNextAction = input.recommendedNextAction.trim().slice(0, 500);
  }

  const noteText =
    input.note?.trim() ||
    `Case updated by ${input.adminEmail}: status=${target.status}, humanVerified=${target.humanVerified}${
      target.assignedRep ? `, rep=${target.assignedRep}` : ''
    }.`;

  target.activityHistory.push({
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    actor: input.adminEmail,
    actorRole: 'platform_admin',
    note: noteText.slice(0, 400),
    createdAt: now,
  });
  if (target.activityHistory.length > 40) {
    target.activityHistory = target.activityHistory.slice(-40);
  }

  target.updatedAt = now;

  appendAdminAudit({
    adminEmail: input.adminEmail,
    action: 'support_case_updated',
    targetOrgId: target.orgId,
    detail: `Case "${target.title}" -> status=${target.status}, verified=${target.humanVerified}`,
  });

  flushPersistentStore();
  return { ok: true, supportCase: target };
}

export function recordAppErrorEvent(input: {
  orgId: string;
  surface: string;
  errorCode: string;
  message: string;
  businessName?: string;
  contactEmail?: string;
}): { event: AppErrorEvent; escalatedCase: SupportCase | null } {
  const store = getPersistentStore();
  const now = new Date().toISOString();
  const event: AppErrorEvent = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    orgId: input.orgId,
    surface: input.surface.trim().slice(0, 80) || 'workspace',
    errorCode: input.errorCode.trim().slice(0, 64) || 'RUNTIME_ERROR',
    message: input.message.trim().slice(0, 300),
    occurredAt: now,
  };

  store.errorEvents.unshift(event);
  if (store.errorEvents.length > 400) {
    store.errorEvents.length = 400;
  }

  const weekAgo = Date.now() - 7 * 24 * 3_600_000;
  const recentOrgErrors = store.errorEvents.filter(
    (e) => e.orgId === input.orgId && Date.parse(e.occurredAt) >= weekAgo
  );

  let escalatedCase: SupportCase | null = null;
  if (recentOrgErrors.length >= 3) {
    escalatedCase = createCustomerSupportCase({
      orgId: input.orgId,
      businessName: input.businessName || 'ESTSETUP Workspace',
      contactEmail: input.contactEmail || '',
      category: 'Repeated Technical Failures',
      severity: recentOrgErrors.length >= 5 ? 'critical' : 'high',
      title: `Repeated application errors (${recentOrgErrors.length} in 7 days)`,
      supportingEvidence: recentOrgErrors
        .slice(0, 5)
        .map((e) => `${e.surface} [${e.errorCode}]: ${e.message}`),
      recommendedNextAction:
        'Verify customer environment logs and reach out before failed saves disrupt portfolio updates.',
      origin: 'ai_signal',
    });
  }

  flushPersistentStore();
  return { event, escalatedCase };
}

export function listErrorEventsForOrg(orgId: string): AppErrorEvent[] {
  const store = getPersistentStore();
  return store.errorEvents.filter((e) => e.orgId === orgId).slice(0, 40);
}

export function syncTenantHealthSnapshot(snapshot: TenantHealthSnapshot): {
  snapshot: TenantHealthSnapshot;
  autoFlaggedCases: SupportCase[];
} {
  const store = getPersistentStore();
  store.tenantHealthSnapshots[snapshot.orgId] = snapshot;

  const autoFlaggedCases: SupportCase[] = [];

  if (snapshot.allowSupportDiagnostics) {
    if (snapshot.criticalCount > 0) {
      autoFlaggedCases.push(
        createCustomerSupportCase({
          orgId: snapshot.orgId,
          businessName: snapshot.businessName,
          contactEmail: snapshot.contactEmail,
          category: 'Unresolved Portfolio Alert',
          severity: 'critical',
          title: `${snapshot.criticalCount} critical operational issue${snapshot.criticalCount > 1 ? 's' : ''} detected`,
          supportingEvidence: snapshot.topSignals.map((s) => `${s.title} (${s.evidenceCount} affected)`),
          recommendedNextAction:
            snapshot.topSignals[0]?.recommendedAction ||
            'Review flagged property status or payment mismatch with organization owner.',
          origin: 'ai_signal',
        })
      );
    }

    if (snapshot.onboardingCompletionPercent < 60 && snapshot.highCount > 0) {
      autoFlaggedCases.push(
        createCustomerSupportCase({
          orgId: snapshot.orgId,
          businessName: snapshot.businessName,
          contactEmail: snapshot.contactEmail,
          category: 'Incomplete Onboarding',
          severity: 'medium',
          title: `Onboarding stalled at ${snapshot.onboardingCompletionPercent}%`,
          supportingEvidence: snapshot.topSignals.slice(0, 4).map((s) => s.title),
          recommendedNextAction:
            'Offer a 15-minute guided setup consultation to publish website and activate AI assistant.',
          origin: 'ai_signal',
        })
      );
    }

    if (snapshot.unfollowedLeadsCount >= 3) {
      autoFlaggedCases.push(
        createCustomerSupportCase({
          orgId: snapshot.orgId,
          businessName: snapshot.businessName,
          contactEmail: snapshot.contactEmail,
          category: 'Operational Issue',
          severity: 'high',
          title: `${snapshot.unfollowedLeadsCount} buyer inquiries awaiting follow-up`,
          supportingEvidence: [
            `Unfollowed inquiries count: ${snapshot.unfollowedLeadsCount}`,
            `Health status: ${snapshot.overallStatus}`,
          ],
          recommendedNextAction:
            'Guide team lead on setting up lead assignment notifications and AI follow-up summaries.',
          origin: 'ai_signal',
        })
      );
    }
  }

  flushPersistentStore();
  return { snapshot, autoFlaggedCases };
}

export function appendAdminAudit(entry: Omit<AdminAuditRecord, 'id' | 'createdAt'>): void {
  const store = getPersistentStore();
  store.adminAuditLogs.unshift({
    id: `admaud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (store.adminAuditLogs.length > 200) {
    store.adminAuditLogs.length = 200;
  }
  flushPersistentStore();
}

export function getCustomerSuccessOverview(adminEmail: string) {
  const store = getPersistentStore();
  appendAdminAudit({
    adminEmail,
    action: 'customer_success_viewed',
    targetOrgId: 'platform',
    detail: `Viewed Customer Success dashboard (${Object.keys(store.tenantHealthSnapshots).length} tenants, ${store.supportCases.length} support cases).`,
  });

  const tenants = Object.values(store.tenantHealthSnapshots).sort(
    (a, b) =>
      (b.criticalCount - a.criticalCount) ||
      (b.highCount - a.highCount) ||
      b.lastSyncedAt.localeCompare(a.lastSyncedAt)
  );

  const supportCases = [...store.supportCases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const consultations = [...store.consultations].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    tenants,
    supportCases,
    consultations,
    adminAuditLogs: store.adminAuditLogs.slice(0, 40),
  };
}
