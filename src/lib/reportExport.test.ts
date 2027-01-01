import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFinancialStatementCsv,
  buildFinancialStatementPdfDoc,
  buildLeadsCsv,
  buildLeadsPdfDoc,
  buildPropertyListingsCsv,
  buildPropertyListingsPdfDoc,
  computeFinancialStatementData,
  sanitizeCsvCell,
} from './reportExport';
import type { FinancialTransaction, Lead, Organization, Property, UsageMetric } from '../types/domain';

const ORG: Organization = {
  id: 'org-1',
  ownerId: 'org-1',
  businessName: 'Mercer Real Estate Group',
  ownerName: 'Alex Mercer',
  contactEmail: 'alex@mercer.test',
  contactPhone: '+1 (555) 123-4567',
  currency: 'USD',
  timezone: 'America/Los_Angeles',
  assetModule: 'real_estate',
  planName: 'Executive Portfolio',
  setupFee: 1200,
  monthlyFee: 450,
  includedMessages: 2000,
  overagePerMessage: 0.08,
  notifySales: true,
  notifyPayments: true,
  notifyUsage: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const PROPS: Property[] = [
  {
    id: 'p1',
    ownerId: 'org-1',
    code: '101',
    name: 'Oak Street House',
    address: '418 Oak Street, Palo Alto, CA',
    propertyType: 'House',
    moduleType: 'real_estate',
    price: 450000,
    paidAmount: 0,
    status: 'Available',
    paymentStatus: 'Unpaid',
    clientName: 'John Carter',
    clientEmail: 'john@example.com',
    clientPhone: '555-0101',
    sellerName: 'Clara Vance',
    sellerEmail: 'clara@example.com',
    sellerPhone: '555-0909',
    description: 'Corner lot, white stucco.',
    imageUrl: '',
    imageCount: 2,
    soldMonth: '',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
  },
  {
    id: 'p2',
    ownerId: 'org-1',
    code: '103',
    name: 'Green Villa',
    address: '89 Cypress Lane, Austin, TX',
    propertyType: 'Villa',
    moduleType: 'real_estate',
    price: 385000,
    paidAmount: 50000,
    status: 'Reserved',
    paymentStatus: 'Partial',
    clientName: 'Elena Rostova',
    clientEmail: 'elena@example.com',
    clientPhone: '555-0103',
    description: 'Modern villa with pool.',
    imageUrl: '',
    imageCount: 1,
    soldMonth: '',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-12-15T00:00:00.000Z',
  },
  {
    id: 'p3',
    ownerId: 'org-1',
    code: '104',
    name: 'Cedar Ridge Duplex',
    address: '12 Cedar Ridge Ave, Portland, OR',
    propertyType: 'Duplex',
    moduleType: 'real_estate',
    price: 540000,
    paidAmount: 540000,
    status: 'Sold',
    paymentStatus: 'Fully Paid',
    clientName: 'David & Maya Lin',
    clientEmail: 'lin@example.com',
    clientPhone: '555-0104',
    description: 'Closed duplex sale.',
    imageUrl: '',
    imageCount: 3,
    soldMonth: '2026-12',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
  },
];

const TRANSACTIONS: FinancialTransaction[] = [
  {
    id: 'tx1',
    ownerId: 'org-1',
    propertyId: 'p3',
    propertyName: 'Cedar Ridge Duplex',
    type: 'Sale',
    status: 'Completed',
    amount: 540000,
    partyName: 'David & Maya Lin',
    paymentMethod: 'Wire',
    referenceCode: 'TX-104',
    notes: 'Full closing wire',
    idempotencyKey: 'k1',
    occurredAt: '2026-12-20T12:00:00.000Z',
    createdAt: '2026-12-20T12:00:00.000Z',
  },
  {
    id: 'tx2',
    ownerId: 'org-1',
    propertyId: 'p2',
    propertyName: 'Green Villa',
    type: 'Reservation Deposit',
    status: 'Completed',
    amount: 50000,
    partyName: 'Elena Rostova',
    paymentMethod: 'Escrow',
    referenceCode: 'TX-103',
    notes: 'Escrow hold',
    idempotencyKey: 'k2',
    occurredAt: '2026-11-18T12:00:00.000Z',
    createdAt: '2026-11-18T12:00:00.000Z',
  },
  {
    id: 'tx3',
    ownerId: 'org-1',
    propertyId: 'p1',
    propertyName: 'Oak Street House',
    type: 'Refund',
    status: 'Cancelled',
    amount: 10000,
    partyName: 'John Carter',
    paymentMethod: 'Bank Transfer',
    referenceCode: 'TX-000',
    notes: 'Cancelled test entry',
    idempotencyKey: 'k3',
    occurredAt: '2026-12-05T12:00:00.000Z',
    createdAt: '2026-12-05T12:00:00.000Z',
  },
];

const USAGE: UsageMetric = {
  ownerId: 'org-1',
  monthKey: '2026-12',
  messagesUsed: 120,
  groqCalls: 110,
  openRouterFallbackCalls: 2,
  localPreviewCalls: 8,
  widgetMessagesUsed: 14,
  tokensEstimated: 15000,
  updatedAt: '2026-12-30T00:00:00.000Z',
};

test('sanitizeCsvCell handles RFC-4180 quoting and neutralizes formula injection', () => {
  assert.equal(sanitizeCsvCell('418 Oak Street, Palo Alto'), '"418 Oak Street, Palo Alto"');
  assert.equal(sanitizeCsvCell('Line "A"\nLine B'), '"Line ""A""\nLine B"');
  assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
  assert.equal(sanitizeCsvCell('+cmd|calc'), "'+cmd|calc");
  assert.equal(sanitizeCsvCell(-250.5), '-250.5');
});

test('computeFinancialStatementData aggregates portfolio balances and period transactions accurately', () => {
  const anchor = new Date('2026-12-28T10:00:00.000Z');
  const all = computeFinancialStatementData({
    properties: PROPS,
    transactions: TRANSACTIONS,
    period: 'all',
    anchorDate: anchor,
  });

  assert.equal(all.totalProperties, 3);
  assert.equal(all.totalValuation, 1375000);
  assert.equal(all.collectedPayments, 590000);
  assert.equal(all.outstandingReceivables, 335000);
  assert.equal(all.completedSalesVolume, 540000);
  assert.equal(all.depositsCollected, 50000);
  assert.equal(all.netSettledInflow, 590000);
  assert.equal(all.filteredTransactions.length, 3);

  const thisMonth = computeFinancialStatementData({
    properties: PROPS,
    transactions: TRANSACTIONS,
    period: 'this_month',
    anchorDate: anchor,
  });
  assert.equal(thisMonth.completedSalesVolume, 540000);
  assert.equal(thisMonth.depositsCollected, 0);
  assert.equal(thisMonth.netSettledInflow, 540000);
  assert.equal(thisMonth.filteredTransactions.length, 2);
});

test('buildPropertyListingsCsv generates valid BOM CSV with seller and balance columns', () => {
  const csv = buildPropertyListingsCsv({
    organization: ORG,
    properties: PROPS.slice(0, 2),
    filterSummary: 'Status: Active',
    generatedAt: '2026-12-31T18:00:00.000Z',
  });

  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /Mercer Real Estate Group/);
  assert.match(csv, /Status: Active/);
  assert.match(csv, /Oak Street House/);
  assert.match(csv, /Clara Vance/);
  assert.match(csv, /335000\.00/);
  assert.doesNotMatch(csv, /Cedar Ridge Duplex/);
});

test('buildFinancialStatementCsv includes executive summary, property breakdown, and transaction ledger', () => {
  const csv = buildFinancialStatementCsv({
    organization: ORG,
    properties: PROPS,
    transactions: TRANSACTIONS,
    usage: USAGE,
    period: 'all',
    generatedAt: '2026-12-31T18:00:00.000Z',
    anchorDate: new Date('2026-12-31T18:00:00.000Z'),
  });

  assert.match(csv, /ESTSETUP — Financial Statement Report/);
  assert.match(csv, /EXECUTIVE FINANCIAL SUMMARY/);
  assert.match(csv, /PROPERTY REVENUE & BALANCE BREAKDOWN/);
  assert.match(csv, /TRANSACTION LEDGER/);
  assert.match(csv, /TX-104/);
  assert.match(csv, /\$590,000/);
});

test('PDF generators build valid multi-section PDF buffers for listings and financial statements', () => {
  const listingsDoc = buildPropertyListingsPdfDoc({
    organization: ORG,
    properties: PROPS,
    filterSummary: 'All properties',
    generatedAt: '2026-12-31T18:00:00.000Z',
  });
  const listingsBuf = Buffer.from(listingsDoc.output('arraybuffer'));
  assert.ok(listingsBuf.byteLength > 1500);
  assert.equal(listingsBuf.subarray(0, 5).toString('ascii'), '%PDF-');

  const statementDoc = buildFinancialStatementPdfDoc({
    organization: ORG,
    properties: PROPS,
    transactions: TRANSACTIONS,
    usage: USAGE,
    period: 'all',
    generatedAt: '2026-12-31T18:00:00.000Z',
    anchorDate: new Date('2026-12-31T18:00:00.000Z'),
  });
  const statementBuf = Buffer.from(statementDoc.output('arraybuffer'));
  assert.ok(statementBuf.byteLength > 2000);
  assert.equal(statementBuf.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('leads CSV and PDF exports include chatbot attribution and sanitize formula inputs', () => {
  const sampleLeads: Lead[] = [
    {
      id: 'l1',
      ownerId: 'org-1',
      name: '=HYPERLINK("http://evil")',
      email: 'maya@example.com',
      phone: '555-0108',
      contactType: 'Buyer',
      stage: 'Viewing Scheduled',
      source: 'Website Bot',
      propertyId: 'p1',
      propertyName: 'Oak Street House',
      budget: 460000,
      notes: 'Requested morning viewing',
      preferredDate: '2027-01-20',
      assignedTo: 'Alex Mercer',
      widgetId: 'est_mercer_demo01',
      botName: 'Mercer Homes Concierge',
      createdAt: '2026-12-28T10:00:00.000Z',
      updatedAt: '2026-12-28T10:00:00.000Z',
    },
  ];

  const csv = buildLeadsCsv({
    organization: ORG,
    leads: sampleLeads,
    filterSummary: 'Bot: Mercer Homes Concierge',
    generatedAt: '2026-12-31T18:00:00.000Z',
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /Mercer Homes Concierge/);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /Oak Street House/);

  const pdfDoc = buildLeadsPdfDoc({
    organization: ORG,
    leads: sampleLeads,
    filterSummary: 'Bot: Mercer Homes Concierge',
    generatedAt: '2026-12-31T18:00:00.000Z',
  });
  const pdfBuf = Buffer.from(pdfDoc.output('arraybuffer'));
  assert.ok(pdfBuf.byteLength > 1500);
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
});
