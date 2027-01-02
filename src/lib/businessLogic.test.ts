import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePortfolioStats,
  calculatePortfolioTimeline,
  derivePaymentStatus,
  validatePaymentAmount,
  validateStatusTransition,
} from './businessLogic.ts';
import type { Property } from '../types/domain.ts';

function makeProperty(overrides: Partial<Property> = {}): Property {
  return {
    id: 'prop_1',
    ownerId: 'org_a',
    code: '101',
    name: 'Test Villa',
    address: '100 Main St, Austin, TX',
    propertyType: 'Villa',
    moduleType: 'real_estate',
    price: 500_000,
    paidAmount: 0,
    status: 'Available',
    paymentStatus: 'Unpaid',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    description: 'Modern residence',
    imageUrl: '',
    soldMonth: '',
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-15T00:00:00.000Z',
    ...overrides,
  };
}

test('calculatePortfolioStats never fabricates revenue for unpaid Sold properties', () => {
  const properties = [
    makeProperty({
      id: 'sold_unpaid',
      price: 1_000_000,
      paidAmount: 0,
      status: 'Sold',
      paymentStatus: 'Unpaid',
      soldMonth: '2026-03',
    }),
    makeProperty({
      id: 'sold_partial',
      price: 800_000,
      paidAmount: 200_000,
      status: 'Sold',
      paymentStatus: 'Partial',
      soldMonth: '2026-03',
    }),
    makeProperty({
      id: 'reserved_deposit',
      price: 600_000,
      paidAmount: 50_000,
      status: 'Reserved',
      paymentStatus: 'Partial',
      updatedAt: '2026-03-05T00:00:00.000Z',
    }),
    makeProperty({
      id: 'avail',
      price: 400_000,
      paidAmount: 0,
      status: 'Available',
    }),
  ];

  const stats = calculatePortfolioStats(properties, '2026-03');
  // Closed sale contract volume = 1,000,000 + 800,000
  assert.equal(stats.soldVolumeValue, 1_800_000);
  // Actual collected payments = 0 + 200,000 + 50,000 (NOT 1,000,000!)
  assert.equal(stats.collectedPayments, 250_000);
  // Monthly recognized revenue = 0 + 200,000 + 50,000
  assert.equal(stats.monthlyRevenue, 250_000);
  // Outstanding receivables = (1,000,000 - 0) + (800,000 - 200,000) + (600,000 - 50,000)
  assert.equal(stats.outstandingReceivables, 2_150_000);
  // Active inventory value = reserved + available
  assert.equal(stats.activeInventoryValue, 1_000_000);
});

test('calculatePortfolioTimeline reflects actual collected payments only', () => {
  const anchor = new Date('2026-03-20T00:00:00.000Z');
  const properties = [
    makeProperty({
      id: 'sold_unpaid',
      price: 900_000,
      paidAmount: 0,
      status: 'Sold',
      soldMonth: '2026-03',
    }),
    makeProperty({
      id: 'sold_paid',
      price: 500_000,
      paidAmount: 350_000,
      status: 'Sold',
      soldMonth: '2026-02',
    }),
  ];

  const timeline = calculatePortfolioTimeline(properties, 3, anchor, '2026-03');
  const feb = timeline.find((p) => p.month === '2026-02');
  const mar = timeline.find((p) => p.month === '2026-03');
  assert.equal(feb?.revenue, 350_000);
  assert.equal(feb?.soldCount, 1);
  assert.equal(mar?.revenue, 0);
  assert.equal(mar?.soldCount, 1);
});

test('validateStatusTransition prevents accidental re-sale or revert of Sold properties', () => {
  assert.equal(validateStatusTransition('Available', 'Reserved').ok, true);
  assert.equal(validateStatusTransition('Reserved', 'Sold').ok, true);
  assert.equal(validateStatusTransition('Available', 'Sold').ok, true);
  assert.equal(validateStatusTransition('Sold', 'Sold').ok, true);
  assert.equal(validateStatusTransition('Sold', 'Available').ok, false);
  assert.equal(validateStatusTransition('Sold', 'Reserved').ok, false);
});

test('validatePaymentAmount rejects negative, zero (when disallowed), NaN, and overpayments', () => {
  assert.equal(validatePaymentAmount({ amount: 50_000, price: 200_000, alreadyPaid: 50_000 }).ok, true);
  assert.equal(validatePaymentAmount({ amount: 0, price: 200_000, alreadyPaid: 0, allowZero: true }).ok, true);
  assert.equal(validatePaymentAmount({ amount: 0, price: 200_000, alreadyPaid: 0 }).ok, false);
  assert.equal(validatePaymentAmount({ amount: -100, price: 200_000, alreadyPaid: 0 }).ok, false);
  assert.equal(validatePaymentAmount({ amount: Number.NaN, price: 200_000, alreadyPaid: 0 }).ok, false);
  assert.equal(validatePaymentAmount({ amount: 160_000, price: 200_000, alreadyPaid: 50_000 }).ok, false);
});

test('derivePaymentStatus computes Unpaid, Partial, and Fully Paid accurately', () => {
  assert.equal(derivePaymentStatus(500_000, 0), 'Unpaid');
  assert.equal(derivePaymentStatus(500_000, 125_000), 'Partial');
  assert.equal(derivePaymentStatus(500_000, 500_000), 'Fully Paid');
});
