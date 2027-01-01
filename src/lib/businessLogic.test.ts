import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePortfolioStats,
  calculatePortfolioTimeline,
  derivePaymentStatus,
  filterAndSortProperties,
  generateBusinessInsights,
  validatePropertyDraft,
} from './businessLogic';
import { calculateBillingSummary, DEFAULT_PRICING_CONFIG } from './pricing';
import { createSeedProperties } from '../data/seedData';

test('calculatePortfolioStats derives accurate counts and monthly revenue from real records', () => {
  const properties = createSeedProperties('user-1');
  const currentMonth = properties.find((p) => p.id === 'prop-cedar-duplex')!.soldMonth;
  const stats = calculatePortfolioStats(properties, currentMonth);

  assert.equal(stats.totalProperties, 6);
  assert.equal(stats.availableProperties, 2);
  assert.equal(stats.reservedProperties, 1);
  assert.equal(stats.soldProperties, 3);
  assert.equal(stats.totalPortfolioValue, 450000 + 620000 + 385000 + 540000 + 890000 + 710000);
  assert.equal(stats.soldThisMonthCount, 1);
  assert.ok(stats.monthlyRevenue >= 540000);
  assert.equal(stats.outstandingReceivables, 385000 - 50000);
});

test('derivePaymentStatus computes Unpaid, Partial, and Fully Paid accurately', () => {
  assert.equal(derivePaymentStatus(400000, 0), 'Unpaid');
  assert.equal(derivePaymentStatus(400000, 50000), 'Partial');
  assert.equal(derivePaymentStatus(400000, 400000), 'Fully Paid');
  assert.equal(derivePaymentStatus(400000, 420000), 'Fully Paid');
});

test('filterAndSortProperties handles search, status filter, and price sort', () => {
  const properties = createSeedProperties('user-1');
  const available = filterAndSortProperties(properties, {
    search: '',
    status: 'Available',
    propertyType: 'All',
    sort: 'priceDesc',
  });
  assert.equal(available.length, 2);
  assert.equal(available[0].name, 'Harbor Loft 102');

  const searchResult = filterAndSortProperties(properties, {
    search: 'villa',
    status: 'All',
    propertyType: 'All',
    sort: 'nameAsc',
  });
  assert.equal(searchResult.length, 1);
  assert.equal(searchResult[0].name, 'Green Villa');
});

test('generateBusinessInsights reflects portfolio state without hardcoded numbers', () => {
  const properties = createSeedProperties('user-1');
  const stats = calculatePortfolioStats(properties, properties[3].soldMonth);
  const insights = generateBusinessInsights(properties, stats, 'USD');
  assert.ok(insights.length >= 2);
  assert.ok(insights[0].headline.includes('3 active listings'));

  const emptyInsights = generateBusinessInsights([], calculatePortfolioStats([]), 'USD');
  assert.equal(emptyInsights.length, 1);
  assert.ok(emptyInsights[0].headline.toLowerCase().includes('first listing'));
});

test('validatePropertyDraft catches missing fields, negative prices, and unsafe image URLs', () => {
  const errors = validatePropertyDraft({
    code: '999',
    name: '',
    address: '',
    propertyType: 'House',
    moduleType: 'real_estate',
    price: -100,
    paidAmount: -5,
    status: 'Available',
    paymentStatus: 'Unpaid',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    description: '',
    imageUrl: 'javascript:alert(1)',
    soldMonth: '',
  });
  assert.ok(errors.length >= 4);
});

test('calculateBillingSummary computes overages and healthy thresholds from config', () => {
  const healthy = calculateBillingSummary(DEFAULT_PRICING_CONFIG, { messagesUsed: 120 });
  assert.equal(healthy.overageMessages, 0);
  assert.equal(healthy.messagesRemaining, 1880);
  assert.equal(healthy.status, 'healthy');

  const over = calculateBillingSummary(DEFAULT_PRICING_CONFIG, { messagesUsed: 2050 });
  assert.equal(over.overageMessages, 50);
  assert.equal(over.overageCost, 4);
  assert.equal(over.projectedMonthlyTotal, 454);
  assert.equal(over.status, 'overage');
});

test('calculatePortfolioTimeline computes cumulative portfolio value and revenue across 3M, 6M, and 12M', () => {
  const properties = createSeedProperties('user-1');
  const t3 = calculatePortfolioTimeline(properties, 3);
  const t6 = calculatePortfolioTimeline(properties, 6);
  const t12 = calculatePortfolioTimeline(properties, 12);

  assert.equal(t3.length, 3);
  assert.equal(t6.length, 6);
  assert.equal(t12.length, 12);

  const last = t6[t6.length - 1];
  const expectedTotal = properties.reduce((sum, p) => sum + p.price, 0);
  assert.equal(last.portfolioValue, expectedTotal);
  assert.equal(last.propertyCount, properties.length);

  // Cumulative series must be monotonically non-decreasing
  for (let i = 1; i < t6.length; i += 1) {
    assert.ok(t6[i].portfolioValue >= t6[i - 1].portfolioValue);
    assert.ok(t6[i].cumulativeRevenue >= t6[i - 1].cumulativeRevenue);
  }
});
