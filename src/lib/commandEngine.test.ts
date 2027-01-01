import test from 'node:test';
import assert from 'node:assert/strict';
import { findPropertyMatch, parseDollarAmount, parseLocalBusinessCommand } from './commandEngine';
import { createSeedProperties } from '../data/seedData';

test('parseDollarAmount handles commas, decimals, k/m suffixes', () => {
  assert.equal(parseDollarAmount('$450,000'), 450000);
  assert.equal(parseDollarAmount('for 200k'), 200000);
  assert.equal(parseDollarAmount('sold for $1.2m'), 1200000);
  assert.equal(parseDollarAmount('no numbers here'), null);
});

test('findPropertyMatch matches by name, partial phrase, and code', () => {
  const properties = createSeedProperties('u1');
  assert.equal(findPropertyMatch('Oak Street house sold', properties)?.id, 'prop-oak-street');
  assert.equal(findPropertyMatch('Mark property 102 as reserved', properties)?.id, 'prop-harbor-loft');
  assert.equal(findPropertyMatch('Change the price of Green Villa', properties)?.id, 'prop-green-villa');
});

test('parseLocalBusinessCommand classifies financially significant actions for confirmation', () => {
  const properties = createSeedProperties('u1');
  const sold = parseLocalBusinessCommand(
    'Oak Street house sold for $450,000. Full payment received.',
    properties
  );
  assert.equal(sold.operation?.type, 'mark_sold');
  assert.equal(sold.operation?.price, 450000);
  assert.equal(sold.operation?.paymentStatus, 'Fully Paid');
  assert.equal(sold.operation?.requiresConfirmation, true);

  const add = parseLocalBusinessCommand(
    'Add a new property at 25 Lake Road for $200,000.',
    properties
  );
  assert.equal(add.operation?.type, 'add_property');
  assert.equal(add.operation?.address, '25 Lake Road');
  assert.equal(add.operation?.price, 200000);

  const price = parseLocalBusinessCommand(
    'Change the price of Green Villa to $350,000.',
    properties
  );
  assert.equal(price.operation?.type, 'update_price');
  assert.equal(price.operation?.propertyId, 'prop-green-villa');
  assert.equal(price.operation?.price, 350000);

  const payment = parseLocalBusinessCommand('John paid $50,000 for Oak Street.', properties);
  assert.equal(payment.operation?.type, 'record_payment');
  assert.equal(payment.operation?.paymentAmount, 50000);
  assert.equal(payment.operation?.requiresConfirmation, true);

  const reserve = parseLocalBusinessCommand('Mark property 102 as reserved.', properties);
  assert.equal(reserve.operation?.type, 'mark_reserved');
  assert.equal(reserve.operation?.propertyId, 'prop-harbor-loft');
  assert.equal(reserve.operation?.requiresConfirmation, false);
});

test('parseLocalBusinessCommand answers live queries without mutating state', () => {
  const properties = createSeedProperties('u1');
  const list = parseLocalBusinessCommand('Show me all available properties.', properties);
  assert.equal(list.intent, 'query_properties');
  assert.equal(list.operation, undefined);
  assert.ok(list.reply.includes('Oak Street House'));
  assert.ok(list.reply.includes('Harbor Loft 102'));

  const rev = parseLocalBusinessCommand('How much revenue did I generate this month?', properties);
  assert.equal(rev.intent, 'query_revenue');
  assert.equal(rev.toolName, 'get_business_summary');
  assert.equal(rev.operation, undefined);
  assert.ok(rev.reply.includes('$'));
});

test('parseLocalBusinessCommand supports business summary, search_contacts, and create_lead', () => {
  const properties = createSeedProperties('u1');
  const sampleLeads = [
    {
      id: 'lead-1',
      ownerId: 'u1',
      name: 'Elena Brooks',
      email: 'elena@example.com',
      phone: '555-0101',
      contactType: 'Buyer' as const,
      stage: 'Viewing Scheduled' as const,
      source: 'Website Bot' as const,
      propertyId: 'prop-oak-street',
      propertyName: 'Oak Street House',
      budget: 460000,
      notes: 'Interested in Oak Street',
      preferredDate: '2026-05-10',
      assignedTo: 'Owner',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  const summary = parseLocalBusinessCommand('Show me my business summary', properties, 'USD', sampleLeads);
  assert.equal(summary.toolName, 'get_business_summary');
  assert.ok(summary.reply.includes('1 active leads'));

  const contacts = parseLocalBusinessCommand('Show me all buyers', properties, 'USD', sampleLeads);
  assert.equal(contacts.toolName, 'search_contacts');
  assert.ok(contacts.reply.includes('Elena Brooks'));

  const create = parseLocalBusinessCommand(
    'Add lead Maya Patel for Harbor Loft maya@example.com $320,000',
    properties,
    'USD',
    sampleLeads
  );
  assert.equal(create.toolName, 'create_lead');
  assert.equal(create.operation?.type, 'create_lead');
  assert.equal(create.operation?.leadName, 'Maya Patel');
  assert.equal(create.operation?.leadEmail, 'maya@example.com');
  assert.equal(create.operation?.budget, 320000);
  assert.equal(create.operation?.requiresConfirmation, true);
});

test('parseLocalBusinessCommand handles million budgets, bedrooms, missing details, and price-filtered searches', () => {
  const properties = createSeedProperties('u1');

  const kandyHouse = parseLocalBusinessCommand(
    'Add a new three-bedroom house in Kandy for 25 million.',
    properties
  );
  assert.equal(kandyHouse.toolName, 'create_property');
  assert.equal(kandyHouse.operation?.type, 'add_property');
  assert.equal(kandyHouse.operation?.bedrooms, 3);
  assert.equal(kandyHouse.operation?.price, 25000000);
  assert.ok(kandyHouse.operation?.address?.includes('Kandy'));
  assert.ok(kandyHouse.reply.toLowerCase().includes('my properties'));

  const missingDetails = parseLocalBusinessCommand('Add a new house', properties);
  assert.equal(missingDetails.operation, undefined);
  assert.ok(missingDetails.reply.toLowerCase().includes('price'));

  const underBudget = parseLocalBusinessCommand(
    'Show me all available houses under 30 million.',
    properties
  );
  assert.equal(underBudget.intent, 'query_properties');
  assert.equal(underBudget.operation, undefined);
  assert.ok(underBudget.reply.includes('Oak Street House'));

  const strictBudget = parseLocalBusinessCommand(
    'Show me all available houses under $400,000.',
    properties
  );
  assert.equal(strictBudget.intent, 'query_properties');
  assert.ok(strictBudget.reply.toLowerCase().startsWith('no '));
  assert.ok(strictBudget.reply.toLowerCase().includes('matched'));
});

