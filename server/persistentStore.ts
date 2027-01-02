import fs from 'node:fs';
import path from 'node:path';
import type {
  AppErrorEvent,
  ConsultationBooking,
  HealthIssueSeverity,
  InboxThread,
  PublicSiteSnapshot,
  PublicWidgetSnapshot,
  SupportCase,
  VisitorConversation,
} from '../src/types/domain.ts';
import {
  getStoreBackendInfo,
  isFirestoreBackendRequested,
  loadStoreFromFirestore,
  saveStoreToFirestore,
  type StoreBackendInfo,
} from './firestoreBackend.ts';

export interface StoredInboxThread extends InboxThread {
  visitorToken: string;
}

export interface WidgetLeadSubmission {
  id: string;
  widgetId: string;
  orgId: string;
  name: string;
  email: string;
  phone: string;
  propertyId: string;
  propertyName: string;
  preferredDate: string;
  message: string;
  origin: string;
  conversationId?: string;
  createdAt: string;
}

export interface StoredWidgetRecord {
  snapshot: PublicWidgetSnapshot;
  ownerUid: string;
  orgId: string;
  domainVerificationStatus: 'pending' | 'verified' | 'failed';
  verifiedDomain: string;
  verifiedAt: string;
  usageMonthKey: string;
  monthlyMessagesUsed: number;
  totalConversations: number;
  totalMessages: number;
  totalLeadsCaptured: number;
  updatedAt: string;
}

export interface SecurityEvent {
  id: string;
  timestamp: string;
  type: 'domain_blocked' | 'auth_rejected' | 'spam_blocked' | 'duplicate_lead' | 'quota_blocked' | 'domain_verified';
  widgetId?: string;
  origin?: string;
  detail: string;
}

export interface StoredSiteRecord {
  snapshot: PublicSiteSnapshot;
  ownerUid: string;
  orgId: string;
  updatedAt: string;
}

export interface TenantHealthSnapshot {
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
    severity: HealthIssueSeverity;
    title: string;
    category: string;
    evidenceCount: number;
    recommendedAction: string;
  }>;
  lastSyncedAt: string;
}

export interface AdminAuditRecord {
  id: string;
  adminEmail: string;
  action: string;
  targetOrgId: string;
  detail: string;
  createdAt: string;
}

export interface PlatformPricingConfig {
  planName: string;
  setupFee: number;
  monthlyFee: number;
  includedMessages: number;
  overagePerMessage: number;
}

export interface PersistentStoreState {
  version: number;
  widgets: Record<string, StoredWidgetRecord>;
  sites: Record<string, StoredSiteRecord>;
  leads: Record<string, WidgetLeadSubmission[]>;
  conversations: Record<string, VisitorConversation[]>;
  inboxThreads: Record<string, StoredInboxThread[]>;
  idempotency: Record<string, { timestamp: number; response: unknown }>;
  securityLogs: SecurityEvent[];
  consultations: ConsultationBooking[];
  supportCases: SupportCase[];
  errorEvents: AppErrorEvent[];
  tenantHealthSnapshots: Record<string, TenantHealthSnapshot>;
  adminAuditLogs: AdminAuditRecord[];
  platformPricing?: PlatformPricingConfig;
}

export interface StoreHealthStatus {
  backend: StoreBackendInfo;
  hydratedFromFirestore: boolean;
  lastWriteAt: string | null;
  lastWriteError: string | null;
  readOnlyFilesystemFallback: boolean;
}

function resolveStorePath(): string {
  if (process.env.ESTSETUP_STORE_PATH) {
    return path.resolve(process.env.ESTSETUP_STORE_PATH);
  }
  return path.resolve(process.cwd(), '.data', 'estsetup-store.json');
}

function createEmptyState(): PersistentStoreState {
  return {
    version: 2,
    widgets: {},
    sites: {},
    leads: {},
    conversations: {},
    inboxThreads: {},
    idempotency: {},
    securityLogs: [],
    consultations: [],
    supportCases: [],
    errorEvents: [],
    tenantHealthSnapshots: {},
    adminAuditLogs: [],
  };
}

let cachedState: PersistentStoreState | null = null;
let loadedPath: string | null = null;
let hydratedFromFirestore = false;
let hydrationPromise: Promise<void> | null = null;
let lastWriteAt: string | null = null;
let lastWriteError: string | null = null;
let warnedProductionJson = false;
let pendingFirestoreFlush: Promise<void> | null = null;

function mergeParsedState(parsed: Partial<PersistentStoreState>): PersistentStoreState {
  return {
    version: 2,
    widgets: parsed.widgets ?? {},
    sites: parsed.sites ?? {},
    leads: parsed.leads ?? {},
    conversations: parsed.conversations ?? {},
    inboxThreads: parsed.inboxThreads ?? {},
    idempotency: parsed.idempotency ?? {},
    securityLogs: Array.isArray(parsed.securityLogs) ? parsed.securityLogs : [],
    consultations: Array.isArray(parsed.consultations) ? parsed.consultations : [],
    supportCases: Array.isArray(parsed.supportCases) ? parsed.supportCases : [],
    errorEvents: Array.isArray(parsed.errorEvents) ? parsed.errorEvents : [],
    tenantHealthSnapshots: parsed.tenantHealthSnapshots ?? {},
    adminAuditLogs: Array.isArray(parsed.adminAuditLogs) ? parsed.adminAuditLogs : [],
    ...(parsed.platformPricing ? { platformPricing: parsed.platformPricing } : {}),
  };
}

export function getPersistentStore(): PersistentStoreState {
  const targetPath = resolveStorePath();
  if (cachedState && loadedPath === targetPath) {
    return cachedState;
  }

  try {
    if (fs.existsSync(targetPath)) {
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistentStoreState>;
      cachedState = mergeParsedState(parsed);
      loadedPath = targetPath;
      return cachedState;
    }
  } catch (err) {
    console.warn('[ESTSETUP] Could not read persistent store, starting clean:', err instanceof Error ? err.message : err);
  }

  cachedState = createEmptyState();
  loadedPath = targetPath;
  return cachedState;
}

export async function hydrateStoreIfConfigured(): Promise<void> {
  if (!isFirestoreBackendRequested()) {
    if (process.env.NODE_ENV === 'production' && !warnedProductionJson) {
      warnedProductionJson = true;
      console.warn(
        '[ESTSETUP] Running in production with local JSON persistence. Configure FIREBASE_SERVICE_ACCOUNT_JSON + ESTSETUP_STORE_BACKEND=firestore for durable serverless storage.'
      );
    }
    return;
  }
  if (hydratedFromFirestore) return;
  if (hydrationPromise) return hydrationPromise;

  hydrationPromise = (async () => {
    try {
      const remote = await loadStoreFromFirestore();
      if (remote) {
        cachedState = mergeParsedState(remote);
        loadedPath = resolveStorePath();
        hydratedFromFirestore = true;
        lastWriteError = null;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastWriteError = `Firestore hydration failed: ${msg}`;
      console.error('[ESTSETUP] Firestore hydration error:', msg);
    } finally {
      hydrationPromise = null;
    }
  })();

  return hydrationPromise;
}

export function flushPersistentStore(): void {
  const state = getPersistentStore();

  if (isFirestoreBackendRequested()) {
    pendingFirestoreFlush = saveStoreToFirestore(state)
      .then(() => {
        lastWriteAt = new Date().toISOString();
        lastWriteError = null;
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        lastWriteError = `Firestore write failed: ${msg}`;
        console.error('[ESTSETUP] Could not flush store to Firestore:', msg);
      });
    return;
  }

  const targetPath = resolveStorePath();
  const dir = path.dirname(targetPath);

  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${targetPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, targetPath);
    lastWriteAt = new Date().toISOString();
    lastWriteError = null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastWriteError = msg;
    console.warn('[ESTSETUP] Could not flush persistent store:', msg);
  }
}

export async function awaitPendingStoreFlush(): Promise<void> {
  if (pendingFirestoreFlush) {
    await pendingFirestoreFlush;
  }
}

export function getStoreHealth(): StoreHealthStatus {
  const backend = getStoreBackendInfo();
  const readOnlyFilesystemFallback =
    backend.mode === 'json' &&
    Boolean(lastWriteError && /EROFS|EACCES|EPERM|read-only/i.test(lastWriteError));
  return {
    backend,
    hydratedFromFirestore,
    lastWriteAt,
    lastWriteError,
    readOnlyFilesystemFallback,
  };
}

export function reloadPersistentStoreFromDisk(): PersistentStoreState {
  cachedState = null;
  loadedPath = null;
  hydratedFromFirestore = false;
  return getPersistentStore();
}

export function appendSecurityEvent(event: Omit<SecurityEvent, 'id' | 'timestamp'>): void {
  const store = getPersistentStore();
  store.securityLogs.unshift({
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...event,
  });
  if (store.securityLogs.length > 200) {
    store.securityLogs.length = 200;
  }
  flushPersistentStore();
}
