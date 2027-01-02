import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  isFirestoreBackendRequested,
  saveStoreToFirestore,
} from './firestoreBackend.ts';
import type { PersistentStoreState } from './persistentStore.ts';

dotenv.config();

/**
 * Safe, non-destructive migration helper: copies local JSON store records into Firestore.
 * NEVER modifies or deletes the source JSON file.
 *
 * Usage:
 *   npx tsx server/migrateStoreToFirestore.ts            (dry run preview)
 *   npx tsx server/migrateStoreToFirestore.ts --apply    (writes to Firestore with merge:true)
 */
async function main() {
  const apply = process.argv.includes('--apply');
  const sourcePath = process.env.ESTSETUP_STORE_PATH
    ? path.resolve(process.env.ESTSETUP_STORE_PATH)
    : path.resolve(process.cwd(), '.data', 'estsetup-store.json');

  if (!fs.existsSync(sourcePath)) {
    console.log(`[migrate] Source JSON store not found at ${sourcePath}. Nothing to migrate.`);
    return;
  }

  const raw = fs.readFileSync(sourcePath, 'utf8');
  const parsed = JSON.parse(raw) as Partial<PersistentStoreState>;
  const state: PersistentStoreState = {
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

  console.log('[migrate] Source store summary (read-only):', {
    sourcePath,
    widgets: Object.keys(state.widgets).length,
    sites: Object.keys(state.sites).length,
    leadGroups: Object.keys(state.leads).length,
    conversationGroups: Object.keys(state.conversations).length,
    inboxThreadGroups: Object.keys(state.inboxThreads).length,
    consultations: state.consultations.length,
    supportCases: state.supportCases.length,
    errorEvents: state.errorEvents.length,
    tenantHealthSnapshots: Object.keys(state.tenantHealthSnapshots).length,
    adminAuditLogs: state.adminAuditLogs.length,
    hasPlatformPricing: Boolean(state.platformPricing),
  });

  if (!apply) {
    console.log('[migrate] Dry run complete. Re-run with --apply once Firestore Admin credentials are configured.');
    return;
  }

  if (!isFirestoreBackendRequested()) {
    throw new Error(
      'Firestore backend is not configured. Set ESTSETUP_STORE_BACKEND=firestore and FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS before running with --apply.'
    );
  }

  await saveStoreToFirestore(state);
  console.log('[migrate] Migration to Firestore completed safely with merge semantics. Source JSON file was preserved untouched.');
}

main().catch((err) => {
  console.error('[migrate] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
