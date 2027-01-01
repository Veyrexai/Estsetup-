import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBusinessHealth } from './businessHealth.ts';
import {
  createDefaultOrganization,
  createSeedLeads,
  createSeedProperties,
  createSeedTransactions,
  createSeedWebsiteBots,
} from '../data/seedData.ts';

test('auditBusinessHealth detects real unfollowed inquiries, status mismatches, and missing photos without inventing issues', () => {
  const org = createDefaultOrganization('org-test-1', 'Alex Mercer', 'alex@example.com');
  const properties = createSeedProperties('org-test-1');
  const leads = createSeedLeads('org-test-1');
  const transactions = createSeedTransactions('org-test-1');
  const bots = createSeedWebsiteBots('org-test-1');

  // Introduce a real status inconsistency and missing photo
  properties[0] = {
    ...properties[0],
    status: 'Sold',
    paymentStatus: 'Unpaid',
    paidAmount: 0,
    imageUrl: '',
  };

  const report = auditBusinessHealth({
    organization: org,
    properties,
    leads,
    transactions,
    websiteBots: bots,
    nowMs: Date.now(),
  });

  const keys = new Set(report.openIssues.map((i) => i.ruleKey));
  assert.equal(keys.has('inconsistent_property_statuses'), true);
  assert.equal(keys.has('missing_property_photos'), true);
  assert.equal(keys.has('unfollowed_buyer_inquiries'), true);
  assert.equal(report.overallStatus, 'Critical');
  assert.ok(report.proactivePrompt && report.proactivePrompt.includes('buyer inquiry'));
});

test('auditBusinessHealth returns Strong status with zero open issues when portfolio, leads, contacts, and site are clean', () => {
  const org = createDefaultOrganization('org-clean', 'Clean Owner', 'clean@example.com');
  const properties = createSeedProperties('org-clean');
  const leads = createSeedLeads('org-clean').map((l) => ({
    ...l,
    stage: 'Contacted' as const,
    assignedTo: 'Alex Mercer',
    updatedAt: new Date().toISOString(),
  }));
  const transactions = createSeedTransactions('org-clean');
  const bots = createSeedWebsiteBots('org-clean');

  const report = auditBusinessHealth({
    organization: org,
    properties,
    leads,
    transactions,
    websiteBots: bots,
    nowMs: Date.now(),
  });

  assert.equal(report.counts.totalOpen, 0);
  assert.equal(report.overallStatus, 'Strong');
  assert.equal(report.proactivePrompt, null);
  assert.equal(report.onboardingCompletionPercent, 100);
});

test('auditBusinessHealth escalates repeated application errors', () => {
  const org = createDefaultOrganization('org-err', 'Owner', 'owner@example.com');
  const report = auditBusinessHealth({
    organization: org,
    properties: createSeedProperties('org-err'),
    leads: [],
    transactions: createSeedTransactions('org-err'),
    websiteBots: createSeedWebsiteBots('org-err'),
    errorEvents: [
      { id: 'e1', orgId: 'org-err', surface: 'website', errorCode: 'HTTP_502', message: 'Failed sync', occurredAt: new Date().toISOString() },
      { id: 'e2', orgId: 'org-err', surface: 'website', errorCode: 'HTTP_502', message: 'Failed sync', occurredAt: new Date().toISOString() },
    ],
  });

  const appErrIssue = report.openIssues.find((i) => i.ruleKey === 'repeated_application_errors');
  assert.ok(appErrIssue);
  assert.equal(appErrIssue.severity, 'high');
  assert.equal(appErrIssue.evidenceCount, 2);
});
