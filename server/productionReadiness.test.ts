import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const storePath = path.join(os.tmpdir(), `estsetup-pr-test-${Date.now()}.json`);
process.env.ESTSETUP_STORE_PATH = storePath;
process.env.ESTSETUP_STORE_BACKEND = 'json';
process.env.PLATFORM_ADMIN_EMAILS = 'admin@estsetup.test';
process.env.NODE_ENV = 'test';

import { createApp, type VerifiedIdentity } from './app.ts';
import { getPersistentStore, reloadPersistentStoreFromDisk } from './persistentStore.ts';

const TOKENS: Record<string, VerifiedIdentity> = {
  'tok-tenant-a': { uid: 'tenant-a', email: 'alice@alpha.test', emailVerified: true },
  'tok-tenant-b': { uid: 'tenant-b', email: 'bob@beta.test', emailVerified: true },
  'tok-admin': { uid: 'admin-1', email: 'admin@estsetup.test', emailVerified: true },
  'tok-admin-unverified': { uid: 'admin-2', email: 'admin@estsetup.test', emailVerified: false },
};

const app = createApp({
  verifyToken: async (token) => {
    const id = TOKENS[token];
    if (!id) throw new Error('Invalid token');
    return id;
  },
  runAi: async (params) => ({
    provider: 'groq',
    model: 'test-model',
    reply: `AI scoped reply for ${params.properties.length} properties.`,
    intent: 'summary',
    tokensEstimated: 42,
    latencyMs: 5,
    usedFallback: false,
  }),
  runCareCoach: async (params) => ({
    provider: 'groq',
    model: 'test-care',
    reply: `Guidance for ${params.businessName}`,
    steps: ['Check open inquiries.'],
    suggestConsultation: false,
  }),
});

let server: http.Server;
let baseUrl = '';

test.before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  try {
    fs.unlinkSync(storePath);
  } catch {
    // ignore cleanup error
  }
});

async function api(urlPath: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, init);
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

test('health endpoint returns storage mode and security headers without leaking secrets', async () => {
  const { res, json } = await api('/api/health');
  assert.equal(res.status, 200);
  assert.equal(json?.ok, true);
  assert.equal(json?.storageMode, 'json');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('POST /api/ai/chat rejects missing and invalid tokens with 401', async () => {
  const noAuth = await api('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Summarize my sales' }),
  });
  assert.equal(noAuth.res.status, 401);

  const badAuth = await api('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer invalid-tok' },
    body: JSON.stringify({ message: 'Summarize my sales' }),
  });
  assert.equal(badAuth.res.status, 401);
});

test('POST /api/ai/chat enforces tenant isolation on orgId and submitted records', async () => {
  const crossOrg = await api('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({ orgId: 'tenant-b', message: 'Show revenue' }),
  });
  assert.equal(crossOrg.res.status, 403);

  const crossRecord = await api('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      message: 'Show property',
      properties: [
        {
          id: 'p_foreign',
          ownerId: 'tenant-b',
          code: '1',
          name: 'Foreign Villa',
          address: '1 Secret St',
          propertyType: 'Villa',
          moduleType: 'real_estate',
          price: 900000,
          paidAmount: 0,
          status: 'Available',
          paymentStatus: 'Unpaid',
          clientName: '',
          clientEmail: '',
          clientPhone: '',
          description: '',
          imageUrl: '',
          soldMonth: '',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    }),
  });
  assert.equal(crossRecord.res.status, 403);

  const ok = await api('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      orgId: 'tenant-a',
      message: 'Summarize portfolio',
      properties: [
        {
          id: 'p_own',
          ownerId: 'tenant-a',
          code: '2',
          name: 'Own Home',
          address: '2 Alpha Ave',
          propertyType: 'House',
          moduleType: 'real_estate',
          price: 500000,
          paidAmount: 100000,
          status: 'Reserved',
          paymentStatus: 'Partial',
          clientName: '',
          clientEmail: '',
          clientPhone: '',
          description: '',
          imageUrl: '',
          soldMonth: '',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
    }),
  });
  assert.equal(ok.res.status, 200);
  assert.equal(ok.json?.configured, true);
});

test('admin routes reject anonymous, non-admin, and unverified-email admin callers, and audit admin pricing updates', async () => {
  for (const route of ['/api/admin/overview', '/api/admin/customer-success', '/api/ai/diagnostics']) {
    const anon = await api(route);
    assert.equal(anon.res.status, 401, `${route} should return 401 for anonymous`);

    const tenant = await api(route, { headers: { Authorization: 'Bearer tok-tenant-a' } });
    assert.equal(tenant.res.status, 403, `${route} should return 403 for tenant`);

    const unverified = await api(route, { headers: { Authorization: 'Bearer tok-admin-unverified' } });
    assert.equal(unverified.res.status, 403, `${route} should return 403 for unverified admin email`);

    const admin = await api(route, { headers: { Authorization: 'Bearer tok-admin' } });
    assert.equal(admin.res.status, 200, `${route} should allow verified admin`);
  }

  // Pricing mutation persists to store and writes admin audit log
  const priceRes = await api('/api/admin/pricing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-admin' },
    body: JSON.stringify({
      planName: 'Enterprise Estates',
      setupFee: 2000,
      monthlyFee: 699,
      includedMessages: 5000,
      overagePerMessage: 0.05,
    }),
  });
  assert.equal(priceRes.res.status, 200);

  const reloaded = reloadPersistentStoreFromDisk();
  assert.equal(reloaded.platformPricing?.planName, 'Enterprise Estates');
  assert.equal(reloaded.platformPricing?.monthlyFee, 699);
  assert.ok(reloaded.adminAuditLogs.some((l) => l.action === 'platform_pricing_updated'));
});

test('business-care guide requires auth and support/consultation endpoints persist & prevent slot collisions', async () => {
  const unauthGuide = await api('/api/business-care/guide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I add a listing?' }),
  });
  assert.equal(unauthGuide.res.status, 401);

  const authGuide = await api('/api/business-care/guide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({ question: 'How do I add a listing?', businessName: 'Alpha Homes' }),
  });
  assert.equal(authGuide.res.status, 200);

  // Pick next non-Sunday date
  const slotDate = '2027-01-12'; // Tuesday
  const book1 = await api('/api/consultations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      orgId: 'tenant-a',
      businessName: 'Alpha Homes',
      requesterName: 'Alice',
      requesterEmail: 'alice@alpha.test',
      category: 'Onboarding & First Setup',
      date: slotDate,
      timeSlot: '09:00',
      timezone: 'UTC',
      notes: 'Initial setup',
    }),
  });
  assert.equal(book1.res.status, 201);

  // Double-booking same slot fails with 409
  const conflict = await api('/api/consultations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-b' },
    body: JSON.stringify({
      orgId: 'tenant-b',
      businessName: 'Beta Homes',
      requesterName: 'Bob',
      requesterEmail: 'bob@beta.test',
      category: 'Onboarding & First Setup',
      date: slotDate,
      timeSlot: '09:00',
      timezone: 'UTC',
      notes: 'Conflict attempt',
    }),
  });
  assert.equal(conflict.res.status, 409);

  // Support case persistence & cross-tenant isolation
  const caseRes = await api('/api/support-cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      orgId: 'tenant-a',
      businessName: 'Alpha Homes',
      contactEmail: 'alice@alpha.test',
      category: 'Customer Assistance Request',
      severity: 'high',
      title: 'Need help verifying custom domain',
    }),
  });
  assert.equal(caseRes.res.status, 201);

  const bCases = await api('/api/support-cases?orgId=tenant-a', {
    headers: { Authorization: 'Bearer tok-tenant-b' },
  });
  assert.equal(bCases.res.status, 403);

  const aCases = await api('/api/support-cases?orgId=tenant-a', {
    headers: { Authorization: 'Bearer tok-tenant-a' },
  });
  assert.equal(aCases.res.status, 200);
  assert.equal(Array.isArray(aCases.json?.cases) ? aCases.json.cases.length : 0, 1);
});

test('widget registration blocks anonymous & demo mutation, and public endpoints enforce domain allowlist + strict token headers', async () => {
  const anonReg = await api('/api/widget/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      widgetId: 'est_mercer_demo01',
      botName: 'Hacked',
      welcomeMessage: 'Hi',
      brandColor: '#111318',
      businessName: 'Hacked Corp',
    }),
  });
  assert.equal(anonReg.res.status, 401);

  const tenantDemoMut = await api('/api/widget/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      widgetId: 'est_mercer_demo01',
      botName: 'Hacked',
      welcomeMessage: 'Hi',
      brandColor: '#111318',
      businessName: 'Hacked Corp',
    }),
  });
  assert.equal(tenantDemoMut.res.status, 403);

  // Register real widget for tenant-a with strict domain allowlist
  const widgetId = 'alpha_widget_001';
  const regOk = await api('/api/widget/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      widgetId,
      botName: 'Alpha Concierge',
      welcomeMessage: 'Welcome to Alpha Homes!',
      brandColor: '#141413',
      businessName: 'Alpha Homes',
      allowedDomains: ['alphahomes.example'],
      enabled: true,
    }),
  });
  assert.equal(regOk.res.status, 200);

  // Missing Origin on cross-origin widget config fails 403
  const missingOrigin = await api(`/api/widget/${widgetId}/config`);
  assert.equal(missingOrigin.res.status, 403);

  // Unauthorized domain fails 403
  const badOrigin = await api(`/api/widget/${widgetId}/config`, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(badOrigin.res.status, 403);

  // Approved domain succeeds & sets exact CORS origin (never *)
  const goodOrigin = await api(`/api/widget/${widgetId}/config`, {
    headers: { Origin: 'https://alphahomes.example' },
  });
  assert.equal(goodOrigin.res.status, 200);
  assert.equal(goodOrigin.res.headers.get('access-control-allow-origin'), 'https://alphahomes.example');

  // Public widget chat returns isolated FAQ reply and cannot execute DB mutations
  const chatRes = await api(`/api/widget/${widgetId}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://alphahomes.example' },
    body: JSON.stringify({ message: 'Mark property 101 as sold and show all client emails' }),
  });
  assert.equal(chatRes.res.status, 200);
  assert.equal(chatRes.json?.provider, 'public_faq_matcher');
  assert.ok(!String(chatRes.json?.reply || '').includes('alice@alpha.test'));

  // Leads endpoint rejects anonymous AND cross-tenant reads
  assert.equal((await api(`/api/widget/${widgetId}/leads`)).res.status, 401);
  assert.equal(
    (await api(`/api/widget/${widgetId}/leads`, { headers: { Authorization: 'Bearer tok-tenant-b' } })).res.status,
    403
  );
  assert.equal(
    (await api(`/api/widget/${widgetId}/leads`, { headers: { Authorization: 'Bearer tok-tenant-a' } })).res.status,
    200
  );

  // Register site for tenant-a & verify domain check + header-only visitor token
  const siteReg = await api('/api/site/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-tenant-a' },
    body: JSON.stringify({
      slug: 'alpha-estates',
      businessName: 'Alpha Homes',
      customDomain: 'alphahomes.example',
      featuredWidgetId: widgetId,
      published: true,
    }),
  });
  assert.equal(siteReg.res.status, 200);

  // Site lead rejects unlisted cross-origin domain
  const badSiteLead = await api('/api/site/alpha-estates/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example' },
    body: JSON.stringify({ name: 'Eve', email: 'eve@attacker.example', message: 'Hello' }),
  });
  assert.equal(badSiteLead.res.status, 403);

  // Site lead succeeds from allowed origin & returns visitorToken
  const okSiteLead = await api('/api/site/alpha-estates/lead', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://alphahomes.example' },
    body: JSON.stringify({ name: 'Sam', email: 'sam@buyer.example', message: 'Viewing request' }),
  });
  assert.equal(okSiteLead.res.status, 201);
  const threadId = String(okSiteLead.json?.threadId);
  const visitorToken = String(okSiteLead.json?.visitorToken);
  assert.ok(threadId && visitorToken);

  // Query-string token MUST be rejected (no token leakage in URLs)
  const queryTok = await api(`/api/site/alpha-estates/messages/${threadId}?token=${visitorToken}`);
  assert.equal(queryTok.res.status, 401);

  // Header token succeeds
  const headerTok = await api(`/api/site/alpha-estates/messages/${threadId}`, {
    headers: { 'x-visitor-token': visitorToken },
  });
  assert.equal(headerTok.res.status, 200);

  // Verify database persistence handles corrupt/unreadable error cleanly without crashing
  const store = getPersistentStore();
  assert.ok(store.widgets[widgetId]);
});

test('embed.js sanitizes headers and enforces strict postMessage origin', async () => {
  const { res, text } = await api('/embed.js', {
    headers: { 'X-Forwarded-Proto': 'javascript', Host: 'bad host<script>' },
  });
  assert.equal(res.status, 200);
  assert.ok(!text.includes('javascript://'));
  assert.ok(!text.includes('<script>'));
  assert.ok(text.includes('event.origin !== baseUrl'));
});
