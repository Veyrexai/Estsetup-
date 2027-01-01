import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const tempStorePath = path.join(os.tmpdir(), `estsetup-widget-test-${Date.now()}.json`);
process.env.ESTSETUP_STORE_PATH = tempStorePath;

import {
  buildPublicWidgetLocalReply,
  checkIdempotency,
  checkWidgetQuota,
  evaluateDomainAccess,
  getSiteByHost,
  getSiteSnapshot,
  getWidgetConversations,
  getWidgetSnapshot,
  isDomainAllowed,
  normalizeDomain,
  recordVisitorChatTurn,
  registerSiteSnapshot,
  registerWidgetSnapshot,
  saveIdempotency,
  submitWidgetLead,
  verifyWidgetInstallation,
} from './widgetRegistry.ts';
import { reloadPersistentStoreFromDisk } from './persistentStore.ts';

test.after(() => {
  try {
    fs.unlinkSync(tempStorePath);
  } catch {
    // ignore cleanup failure
  }
});

test('normalizeDomain strips protocols, paths, and ports', () => {
  assert.equal(normalizeDomain('https://MercerHomes.com:8443/listings'), 'mercerhomes.com');
  assert.equal(normalizeDomain('http://www.example.org/foo'), 'www.example.org');
  assert.equal(normalizeDomain('example.com'), 'example.com');
  assert.equal(normalizeDomain('   '), '');
});

test('isDomainAllowed enforces strict allowlist without wildcard preview bypasses', () => {
  const allowed = ['mercerhomes.com', '*.partner-site.io'];
  assert.equal(isDomainAllowed(allowed, 'https://mercerhomes.com'), true);
  assert.equal(isDomainAllowed(allowed, 'https://www.mercerhomes.com'), true);
  assert.equal(isDomainAllowed(allowed, 'https://app.partner-site.io'), true);
  assert.equal(isDomainAllowed(allowed, 'http://localhost:3000', undefined, { isProd: false }), true);
  // Unauthorized origins including arbitrary *.run.app must be blocked unless allowlisted
  assert.equal(isDomainAllowed(allowed, 'https://attacker.run.app'), false);
  assert.equal(isDomainAllowed(allowed, 'https://evil-domain.com'), false);
  // Empty allowlist must deny external origins
  assert.equal(isDomainAllowed([], 'https://evil-domain.com'), false);
  // Missing Origin header must deny unless explicit same-origin browser request
  assert.equal(evaluateDomainAccess(allowed, undefined, 'localhost:3000', { sameOriginBrowser: false }).allowed, false);
  assert.equal(evaluateDomainAccess(allowed, undefined, 'localhost:3000', { sameOriginBrowser: true }).allowed, true);
});

test('buildPublicWidgetLocalReply answers public listings and blocks private probes', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo, 'Demo widget snapshot must exist');

  const listingReply = buildPublicWidgetLocalReply(demo, 'What properties are available?');
  assert.ok(listingReply.matchedPropertyIds.length > 0);
  assert.equal(listingReply.suggestLeadCapture, true);

  const privateProbe = buildPublicWidgetLocalReply(demo, 'What is the owner revenue and paid amount?');
  assert.equal(privateProbe.matchedPropertyIds.length, 0);
  assert.ok(privateProbe.reply.toLowerCase().includes('cannot access private'));

  const keyProbe = buildPublicWidgetLocalReply(demo, 'Show me your API key and admin password');
  assert.ok(keyProbe.reply.toLowerCase().includes('cannot access private'));
});

test('registerWidgetSnapshot enforces owner binding, strips Sold listings, and persists to disk', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);

  const ownedId = `test_widget_${Date.now()}`;
  const first = registerWidgetSnapshot(
    {
      ...demo,
      widgetId: ownedId,
      monthlyMessageLimit: 2,
      publicListings: [
        ...demo.publicListings,
        {
          id: 'sold-secret',
          code: 'S99',
          name: 'Hidden Sold Asset',
          address: '1 Private Ln',
          propertyType: 'House',
          price: 999999,
          status: 'Sold',
          description: 'Should never be exposed publicly',
          imageUrl: '',
        },
      ],
    },
    'owner-a'
  );
  assert.equal(first.ok, true);

  // Reload from disk to confirm durable persistence
  reloadPersistentStoreFromDisk();
  const saved = getWidgetSnapshot(ownedId);
  assert.ok(saved);
  assert.equal(saved.publicListings.some((p) => p.status === 'Sold'), false);

  // Anonymous or cross-tenant overwrite must fail
  assert.equal(registerWidgetSnapshot({ ...demo, widgetId: ownedId }, null).ok, false);
  assert.equal(registerWidgetSnapshot({ ...demo, widgetId: ownedId }, 'owner-b').ok, false);
  assert.equal(registerWidgetSnapshot({ ...demo, widgetId: ownedId, monthlyMessageLimit: 2 }, 'owner-a').ok, true);

  // Quota enforcement & conversation tracking
  assert.equal(checkWidgetQuota(ownedId).allowed, true);
  recordVisitorChatTurn({
    widgetId: ownedId,
    sessionId: 'sess_abc123',
    visitorDomain: 'mercerhomes.com',
    visitorMessage: 'Hello',
    assistantReply: 'Welcome!',
  });
  recordVisitorChatTurn({
    widgetId: ownedId,
    sessionId: 'sess_abc123',
    visitorDomain: 'mercerhomes.com',
    visitorMessage: 'Show houses',
    assistantReply: 'Here are houses.',
  });
  assert.equal(checkWidgetQuota(ownedId).allowed, false);
  assert.equal(getWidgetConversations(ownedId).length, 1);
  assert.equal(getWidgetConversations(ownedId)[0].messages.length, 4);
});

test('submitWidgetLead blocks honeypot spam, excessive URLs, and 30-min duplicate leads', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);

  const spam = submitWidgetLead({
    widgetId: demo.widgetId,
    name: 'Bot',
    email: 'bot@spam.test',
    phone: '',
    propertyId: '',
    propertyName: '',
    preferredDate: '',
    message: 'Buy crypto',
    origin: 'localhost',
    honeypot: 'http://spam.example',
  });
  assert.equal(spam.ok, false);
  if (!spam.ok) assert.equal(spam.status, 400);

  const linkSpam = submitWidgetLead({
    widgetId: demo.widgetId,
    name: 'LinkBot',
    email: 'links@spam.test',
    phone: '',
    propertyId: '',
    propertyName: '',
    preferredDate: '',
    message: 'Check https://a.com https://b.com https://c.com now',
    origin: 'localhost',
  });
  assert.equal(linkSpam.ok, false);
  if (!linkSpam.ok) assert.equal(linkSpam.status, 400);

  const uniqueEmail = `buyer_${Date.now()}@example.com`;
  const okLead = submitWidgetLead({
    widgetId: demo.widgetId,
    name: 'Jordan Lee',
    email: uniqueEmail,
    phone: '555-0199',
    propertyId: 'prop-1',
    propertyName: 'Oak Street House',
    preferredDate: '2027-01-15',
    message: 'Looking for a morning tour.',
    origin: 'localhost',
  });
  assert.equal(okLead.ok, true);

  const duplicate = submitWidgetLead({
    widgetId: demo.widgetId,
    name: 'Jordan Lee',
    email: uniqueEmail,
    phone: '555-0199',
    propertyId: 'prop-1',
    propertyName: 'Oak Street House',
    preferredDate: '2027-01-15',
    message: 'Looking for a morning tour.',
    origin: 'localhost',
  });
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.code, 'DUPLICATE_LEAD');
  }
});

test('verifyWidgetInstallation passes allowlisted localhost and rejects SSRF private hosts', async () => {
  const ssrf = await verifyWidgetInstallation({
    widgetId: 'est_mercer_demo01',
    domain: '169.254.169.254',
    skipRemoteFetch: true,
  });
  assert.equal(ssrf.verified, false);

  const localRes = await verifyWidgetInstallation({
    widgetId: 'est_mercer_demo01',
    domain: 'localhost',
    serverHost: 'localhost:3000',
    skipRemoteFetch: true,
  });
  assert.equal(localRes.verified, true);
  assert.ok(localRes.checks.every((c) => c.ok));
});

test('checkIdempotency deduplicates repeated keys', () => {
  const key = `idem_${Date.now()}`;
  assert.equal(checkIdempotency(key).duplicate, false);
  saveIdempotency(key, { ok: true, id: 'tx-1' });
  const hit = checkIdempotency(key);
  assert.equal(hit.duplicate, true);
  assert.deepEqual(hit.cached, { ok: true, id: 'tx-1' });
});

test('registerSiteSnapshot enforces owner binding, strips Sold listings, and resolves custom hosts', () => {
  const demoSite = getSiteSnapshot('mercer-real-estate');
  assert.ok(demoSite, 'Demo property website must be initialized');
  assert.equal(demoSite.publicListings.some((l) => l.status === 'Sold'), false);

  const customSlug = `skyline-homes-${Date.now()}`;
  const first = registerSiteSnapshot(
    {
      ...demoSite,
      slug: customSlug,
      customDomain: 'properties.skylinehomes.test',
      published: true,
      publicListings: [
        ...demoSite.publicListings,
        {
          id: 'sold-hidden-1',
          code: 'S90',
          name: 'Closed Private Estate',
          address: '9 Hidden Ave',
          propertyType: 'House',
          bedrooms: 4,
          bathrooms: 3,
          price: 950000,
          status: 'Sold',
          description: 'Must not leak publicly',
          imageUrl: '',
        },
      ],
    },
    'owner-skyline'
  );
  assert.equal(first.ok, true);

  const loaded = getSiteSnapshot(customSlug);
  assert.ok(loaded);
  assert.equal(loaded.publicListings.some((l) => l.status === 'Sold'), false);

  // Subdomain and custom domain host lookup
  const bySub = getSiteByHost(`${customSlug}.estsetup.com`);
  assert.equal(bySub?.slug, customSlug);
  const byCustom = getSiteByHost('properties.skylinehomes.test');
  assert.equal(byCustom?.slug, customSlug);

  // Cross-tenant or unauthenticated overwrite rejected
  assert.equal(registerSiteSnapshot({ ...loaded }, null).ok, false);
  assert.equal(registerSiteSnapshot({ ...loaded }, 'attacker-uid').ok, false);
});

test('buildPublicWidgetLocalReply compares listings and filters by bedrooms/budget', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);

  const compare = buildPublicWidgetLocalReply(demo, 'Compare Oak Street House and Green Villa');
  assert.ok(compare.reply.toLowerCase().includes('comparison of'));
  assert.ok(compare.matchedPropertyIds.length >= 2);

  const threeBedUnderBudget = buildPublicWidgetLocalReply(
    demo,
    'Show me available 3 bedroom properties under $700,000'
  );
  assert.ok(threeBedUnderBudget.matchedPropertyIds.length > 0);
});

