import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Isolate persistent store in a temp file before importing modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'estsetup-inbox-test-'));
const tmpStorePath = path.join(tmpDir, 'store.json');
process.env.ESTSETUP_STORE_PATH = tmpStorePath;
delete process.env.SMTP_HOST;
delete process.env.SMTP_FROM;
delete process.env.RESEND_API_KEY;
delete process.env.WHATSAPP_ACCESS_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;

const {
  appendOwnerReply,
  appendVisitorReply,
  createOrAppendInquiryThread,
  getChannelAvailability,
  getInboxThreadForOrg,
  getVisitorThreadByToken,
  listInboxThreadsForOrg,
  updateInboxThreadMeta,
} = await import('./inboxStore.ts');

const { getSiteRecord, registerSiteSnapshot } = await import('./widgetRegistry.ts');

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('channel availability honestly flags unconfigured email and whatsapp', () => {
  const availability = getChannelAvailability();
  assert.equal(availability.website.configured, true);
  assert.equal(availability.email.configured, false);
  assert.equal(availability.whatsapp.configured, false);
});

test('two-way inquiry lifecycle, note stripping, timing-safe token check, and tenant isolation', () => {
  const created = createOrAppendInquiryThread({
    orgId: 'org-alpha',
    siteSlug: 'alpha-realty',
    widgetId: 'w_alpha_01',
    customerName: 'Maya Lin',
    customerEmail: 'maya@example.com',
    customerPhone: '+1-415-555-0199',
    propertyId: 'prop-1',
    propertyName: 'Cedar Ridge Villa',
    preferredDate: '2027-02-15',
    inquirySource: 'Property Website',
    message: 'Is Cedar Ridge Villa open for a Sunday tour?',
  });

  assert.ok(created.thread.id.startsWith('inb_'));
  assert.ok(created.visitorToken.length >= 24);
  assert.equal(created.thread.leadStatus, 'NEW');
  assert.equal(created.thread.unreadCount, 1);

  // Add private internal note
  const noted = updateInboxThreadMeta({
    orgId: 'org-alpha',
    threadId: created.thread.id,
    assignedTo: 'Jordan Advisor',
    followUpAt: '2027-02-10',
    newInternalNote: { authorName: 'Owner', body: 'PRIVATE: pre-qualified cash buyer' },
  });
  assert.equal(noted.ok, true);
  if (noted.ok) {
    assert.equal(noted.thread.internalNotes.length, 1);
    assert.equal(noted.thread.assignedTo, 'Jordan Advisor');
  }

  // Tenant isolation: org-beta cannot read or reply to org-alpha thread
  assert.equal(getInboxThreadForOrg('org-beta', created.thread.id), null);
  assert.equal(listInboxThreadsForOrg('org-beta').length, 0);
  const crossReply = appendOwnerReply({
    orgId: 'org-beta',
    threadId: created.thread.id,
    body: 'Unauthorized attempt',
    channel: 'website',
    senderName: 'Attacker',
  });
  assert.equal(crossReply.ok, false);
  if (!crossReply.ok) assert.equal(crossReply.status, 404);

  // Unconfigured email & whatsapp must return 503 CHANNEL_NOT_CONFIGURED
  const emailAttempt = appendOwnerReply({
    orgId: 'org-alpha',
    threadId: created.thread.id,
    body: 'Trying email',
    channel: 'email',
    senderName: 'Jordan Advisor',
  });
  assert.equal(emailAttempt.ok, false);
  if (!emailAttempt.ok) {
    assert.equal(emailAttempt.status, 503);
    assert.equal(emailAttempt.code, 'CHANNEL_NOT_CONFIGURED');
  }

  const waAttempt = appendOwnerReply({
    orgId: 'org-alpha',
    threadId: created.thread.id,
    body: 'Trying WhatsApp',
    channel: 'whatsapp',
    senderName: 'Jordan Advisor',
  });
  assert.equal(waAttempt.ok, false);
  if (!waAttempt.ok) {
    assert.equal(waAttempt.status, 503);
    assert.equal(waAttempt.code, 'CHANNEL_NOT_CONFIGURED');
  }

  // Website Messaging owner reply succeeds, resets unread, moves NEW -> CONTACTED
  const ownerReply = appendOwnerReply({
    orgId: 'org-alpha',
    threadId: created.thread.id,
    body: 'Yes, Sunday at 2 PM works for Cedar Ridge Villa!',
    channel: 'website',
    senderName: 'Jordan Advisor',
    aiAssisted: true,
    approvedByOwner: true,
  });
  assert.equal(ownerReply.ok, true);
  if (ownerReply.ok) {
    assert.equal(ownerReply.thread.status, 'replied');
    assert.equal(ownerReply.thread.leadStatus, 'CONTACTED');
    assert.equal(ownerReply.thread.unreadCount, 0);
  }

  // Visitor token checks: invalid/empty/wrong slug rejected
  assert.equal(getVisitorThreadByToken('alpha-realty', created.thread.id, ''), null);
  assert.equal(getVisitorThreadByToken('alpha-realty', created.thread.id, 'wrong_token_123456'), null);
  assert.equal(getVisitorThreadByToken('other-site', created.thread.id, created.visitorToken), null);

  // Valid token returns thread AND strips private fields
  const visitorView = getVisitorThreadByToken('alpha-realty', created.thread.id, created.visitorToken);
  assert.ok(visitorView);
  assert.equal(visitorView.messages.length, 2);
  assert.equal('internalNotes' in visitorView, false);
  assert.equal('assignedTo' in visitorView, false);
  assert.equal('customerEmail' in visitorView, false);
  assert.equal('customerPhone' in visitorView, false);
  assert.equal('visitorToken' in visitorView, false);

  // Visitor follow-up reply with wrong token fails 403
  const badVisitorReply = appendVisitorReply({
    siteSlug: 'alpha-realty',
    threadId: created.thread.id,
    visitorToken: 'invalid_token_value',
    body: 'Forged reply',
  });
  assert.equal(badVisitorReply.ok, false);
  if (!badVisitorReply.ok) assert.equal(badVisitorReply.status, 403);

  // Visitor follow-up reply with valid token succeeds & bumps unreadCount
  const goodVisitorReply = appendVisitorReply({
    siteSlug: 'alpha-realty',
    threadId: created.thread.id,
    visitorToken: created.visitorToken,
    body: 'Perfect, see you Sunday at 2 PM!',
  });
  assert.equal(goodVisitorReply.ok, true);
  if (goodVisitorReply.ok) {
    assert.equal(goodVisitorReply.thread.messages.length, 3);
    assert.equal(goodVisitorReply.thread.status, 'open');
  }
  const ownerAfter = getInboxThreadForOrg('org-alpha', created.thread.id);
  assert.equal(ownerAfter?.unreadCount, 1);
  assert.equal(ownerAfter?.status, 'open');
});

test('registerSiteSnapshot excludes unpublished and sold listings and preserves builder config', () => {
  const res = registerSiteSnapshot(
    {
      slug: 'alpha-realty',
      businessName: 'Alpha Realty',
      headline: 'Modern Homes',
      tagline: 'Curated modern residences',
      aboutText: 'About Alpha Realty',
      logoUrl: '',
      brandColor: '#0F172A',
      accentColor: '#0F766E',
      contactEmail: 'hello@alpha.test',
      contactPhone: '+1-555-0100',
      officeAddress: '100 Main St',
      customDomain: '',
      seoTitle: 'Alpha Realty',
      seoDescription: 'Alpha Realty listings',
      published: true,
      featuredWidgetId: '',
      currency: 'USD',
      templateId: 'modern',
      fontPairing: 'geometric',
      sections: [
        { id: 'hero', type: 'hero', label: 'Hero', visible: true },
        { id: 'featured', type: 'featured', label: 'Featured', visible: false },
        { id: 'listings', type: 'listings', label: 'Listings', visible: true },
      ],
      publicListings: [
        {
          id: 'p-pub',
          code: 'P-1',
          name: 'Open House',
          address: '1 Main St',
          propertyType: 'House',
          price: 500000,
          status: 'Available',
          published: true,
          featured: true,
          description: 'Published home',
          imageUrl: '',
        },
        {
          id: 'p-priv',
          code: 'P-2',
          name: 'Hidden Draft Home',
          address: '2 Main St',
          propertyType: 'House',
          price: 750000,
          status: 'Available',
          published: false,
          description: 'Should be hidden',
          imageUrl: '',
        },
        {
          id: 'p-sold',
          code: 'P-3',
          name: 'Sold Estate',
          address: '3 Main St',
          propertyType: 'Villa',
          price: 1200000,
          status: 'Sold',
          published: true,
          description: 'Should be excluded',
          imageUrl: '',
        },
      ],
      updatedAt: new Date().toISOString(),
    },
    'org-alpha'
  );

  assert.equal(res.ok, true);
  const stored = getSiteRecord('alpha-realty');
  assert.ok(stored);
  assert.equal(stored.snapshot.templateId, 'modern');
  assert.equal(stored.snapshot.fontPairing, 'geometric');
  assert.equal(stored.snapshot.sections?.length, 3);
  assert.equal(stored.snapshot.sections?.[1].visible, false);
  assert.equal(stored.snapshot.publicListings.length, 1);
  assert.equal(stored.snapshot.publicListings[0].id, 'p-pub');
});
