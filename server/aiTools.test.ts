import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GROQ_MODEL,
  normalizeGroqModelId,
  validateAiConfiguration,
} from './aiProvider.ts';
import {
  detectReadToolCall,
  executeAuthorizedAiTool,
  scopeContextToTenant,
  verifyAndGroundAiResponse,
} from './aiTools.ts';
import { createApp } from './app.ts';
import type { FinancialTransaction, Lead, Property } from '../src/types/domain.ts';

function makeProperty(overrides: Partial<Property> = {}): Property {
  const now = new Date().toISOString();
  const base: Property = {
    id: 'prop-1',
    ownerId: 'tenant-a',
    code: '101',
    name: 'Oak Street House',
    address: '12 Oak Street, Austin, TX',
    propertyType: 'House',
    moduleType: 'real_estate',
    bedrooms: 3,
    bathrooms: 2,
    price: 450_000,
    paidAmount: 150_000,
    status: 'Reserved',
    paymentStatus: 'Partial',
    clientName: 'Maya Patel',
    clientEmail: 'maya@example.com',
    clientPhone: '555-0101',
    description: 'Bright corner house',
    imageUrl: '',
    soldMonth: '',
    createdAt: now,
    updatedAt: now,
  };
  return Object.assign(base, overrides);
}

function makeLead(overrides: Partial<Lead> = {}): Lead {
  const now = new Date().toISOString();
  const base: Lead = {
    id: 'lead-1',
    ownerId: 'tenant-a',
    name: 'John Buyer',
    email: 'john@example.com',
    phone: '555-0199',
    contactType: 'Buyer',
    stage: 'New',
    source: 'Website Bot',
    propertyId: 'prop-1',
    propertyName: 'Oak Street House',
    budget: 500_000,
    preferredDate: '',
    assignedTo: '',
    notes: 'Prefers weekend viewing',
    createdAt: now,
    updatedAt: now,
  };
  return Object.assign(base, overrides);
}

function makeTx(overrides: Partial<FinancialTransaction> = {}): FinancialTransaction {
  const now = new Date().toISOString();
  const base: FinancialTransaction = {
    id: 'tx-1',
    ownerId: 'tenant-a',
    propertyId: 'prop-sold',
    propertyName: 'Green Villa',
    type: 'Sale',
    amount: 300_000,
    paymentMethod: 'Wire',
    partyName: 'Alex Buyer',
    referenceCode: 'TX-101',
    idempotencyKey: 'idem-tx-1',
    status: 'Completed',
    notes: 'Deposit cleared',
    occurredAt: now,
    createdAt: now,
  };
  return Object.assign(base, overrides);
}

test('AI model normalization and configuration validation reject invalid model strings', () => {
  assert.equal(normalizeGroqModelId('undefined'), '');
  assert.equal(normalizeGroqModelId('null'), '');
  assert.equal(normalizeGroqModelId('   '), '');
  assert.equal(normalizeGroqModelId('gpt-oss-20b'), 'openai/gpt-oss-20b');
  assert.equal(normalizeGroqModelId(DEFAULT_GROQ_MODEL), 'openai/gpt-oss-20b');

  const broken = validateAiConfiguration({
    groqApiKey: 'gsk_test_secret',
    groqModel: '',
    groqModelRaw: 'undefined',
    groqModelConfigured: false,
    openRouterApiKey: '',
    openRouterModel: 'openrouter/free',
    openRouterModelConfigured: true,
    configError: 'Invalid GROQ_MODEL configuration ("undefined").',
  });
  assert.equal(broken.ok, false);
  assert.equal(broken.activeProvider, 'groq');
  assert.equal(broken.activeModel, null);
  assert.equal(broken.modelConfigured, false);
  assert.ok(broken.configError?.includes('undefined'));
  assert.equal(JSON.stringify(broken).includes('gsk_test_secret'), false);
});

test('GET /api/ai/status returns safe non-secret model metadata and never leaks keys', async () => {
  const prevGroq = process.env.GROQ_API_KEY;
  const prevModel = process.env.GROQ_MODEL;
  process.env.GROQ_API_KEY = 'gsk_never_expose_me';
  process.env.GROQ_MODEL = 'openai/gpt-oss-20b';

  const app = createApp();
  const server = app.listen(0);
  try {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const res = await fetch(`http://127.0.0.1:${port}/api/ai/status`);
    assert.equal(res.status, 200);
    const bodyText = await res.text();
    const json = JSON.parse(bodyText) as Record<string, unknown>;

    assert.equal(json.groqConfigured, true);
    assert.equal(json.groqModel, 'openai/gpt-oss-20b');
    assert.equal(json.modelConfigured, true);
    assert.equal(json.toolCallingSupported, true);
    assert.equal(bodyText.includes('gsk_never_expose_me'), false);
  } finally {
    server.close();
    if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroq;
    if (prevModel === undefined) delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL = prevModel;
  }
});

test('scopeContextToTenant strictly blocks cross-tenant records', () => {
  const scoped = scopeContextToTenant({
    uid: 'tenant-a',
    orgId: 'tenant-a',
    isAdmin: false,
    currency: 'USD',
    properties: [
      makeProperty({ id: 'a1', ownerId: 'tenant-a', name: 'Tenant A Home' }),
      makeProperty({ id: 'b1', ownerId: 'tenant-b', name: 'Tenant B Secret' }),
    ],
    leads: [
      makeLead({ id: 'la', ownerId: 'tenant-a' }),
      makeLead({ id: 'lb', ownerId: 'tenant-b', name: 'Secret Buyer' }),
    ],
    transactions: [
      makeTx({ id: 'ta', ownerId: 'tenant-a' }),
      makeTx({ id: 'tb', ownerId: 'tenant-b', amount: 9_999_999 }),
    ],
  });

  assert.deepEqual(scoped.properties.map((p) => p.id), ['a1']);
  assert.deepEqual(scoped.leads.map((l) => l.id), ['la']);
  assert.deepEqual(scoped.transactions.map((t) => t.id), ['ta']);
});

test('server AI read tools return exact verified data and distinguish contract value vs collected cash', () => {
  const curMonth = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const props = [
    makeProperty({ id: 'p1', name: 'Oak Street House', status: 'Available', price: 20_000_000, paidAmount: 0 }),
    makeProperty({ id: 'p2', name: 'Green Villa', status: 'Sold', price: 600_000, paidAmount: 300_000, soldMonth: curMonth }),
    makeProperty({ id: 'p3', name: 'Other Org Mansion', ownerId: 'tenant-b', status: 'Available', price: 100_000 }),
  ];
  const ctx = {
    uid: 'tenant-a',
    orgId: 'tenant-a',
    isAdmin: false,
    currency: 'USD',
    properties: props,
    leads: [makeLead()],
    transactions: [makeTx({ propertyId: 'p2', amount: 300_000, occurredAt: `${curMonth}-10T10:00:00Z` })],
  };

  // Search respects filters and tenant scope
  const search = executeAuthorizedAiTool(
    'search_properties',
    { status: 'Available', maxPrice: 30_000_000 },
    ctx
  );
  assert.equal(search.ok, true);
  assert.equal(search.recordCount, 1);

  // Unknown property returns 0 records cleanly
  const missing = executeAuthorizedAiTool('get_property_details', { query: 'Unicorn Castle 999' }, ctx);
  assert.equal(missing.ok, true);
  assert.equal(missing.recordCount, 0);
  assert.equal(missing.data.found, false);

  // Sales distinguishes contract value vs collected payments
  const sales = executeAuthorizedAiTool('get_sales_records', { currentMonthOnly: true }, ctx);
  assert.equal(sales.ok, true);
  assert.equal(sales.data.soldContractValue, 600_000);
  assert.equal(sales.data.collectedPayments, 300_000);
  assert.equal(sales.data.outstandingOnSold, 300_000);

  // Payment information reports exact balance
  const pay = executeAuthorizedAiTool('get_payment_information', { propertyId: 'p2' }, ctx);
  assert.equal(pay.data.paidAmount, 300_000);
  assert.equal(pay.data.outstandingBalance, 300_000);

  // Tool detection matches natural-language queries
  assert.equal(detectReadToolCall('Show me available houses under 30 million', props)?.toolName, 'search_properties');
  assert.equal(detectReadToolCall('Tell me about Unicorn Castle', props)?.toolName, 'get_property_details');
  assert.equal(detectReadToolCall('Show me my business summary', props)?.toolName, 'get_business_summary');
});

test('verifyAndGroundAiResponse strips hallucinated details and premature save claims', () => {
  const zeroLookup = executeAuthorizedAiTool(
    'get_property_details',
    { query: 'Sky Tower' },
    {
      uid: 'tenant-a',
      orgId: 'tenant-a',
      isAdmin: false,
      currency: 'USD',
      properties: [makeProperty()],
      leads: [],
      transactions: [],
    }
  );
  const groundedMissing = verifyAndGroundAiResponse({
    reply: 'Sky Tower is available for $2,500,000 with 5 bedrooms.',
    intent: 'query_properties',
    toolResult: zeroLookup,
    scopedProperties: [makeProperty()],
    isStructuredJson: true,
  });
  assert.equal(groundedMissing.grounding.unverifiedClaimsStripped, true);
  assert.equal(groundedMissing.reply.includes('$2,500,000'), false);
  assert.match(groundedMissing.reply, /could not find/i);

  const prematureSave = verifyAndGroundAiResponse({
    reply: 'I have updated Oak Street House and marked it as Sold!',
    intent: 'mark_sold',
    operation: {
      type: 'mark_sold',
      propertyId: 'prop-1',
      propertyName: 'Oak Street House',
      status: 'Sold',
      requiresConfirmation: true,
      summary: 'Mark Oak Street House as Sold',
    },
    toolResult: null,
    scopedProperties: [makeProperty()],
    isStructuredJson: true,
  });
  assert.equal(prematureSave.grounding.unverifiedClaimsStripped, true);
  assert.match(prematureSave.reply, /nothing has been saved yet/i);

  const emptyPortfolioPrice = verifyAndGroundAiResponse({
    reply: 'You have a lovely villa listed at $950,000.',
    intent: 'clarify',
    toolResult: null,
    scopedProperties: [],
    isStructuredJson: false,
  });
  assert.equal(emptyPortfolioPrice.grounding.unverifiedClaimsStripped, true);
  assert.match(emptyPortfolioPrice.reply, /0 properties/i);
});
