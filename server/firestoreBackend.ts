import { initializeApp, getApps, getApp, cert, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import type { PersistentStoreState } from './persistentStore.ts';

export interface StoreBackendInfo {
  mode: 'firestore' | 'json';
  configured: boolean;
  projectId: string;
  databaseId: string;
  credentialsSource: 'service_account_json' | 'application_default' | 'none';
  reason: string;
}

const SYSTEM_COLLECTION = 'estsetup_system';
const STATE_DOC_ID = 'platform_state_v2';

let cachedAdminApp: App | null = null;
let cachedAdminAuth: Auth | null = null;
let cachedAdminDb: Firestore | null = null;
let firestoreInitError: string | null = null;

function hasServiceAccountJson(): boolean {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
}

function hasApplicationDefaultCreds(): boolean {
  return Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim());
}

export function isFirestoreBackendRequested(): boolean {
  const flag = (process.env.ESTSETUP_STORE_BACKEND || '').trim().toLowerCase();
  if (flag === 'json') return false;
  if (flag === 'firestore') return true;
  if ((process.env.FIRESTORE_ADMIN_ENABLED || '').trim().toLowerCase() === 'true') return true;
  return hasServiceAccountJson() || hasApplicationDefaultCreds();
}

export function getStoreBackendInfo(): StoreBackendInfo {
  const requested = isFirestoreBackendRequested();
  const credentialsSource = hasServiceAccountJson()
    ? 'service_account_json'
    : hasApplicationDefaultCreds()
      ? 'application_default'
      : 'none';

  if (!requested) {
    return {
      mode: 'json',
      configured: false,
      projectId: process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
      databaseId: process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
      credentialsSource,
      reason:
        process.env.NODE_ENV === 'production'
          ? 'No Firestore Admin credentials configured. Set FIREBASE_SERVICE_ACCOUNT_JSON (or GOOGLE_APPLICATION_CREDENTIALS) and ESTSETUP_STORE_BACKEND=firestore for durable serverless persistence.'
          : 'Using local JSON store for development/tests.',
    };
  }

  return {
    mode: 'firestore',
    configured: !firestoreInitError,
    projectId: process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId,
    databaseId: process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId,
    credentialsSource,
    reason: firestoreInitError
      ? `Firestore Admin initialization failed: ${firestoreInitError}`
      : 'Firestore Admin SDK durable backend enabled.',
  };
}

export function getFirebaseAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;
  if (getApps().length > 0) {
    cachedAdminApp = getApp();
    return cachedAdminApp;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawSa) {
    try {
      const parsed = JSON.parse(rawSa) as Record<string, string>;
      cachedAdminApp = initializeApp({
        credential: cert(parsed as Parameters<typeof cert>[0]),
        projectId: parsed.project_id || projectId,
      });
      return cachedAdminApp;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid FIREBASE_SERVICE_ACCOUNT_JSON';
      firestoreInitError = msg;
      throw new Error(`Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration: ${msg}`);
    }
  }

  cachedAdminApp = initializeApp({ projectId });
  return cachedAdminApp;
}

export function getFirebaseAdminAuth(): Auth {
  if (!cachedAdminAuth) {
    cachedAdminAuth = getAuth(getFirebaseAdminApp());
  }
  return cachedAdminAuth;
}

export function getFirebaseAdminFirestore(): Firestore {
  if (cachedAdminDb) return cachedAdminDb;
  try {
    const dbId = process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;
    const app = getFirebaseAdminApp();
    cachedAdminDb = dbId && dbId !== '(default)' ? getFirestore(app, dbId) : getFirestore(app);
    firestoreInitError = null;
    return cachedAdminDb;
  } catch (err) {
    firestoreInitError = err instanceof Error ? err.message : String(err);
    throw err;
  }
}

export async function loadStoreFromFirestore(): Promise<Partial<PersistentStoreState> | null> {
  if (!isFirestoreBackendRequested()) return null;
  const db = getFirebaseAdminFirestore();
  const [
    metaSnap,
    widgetsSnap,
    sitesSnap,
    consultationsSnap,
    casesSnap,
    healthSnap,
    auditSnap,
  ] = await Promise.all([
    db.collection(SYSTEM_COLLECTION).doc(STATE_DOC_ID).get(),
    db.collection('estsetup_widgets').get(),
    db.collection('estsetup_sites').get(),
    db.collection('estsetup_consultations').get(),
    db.collection('estsetup_support_cases').get(),
    db.collection('estsetup_health_snapshots').get(),
    db.collection('estsetup_admin_audit').orderBy('createdAt', 'desc').limit(200).get(),
  ]);

  const meta = metaSnap.exists ? (metaSnap.data() as Partial<PersistentStoreState>) : {};

  const widgets: PersistentStoreState['widgets'] = { ...(meta.widgets ?? {}) };
  for (const doc of widgetsSnap.docs) {
    widgets[doc.id] = doc.data() as PersistentStoreState['widgets'][string];
  }

  const sites: PersistentStoreState['sites'] = { ...(meta.sites ?? {}) };
  for (const doc of sitesSnap.docs) {
    sites[doc.id] = doc.data() as PersistentStoreState['sites'][string];
  }

  const consultations =
    consultationsSnap.docs.length > 0
      ? consultationsSnap.docs.map((d) => d.data() as PersistentStoreState['consultations'][number])
      : Array.isArray(meta.consultations)
        ? meta.consultations
        : [];

  const supportCases =
    casesSnap.docs.length > 0
      ? casesSnap.docs.map((d) => d.data() as PersistentStoreState['supportCases'][number])
      : Array.isArray(meta.supportCases)
        ? meta.supportCases
        : [];

  const tenantHealthSnapshots: PersistentStoreState['tenantHealthSnapshots'] = {
    ...(meta.tenantHealthSnapshots ?? {}),
  };
  for (const doc of healthSnap.docs) {
    tenantHealthSnapshots[doc.id] = doc.data() as PersistentStoreState['tenantHealthSnapshots'][string];
  }

  const adminAuditLogs =
    auditSnap.docs.length > 0
      ? auditSnap.docs.map((d) => d.data() as PersistentStoreState['adminAuditLogs'][number])
      : Array.isArray(meta.adminAuditLogs)
        ? meta.adminAuditLogs
        : [];

  return {
    version: 2,
    widgets,
    sites,
    leads: meta.leads ?? {},
    conversations: meta.conversations ?? {},
    inboxThreads: meta.inboxThreads ?? {},
    idempotency: meta.idempotency ?? {},
    securityLogs: Array.isArray(meta.securityLogs) ? meta.securityLogs : [],
    consultations,
    supportCases,
    errorEvents: Array.isArray(meta.errorEvents) ? meta.errorEvents : [],
    tenantHealthSnapshots,
    adminAuditLogs,
    ...(meta.platformPricing ? { platformPricing: meta.platformPricing } : {}),
  };
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `doc_${Date.now()}`;
}

export async function saveStoreToFirestore(state: PersistentStoreState): Promise<void> {
  if (!isFirestoreBackendRequested()) return;
  const db = getFirebaseAdminFirestore();

  // Persist operational collections as individual documents for safe scaling
  // and keep compact metadata/pricing/logs in platform_state_v2.
  const batchWrites: Array<() => Promise<unknown>> = [];

  batchWrites.push(() =>
    db
      .collection(SYSTEM_COLLECTION)
      .doc(STATE_DOC_ID)
      .set(
        {
          version: state.version,
          leads: state.leads,
          conversations: state.conversations,
          inboxThreads: state.inboxThreads,
          securityLogs: state.securityLogs.slice(0, 200),
          errorEvents: state.errorEvents.slice(0, 200),
          ...(state.platformPricing ? { platformPricing: state.platformPricing } : {}),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
  );

  for (const [id, record] of Object.entries(state.widgets)) {
    const safeId = sanitizeDocId(id);
    batchWrites.push(() => db.collection('estsetup_widgets').doc(safeId).set(record, { merge: true }));
  }

  for (const [slug, record] of Object.entries(state.sites)) {
    const safeId = sanitizeDocId(slug);
    batchWrites.push(() => db.collection('estsetup_sites').doc(safeId).set(record, { merge: true }));
  }

  for (const booking of state.consultations) {
    const safeId = sanitizeDocId(booking.id);
    batchWrites.push(() => db.collection('estsetup_consultations').doc(safeId).set(booking, { merge: true }));
  }

  for (const sc of state.supportCases) {
    const safeId = sanitizeDocId(sc.id);
    batchWrites.push(() => db.collection('estsetup_support_cases').doc(safeId).set(sc, { merge: true }));
  }

  for (const [orgId, snap] of Object.entries(state.tenantHealthSnapshots)) {
    const safeId = sanitizeDocId(orgId);
    batchWrites.push(() => db.collection('estsetup_health_snapshots').doc(safeId).set(snap, { merge: true }));
  }

  for (const audit of state.adminAuditLogs.slice(0, 50)) {
    const safeId = sanitizeDocId(audit.id);
    batchWrites.push(() => db.collection('estsetup_admin_audit').doc(safeId).set(audit, { merge: true }));
  }

  // Execute in small parallel chunks to avoid exhausting connection pools
  const CHUNK_SIZE = 20;
  for (let i = 0; i < batchWrites.length; i += CHUNK_SIZE) {
    const chunk = batchWrites.slice(i, i + CHUNK_SIZE);
    await Promise.all(chunk.map((fn) => fn()));
  }
}

export function getLastFirestoreInitError(): string | null {
  return firestoreInitError;
}
