import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const secStorePath = path.join(os.tmpdir(), `estsetup-sec-test-${Date.now()}.json`);
process.env.ESTSETUP_STORE_PATH = secStorePath;

import {
  DEMO_WIDGET_IDS,
  deleteWidgetRecord,
  getWidgetSnapshot,
  isSafePublicVerificationHost,
  registerWidgetSnapshot,
  toSanitizedPublicConfig,
} from './widgetRegistry.ts';

test.after(() => {
  try {
    fs.unlinkSync(secStorePath);
  } catch {
    // ignore cleanup error
  }
});

test('toSanitizedPublicConfig strips allowedDomains from public config payloads', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);
  const pub = toSanitizedPublicConfig(demo) as Record<string, unknown>;
  assert.equal('allowedDomains' in pub, false);
  assert.equal(pub.widgetId, 'est_mercer_demo01');
});

test('authenticated users cannot overwrite reserved demo widgets or delete another tenant bot', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);
  assert.equal(DEMO_WIDGET_IDS.has('est_mercer_demo01'), true);

  const hijackDemo = registerWidgetSnapshot({ ...demo, widgetId: 'est_mercer_demo01' }, 'attacker-uid');
  assert.equal(hijackDemo.ok, false);

  const botId = `tenant_bot_${Date.now()}`;
  const created = registerWidgetSnapshot({ ...demo, widgetId: botId }, 'tenant-alpha');
  assert.equal(created.ok, true);

  const crossDelete = deleteWidgetRecord(botId, 'tenant-beta');
  assert.equal(crossDelete.ok, false);
  assert.ok(getWidgetSnapshot(botId));

  const ownerDelete = deleteWidgetRecord(botId, 'tenant-alpha');
  assert.equal(ownerDelete.ok, true);
  assert.equal(getWidgetSnapshot(botId), null);
});

test('isSafePublicVerificationHost blocks cloud metadata and private IP ranges', () => {
  assert.equal(isSafePublicVerificationHost('169.254.169.254').safe, false);
  assert.equal(isSafePublicVerificationHost('10.0.0.5').safe, false);
  assert.equal(isSafePublicVerificationHost('192.168.1.1').safe, false);
  assert.equal(isSafePublicVerificationHost('172.16.0.10').safe, false);
  assert.equal(isSafePublicVerificationHost('metadata.google.internal').safe, false);
  assert.equal(isSafePublicVerificationHost('mercerhomes.com').safe, true);
  assert.equal(isSafePublicVerificationHost('localhost').safe, true);
});

import { isSafeHttpUrl, syncTenantHealthSnapshot, listSupportCasesForOrg } from './businessCareStore.ts';

test('isSafeHttpUrl rejects javascript and data protocols for video meeting links', () => {
  assert.equal(isSafeHttpUrl('https://meet.estsetup.com/room-101'), true);
  assert.equal(isSafeHttpUrl('http://localhost:3000/room'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
});

test('syncTenantHealthSnapshot respects allowSupportDiagnostics opt-out and prevents cross-tenant case creation', () => {
  const res = syncTenantHealthSnapshot({
    orgId: 'org-private-no-diag',
    businessName: 'Private Estates',
    ownerName: 'Priya',
    contactEmail: 'priya@private.example',
    overallStatus: 'Critical',
    onboardingCompletionPercent: 40,
    openIssuesCount: 2,
    criticalCount: 1,
    highCount: 1,
    unfollowedLeadsCount: 4,
    errorCount7d: 0,
    allowSupportDiagnostics: false,
    monitoringDisclosedAt: new Date().toISOString(),
    topSignals: [],
    lastSyncedAt: new Date().toISOString(),
  });
  assert.equal(res.autoFlaggedCases.length, 0);
  assert.equal(listSupportCasesForOrg('org-private-no-diag').length, 0);
});

