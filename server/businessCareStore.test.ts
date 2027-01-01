import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const storePath = path.join(os.tmpdir(), `estsetup-care-test-${Date.now()}.json`);
process.env.ESTSETUP_STORE_PATH = storePath;

import {
  createConsultationBooking,
  createCustomerSupportCase,
  getConsultationSlots,
  getCustomerSuccessOverview,
  listSupportCasesForOrg,
  recordAppErrorEvent,
  updateConsultationBooking,
  updateSupportCaseByAdmin,
} from './businessCareStore.ts';

test.after(() => {
  try {
    fs.unlinkSync(storePath);
  } catch {
    // ignore cleanup error
  }
});

test('consultation slot booking reflects real bookings and prevents double-booking with 409', () => {
  const date = '2027-03-10'; // Wednesday
  const initialSlots = getConsultationSlots(date, 'America/Los_Angeles');
  assert.equal(initialSlots.length, 5);
  assert.equal(initialSlots[0].available, true);

  const first = createConsultationBooking({
    orgId: 'org-alpha',
    businessName: 'Alpha Realty',
    requesterName: 'Alice',
    requesterEmail: 'alice@alpha.example',
    requesterPhone: '+15550101',
    category: 'Onboarding & First Setup',
    date,
    timeSlot: '09:00',
    timezone: 'America/Los_Angeles',
    notes: 'Need help importing 5 houses.',
  });
  assert.equal(first.ok, true);

  const afterSlots = getConsultationSlots(date, 'America/Los_Angeles');
  assert.equal(afterSlots[0].available, false);

  const doubleBook = createConsultationBooking({
    orgId: 'org-beta',
    businessName: 'Beta Homes',
    requesterName: 'Bob',
    requesterEmail: 'bob@beta.example',
    requesterPhone: '',
    category: 'Property Portfolio & Pricing',
    date,
    timeSlot: '09:00',
    timezone: 'America/Los_Angeles',
    notes: 'Trying same slot.',
  });
  assert.equal(doubleBook.ok, false);
  if (!doubleBook.ok) {
    assert.equal(doubleBook.status, 409);
  }

  // Cancel frees the slot cleanly
  if (first.ok) {
    const cancelled = updateConsultationBooking({
      bookingId: first.booking.id,
      callerOrgId: 'org-alpha',
      isPlatformAdmin: false,
      status: 'cancelled',
    });
    assert.equal(cancelled.ok, true);
    const freedSlots = getConsultationSlots(date, 'America/Los_Angeles');
    assert.equal(freedSlots[0].available, true);
  }
});

test('repeated app errors escalate to AI Signal support case with humanVerified=false until admin review', () => {
  for (let i = 0; i < 3; i += 1) {
    recordAppErrorEvent({
      orgId: 'org-errors',
      surface: 'portfolio',
      errorCode: 'SAVE_FAILED',
      message: 'Network timeout saving property',
      businessName: 'Error Realty',
      contactEmail: 'owner@errorrealty.example',
    });
  }

  const cases = listSupportCasesForOrg('org-errors');
  assert.equal(cases.length, 1);
  assert.equal(cases[0].origin, 'ai_signal');
  assert.equal(cases[0].humanVerified, false);
  assert.equal(cases[0].requiresHumanReview, true);

  // Another org cannot inspect org-errors cases
  assert.equal(listSupportCasesForOrg('org-other').length, 0);

  // Admin verification updates humanVerified and logs audit
  const updated = updateSupportCaseByAdmin({
    caseId: cases[0].id,
    adminEmail: 'buyern16@gmail.com',
    humanVerified: true,
    status: 'in_review',
    assignedRep: 'Sarah CS',
    note: 'Investigating intermittent timeout.',
  });
  assert.equal(updated.ok, true);
  if (updated.ok) {
    assert.equal(updated.supportCase.humanVerified, true);
    assert.equal(updated.supportCase.assignedRep, 'Sarah CS');
  }

  const overview = getCustomerSuccessOverview('buyern16@gmail.com');
  assert.ok(overview.adminAuditLogs.length >= 1);
});

test('cross-tenant consultation modification is rejected', () => {
  const created = createConsultationBooking({
    orgId: 'org-owner-1',
    businessName: 'Owner One',
    requesterName: 'Jane',
    requesterEmail: 'jane@one.example',
    requesterPhone: '',
    category: 'Technical Support',
    date: '2027-03-11',
    timeSlot: '10:30',
    timezone: 'UTC',
    notes: 'Check setup.',
  });
  assert.equal(created.ok, true);
  if (created.ok) {
    const hijack = updateConsultationBooking({
      bookingId: created.booking.id,
      callerOrgId: 'org-attacker-2',
      isPlatformAdmin: false,
      status: 'cancelled',
    });
    assert.equal(hijack.ok, false);
    if (!hijack.ok) {
      assert.equal(hijack.status, 403);
    }
  }

  // Customer request support case starts unverified
  const customerCase = createCustomerSupportCase({
    orgId: 'org-owner-1',
    businessName: 'Owner One',
    contactEmail: 'jane@one.example',
    category: 'Customer Assistance Request',
    severity: 'medium',
    title: 'Need domain CNAME assistance',
    supportingEvidence: ['Custom domain custom.one.example'],
    recommendedNextAction: 'Send DNS step-by-step instructions.',
  });
  assert.equal(customerCase.humanVerified, false);
});
