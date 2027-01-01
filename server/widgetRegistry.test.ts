import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPublicWidgetLocalReply,
  checkIdempotency,
  getWidgetSnapshot,
  isDomainAllowed,
  normalizeDomain,
  registerWidgetSnapshot,
  saveIdempotency,
} from './widgetRegistry.ts';

test('normalizeDomain strips protocols, paths, and ports', () => {
  assert.equal(normalizeDomain('https://MercerHomes.com:8443/listings'), 'mercerhomes.com');
  assert.equal(normalizeDomain('http://www.example.org/foo'), 'www.example.org');
  assert.equal(normalizeDomain('example.com'), 'example.com');
  assert.equal(normalizeDomain('   '), '');
});

test('isDomainAllowed validates exact, www, wildcard, and localhost origins', () => {
  const allowed = ['mercerhomes.com', '*.partner-site.io'];
  assert.equal(isDomainAllowed(allowed, 'https://mercerhomes.com'), true);
  assert.equal(isDomainAllowed(allowed, 'https://www.mercerhomes.com'), true);
  assert.equal(isDomainAllowed(allowed, 'https://app.partner-site.io'), true);
  assert.equal(isDomainAllowed(allowed, 'http://localhost:3000'), true);
  assert.equal(isDomainAllowed(allowed, 'https://preview.run.app'), true);
  assert.equal(isDomainAllowed(allowed, 'https://evil-domain.com'), false);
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

test('registerWidgetSnapshot enforces owner binding and strips Sold listings', () => {
  const demo = getWidgetSnapshot('est_mercer_demo01');
  assert.ok(demo);

  const ownedId = `test_widget_${Date.now()}`;
  const first = registerWidgetSnapshot(
    {
      ...demo,
      widgetId: ownedId,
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

  const saved = getWidgetSnapshot(ownedId);
  assert.ok(saved);
  assert.equal(
    saved.publicListings.some((p) => p.status === 'Sold'),
    false
  );

  // Another user or anonymous request cannot overwrite owner-a's widget
  const hijackAnon = registerWidgetSnapshot({ ...demo, widgetId: ownedId }, null);
  assert.equal(hijackAnon.ok, false);

  const hijackOther = registerWidgetSnapshot({ ...demo, widgetId: ownedId }, 'owner-b');
  assert.equal(hijackOther.ok, false);

  const ownerUpdate = registerWidgetSnapshot({ ...demo, widgetId: ownedId }, 'owner-a');
  assert.equal(ownerUpdate.ok, true);
});

test('checkIdempotency deduplicates repeated keys', () => {
  const key = `idem_${Date.now()}`;
  assert.equal(checkIdempotency(key).duplicate, false);
  saveIdempotency(key, { ok: true, id: 'tx-1' });
  const hit = checkIdempotency(key);
  assert.equal(hit.duplicate, true);
  assert.deepEqual(hit.cached, { ok: true, id: 'tx-1' });
});
