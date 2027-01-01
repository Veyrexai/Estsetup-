import fs from 'node:fs';
import path from 'node:path';
import type { PublicWidgetSnapshot, VisitorConversation } from '../src/types/domain.ts';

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

export interface PersistentStoreState {
  version: number;
  widgets: Record<string, StoredWidgetRecord>;
  leads: Record<string, WidgetLeadSubmission[]>;
  conversations: Record<string, VisitorConversation[]>;
  idempotency: Record<string, { timestamp: number; response: unknown }>;
  securityLogs: SecurityEvent[];
}

function resolveStorePath(): string {
  if (process.env.ESTSETUP_STORE_PATH) {
    return path.resolve(process.env.ESTSETUP_STORE_PATH);
  }
  return path.resolve(process.cwd(), '.data', 'estsetup-store.json');
}

function createEmptyState(): PersistentStoreState {
  return {
    version: 1,
    widgets: {},
    leads: {},
    conversations: {},
    idempotency: {},
    securityLogs: [],
  };
}

let cachedState: PersistentStoreState | null = null;
let loadedPath: string | null = null;

export function getPersistentStore(): PersistentStoreState {
  const targetPath = resolveStorePath();
  if (cachedState && loadedPath === targetPath) {
    return cachedState;
  }

  try {
    if (fs.existsSync(targetPath)) {
      const raw = fs.readFileSync(targetPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistentStoreState>;
      cachedState = {
        version: 1,
        widgets: parsed.widgets ?? {},
        leads: parsed.leads ?? {},
        conversations: parsed.conversations ?? {},
        idempotency: parsed.idempotency ?? {},
        securityLogs: Array.isArray(parsed.securityLogs) ? parsed.securityLogs : [],
      };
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

export function flushPersistentStore(): void {
  const state = getPersistentStore();
  const targetPath = resolveStorePath();
  const dir = path.dirname(targetPath);

  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${targetPath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    console.warn('[ESTSETUP] Could not flush persistent store:', err instanceof Error ? err.message : err);
  }
}

export function reloadPersistentStoreFromDisk(): PersistentStoreState {
  cachedState = null;
  loadedPath = null;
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
