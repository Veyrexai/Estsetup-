import type {
  CurrencyCode,
  Lead,
  Property,
  PropertyStatus,
  PropertyType,
  ProposedOperation,
} from '../types/domain';
import { calculatePortfolioStats, formatCurrency, getMonthKey } from './businessLogic';

export function parseBedroomCount(text: string): number | undefined {
  const wordMap: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
  };
  const numMatch = text.match(/\b(\d{1,2})\s*-?\s*(?:bed(?:room)?s?|br)\b/i);
  if (numMatch) {
    const val = Number(numMatch[1]);
    return Number.isFinite(val) && val > 0 ? val : undefined;
  }
  const wordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight)\s*-?\s*(?:bed(?:room)?s?|br)\b/i);
  if (wordMatch) {
    return wordMap[wordMatch[1].toLowerCase()];
  }
  return undefined;
}

export function parseDollarAmount(text: string): number | null {
  const explicitMatch =
    text.match(/\$\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|m|million|thousand)?/i) ||
    text.match(/\b(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s*(k|m|million|thousand)\b/i);

  let match: RegExpMatchArray | null = explicitMatch;
  if (!match) {
    const cleaned = text.replace(/\b\d{1,2}\s*-?\s*(?:bed(?:room)?s?|bath(?:room)?s?|br|ba)\b/gi, '');
    match = cleaned.match(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k|m|million|thousand)?/i);
  }
  if (!match) return null;
  const whole = match[1].replace(/,/g, '');
  const decimal =
    explicitMatch && match[2] && !/^(k|m|million|thousand)$/i.test(match[2])
      ? `.${match[2]}`
      : !explicitMatch && match[2]
        ? `.${match[2]}`
        : '';
  const unitCandidate =
    explicitMatch && match[2] && /^(k|m|million|thousand)$/i.test(match[2]) ? match[2] : match[3];
  let value = Number(`${whole}${decimal}`);
  if (!Number.isFinite(value)) return null;
  const unit = unitCandidate?.toLowerCase();
  if (unit === 'k' || unit === 'thousand') value *= 1000;
  if (unit === 'm' || unit === 'million') value *= 1_000_000;
  return Math.round(value);
}

export function findPropertyMatch(text: string, properties: Property[]): Property | null {
  const normalized = text.toLowerCase();

  const codeMatch = normalized.match(/\bproperty\s+#?([a-z0-9-]+)\b/);
  if (codeMatch) {
    const code = codeMatch[1];
    const byCode = properties.find((p) => p.code.toLowerCase() === code);
    if (byCode) return byCode;
  }

  let best: { prop: Property; score: number } | null = null;
  for (const prop of properties) {
    let score = 0;
    const nameLower = prop.name.toLowerCase();
    const addressLower = prop.address.toLowerCase();
    const codeLower = prop.code.toLowerCase();

    if (normalized.includes(nameLower)) score += 100;
    if (codeLower && new RegExp(`\\b${codeLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(normalized)) {
      score += 80;
    }
    if (addressLower && normalized.includes(addressLower)) score += 70;

    const tokens = nameLower.split(/\s+/).filter((t) => t.length >= 3);
    const hitCount = tokens.filter((t) => normalized.includes(t)).length;
    if (tokens.length > 0 && hitCount > 0) {
      score += hitCount * 22;
      if (hitCount >= 2) score += 25;
    }

    if (score >= 40 && (!best || score > best.score)) {
      best = { prop, score };
    }
  }

  return best?.prop ?? null;
}

export interface LocalCommandResult {
  intent: string;
  toolName?: ProposedOperation['toolName'];
  reply: string;
  operation?: ProposedOperation;
}

function inferPropertyType(text: string): PropertyType {
  const lower = text.toLowerCase();
  if (lower.includes('villa')) return 'Villa';
  if (lower.includes('penthouse')) return 'Penthouse';
  if (lower.includes('duplex')) return 'Duplex';
  if (lower.includes('apartment') || lower.includes('loft') || lower.includes('flat') || lower.includes('condo')) {
    return 'Apartment';
  }
  if (lower.includes('retail') || lower.includes('office') || lower.includes('commercial') || lower.includes('shop')) {
    return 'Commercial';
  }
  if (lower.includes('land') || lower.includes('plot') || lower.includes('lot')) return 'Land';
  return 'House';
}

function cleanNameFromAddress(address: string): string {
  const trimmed = address.trim().replace(/[.,;]+$/, '');
  return trimmed
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function parseLocalBusinessCommand(
  input: string,
  properties: Property[],
  currency: CurrencyCode = 'USD',
  leads: Lead[] = []
): LocalCommandResult {
  const text = input.trim();
  const lower = text.toLowerCase();

  if (!text) {
    return {
      intent: 'empty',
      reply: 'Please enter a business update or question.',
    };
  }

  // 1. Business summary / revenue query -> get_business_summary
  if (/(business summary|executive summary|how much revenue|revenue.*month|monthly revenue|sales.*month|total revenue|overview)/i.test(lower)) {
    const stats = calculatePortfolioStats(properties, getMonthKey());
    const openLeads = leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost').length;
    return {
      intent: 'query_revenue',
      toolName: 'get_business_summary',
      reply: `Business summary: ${stats.totalProperties} properties (${stats.availableProperties} available, ${stats.reservedProperties} reserved, ${stats.soldProperties} sold). Total portfolio value is ${formatCurrency(stats.totalPortfolioValue, currency)}. Revenue this month is ${formatCurrency(stats.monthlyRevenue, currency)} across ${stats.soldThisMonthCount} closed ${stats.soldThisMonthCount === 1 ? 'sale' : 'sales'}, with ${formatCurrency(stats.outstandingReceivables, currency)} open receivables and ${openLeads} active leads.`,
    };
  }

  // 2. Search contacts / leads -> search_contacts
  if (/\b(show|list|find|search|who are)\b.*\b(leads?|contacts?|buyers?|sellers?|inquiries)\b/i.test(lower)) {
    if (leads.length === 0) {
      return {
        intent: 'query_contacts',
        toolName: 'search_contacts',
        reply: 'You currently have no leads or contacts recorded.',
      };
    }
    const matched = lower.includes('buyer')
      ? leads.filter((l) => l.contactType === 'Buyer')
      : lower.includes('seller')
        ? leads.filter((l) => l.contactType === 'Seller')
        : lower.includes('investor')
          ? leads.filter((l) => l.contactType === 'Investor')
          : leads;
    const lines = matched
      .slice(0, 8)
      .map((l) => `• ${l.name} (${l.contactType}) — ${l.stage}${l.propertyName ? ` · ${l.propertyName}` : ''}${l.budget > 0 ? ` · ${formatCurrency(l.budget, currency)}` : ''}`)
      .join('\n');
    return {
      intent: 'query_contacts',
      toolName: 'search_contacts',
      reply: `Found ${matched.length} ${matched.length === 1 ? 'contact' : 'contacts'}:\n${lines}`,
    };
  }

  // 3. Create lead -> create_lead
  if (/\b(add|create|new|log)\b.*\b(lead|inquiry|buyer|prospect|contact)\b/i.test(lower)) {
    const nameMatch = text.match(/\b(?:lead|inquiry|buyer|prospect|contact)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const propMatch = findPropertyMatch(text, properties);
    const budget = text.includes('$') ? parseDollarAmount(text) ?? 0 : 0;
    const leadName = nameMatch ? nameMatch[1].trim() : '';

    if (!leadName) {
      return {
        intent: 'create_lead_error',
        toolName: 'create_lead',
        reply: 'Please provide the contact name. Example: "Add lead Maya Patel for Harbor Loft"',
      };
    }

    return {
      intent: 'create_lead',
      toolName: 'create_lead',
      reply: `Ready to create a new lead for ${leadName}${propMatch ? ` interested in ${propMatch.name}` : ''}. Please confirm to save.`,
      operation: {
        type: 'create_lead',
        toolName: 'create_lead',
        leadName,
        leadEmail: emailMatch ? emailMatch[0] : '',
        contactType: lower.includes('investor') ? 'Investor' : lower.includes('seller') ? 'Seller' : 'Buyer',
        propertyId: propMatch?.id,
        propertyName: propMatch?.name,
        budget,
        notes: text,
        requiresConfirmation: true,
        confirmationReason: 'Adds a new contact to your leads pipeline.',
        summary: `Create lead: ${leadName}${propMatch ? ` · ${propMatch.name}` : ''}`,
      },
    };
  }

  // 4. List/show properties query with status, type, bedroom, location, and budget filters -> search_properties
  if (
    /(show me|list|find|what are|which|search)\b.*\b(propert(?:y|ies)|houses?|homes?|villas?|apartments?|lofts?|duplex(?:es)?|penthouses?|commercial|land)\b/i.test(
      lower
    ) ||
    /\b(available|sold|reserved)\s+(propert(?:y|ies)|houses?|homes?|villas?|apartments?|listings?)\b/i.test(lower)
  ) {
    let filterStatus: PropertyStatus | undefined;
    if (lower.includes('available')) filterStatus = 'Available';
    else if (lower.includes('reserved')) filterStatus = 'Reserved';
    else if (lower.includes('sold')) filterStatus = 'Sold';

    let filterType: PropertyType | undefined;
    if (/\bhouse(s)?\b/i.test(lower)) filterType = 'House';
    else if (/\bvilla(s)?\b/i.test(lower)) filterType = 'Villa';
    else if (/\b(apartment|loft|condo)(s)?\b/i.test(lower)) filterType = 'Apartment';
    else if (/\bduplex(es)?\b/i.test(lower)) filterType = 'Duplex';
    else if (/\bpenthouse(s)?\b/i.test(lower)) filterType = 'Penthouse';
    else if (/\bcommercial\b/i.test(lower)) filterType = 'Commercial';
    else if (/\bland\b/i.test(lower)) filterType = 'Land';

    const maxMatch = text.match(/(?:under|below|less\s+than|max(?:imum)?)\s*(\$?\s*[\d,]+(?:\.\d{1,2})?\s*(?:k|m|million|thousand)?)/i);
    const maxPrice = maxMatch ? parseDollarAmount(maxMatch[1]) : null;
    const minBedrooms = parseBedroomCount(text);

    const locMatch = text.match(/\bin\s+([a-zA-Z][a-zA-Z\s.-]{1,40})(?=\s+(?:under|below|for|with)\b|$|[.?])/i);
    const locTerm = locMatch ? locMatch[1].trim().toLowerCase() : '';

    const matched = properties.filter((p) => {
      if (filterStatus && p.status !== filterStatus) return false;
      if (filterType && p.propertyType !== filterType) return false;
      if (maxPrice !== null && p.price > maxPrice) return false;
      if (minBedrooms !== undefined && (p.bedrooms ?? 0) < minBedrooms) return false;
      if (locTerm && !`${p.name} ${p.address}`.toLowerCase().includes(locTerm)) return false;
      return true;
    });

    if (matched.length === 0) {
      return {
        intent: 'query_properties',
        toolName: 'search_properties',
        reply: `No ${filterStatus ? filterStatus.toLowerCase() + ' ' : ''}${filterType ? filterType.toLowerCase() + ' ' : ''}properties matched${maxPrice !== null ? ` under ${formatCurrency(maxPrice, currency)}` : ''}${locTerm ? ` in ${locMatch?.[1].trim()}` : ''}.`,
      };
    }

    const lines = matched
      .slice(0, 10)
      .map((p) => {
        const specs = [p.bedrooms ? `${p.bedrooms} BR` : '', p.bathrooms ? `${p.bathrooms} BA` : '']
          .filter(Boolean)
          .join(' / ');
        return `• ${p.name} (#${p.code}) — ${formatCurrency(p.price, currency)} · ${p.status}${specs ? ` · ${specs}` : ''} · ${p.address}`;
      })
      .join('\n');

    return {
      intent: 'query_properties',
      toolName: 'search_properties',
      reply: `Found ${matched.length} ${filterStatus ? filterStatus.toLowerCase() + ' ' : ''}${matched.length === 1 ? 'listing' : 'listings'}${maxPrice !== null ? ` under ${formatCurrency(maxPrice, currency)}` : ''}:\n${lines}`,
    };
  }

  // 5. Add a new property -> create_property
  if (/\b(add|create|new|list)\b.*\b(property|house|villa|apartment|loft|duplex|penthouse|commercial|land)\b/i.test(lower)) {
    const forMatch = text.match(/(?:for|priced\s+at|at)\s*(\$?\s*[\d,]+(?:\.\d{1,2})?\s*(?:k|m|million|thousand))/i)
      || text.match(/(?:for|priced\s+at)\s*(\$?\s*[\d,]+(?:\.\d{1,2})?\s*(?:k|m|million|thousand)?)/i);
    const dollarMatch = text.match(/\$\s*[\d,]+(?:\.\d{1,2})?\s*(?:k|m|million|thousand)?/i);
    const price = forMatch
      ? parseDollarAmount(forMatch[1])
      : dollarMatch
        ? parseDollarAmount(dollarMatch[0])
        : null;

    const addrMatch =
      text.match(/\b(?:at|in)\s+([^,.]+?)(?=\s+(?:for|priced|with|listing)\b|$|[.])/i);
    const address = addrMatch ? addrMatch[1].trim() : '';
    const bedrooms = parseBedroomCount(text);
    const propertyType = inferPropertyType(text);

    if (!address || price === null || price <= 0) {
      const missing: string[] = [];
      if (!address) missing.push('location / street address');
      if (price === null || price <= 0) missing.push('listing price');
      return {
        intent: 'add_property_error',
        toolName: 'create_property',
        reply: `To add this listing cleanly, please provide the ${missing.join(' and ')} (for example: "Add a new three-bedroom house in Kandy for 25 million"). You can also upload up to 10 property photos in My Properties right after saving.`,
      };
    }

    const baseLocation = cleanNameFromAddress(address);
    const name =
      bedrooms && !baseLocation.toLowerCase().includes(propertyType.toLowerCase())
        ? `${baseLocation} ${bedrooms}BR ${propertyType}`
        : baseLocation;

    return {
      intent: 'add_property',
      toolName: 'create_property',
      reply: `Ready to add "${name}" (${propertyType}${bedrooms ? `, ${bedrooms} bedrooms` : ''}) at ${address} listed for ${formatCurrency(price, currency)}. Please confirm to save—you can upload property photos directly from My Properties afterwards.`,
      operation: {
        type: 'add_property',
        toolName: 'create_property',
        propertyName: name,
        address,
        propertyType,
        bedrooms,
        price,
        status: 'Available',
        paymentStatus: 'Unpaid',
        paymentAmount: 0,
        requiresConfirmation: true,
        confirmationReason: 'Adding a new asset updates your portfolio value and active inventory.',
        summary: `Add ${name}${bedrooms ? ` (${bedrooms} BR)` : ''} · ${formatCurrency(price, currency)}`,
      },
    };
  }

  // 6. Delete property
  if (/\b(delete|remove)\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    if (!match) {
      return {
        intent: 'delete_not_found',
        reply: 'I could not match a property to delete. Please include the exact property name or code.',
      };
    }
    return {
      intent: 'delete_property',
      toolName: 'update_property_status',
      reply: `Deleting "${match.name}" (#${match.code}) is permanent. Please confirm before I remove it from your portfolio.`,
      operation: {
        type: 'delete_property',
        propertyId: match.id,
        propertyName: match.name,
        requiresConfirmation: true,
        confirmationReason: 'Destructive action: permanently deletes this property record.',
        summary: `Delete ${match.name} (#${match.code})`,
      },
    };
  }

  // 7. Sold update -> update_property_status + transaction
  if (/\bsold\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    if (!match) {
      return {
        intent: 'property_not_found',
        reply: 'I could not identify which property was sold. Please include its name or property code.',
      };
    }

    const price = parseDollarAmount(text) ?? match.price;
    const fullyPaid = /(full payment|fully paid|paid in full|cash received|payment received)/i.test(lower);
    const paymentStatus = fullyPaid
      ? 'Fully Paid'
      : match.paidAmount >= price
        ? 'Fully Paid'
        : match.paidAmount > 0
          ? 'Partial'
          : 'Unpaid';
    const paymentAmount = fullyPaid ? price : match.paidAmount;

    return {
      intent: 'mark_sold',
      toolName: 'update_property_status',
      reply: `Please confirm marking "${match.name}" as Sold at ${formatCurrency(price, currency)} with payment status ${paymentStatus}.`,
      operation: {
        type: 'mark_sold',
        toolName: 'update_property_status',
        propertyId: match.id,
        propertyName: match.name,
        price,
        status: 'Sold',
        paymentStatus,
        paymentAmount,
        transactionType: 'Sale',
        requiresConfirmation: true,
        confirmationReason: 'Financially significant action: records a property sale and ledger transaction.',
        summary: `Mark ${match.name} as Sold · ${formatCurrency(price, currency)} · ${paymentStatus}`,
      },
    };
  }

  // 8. Payment received -> record_payment
  if (/\b(paid|payment|received|deposit)\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    const amount = parseDollarAmount(text);

    if (!match) {
      return {
        intent: 'property_not_found',
        reply: 'I could not match the property for this payment. Mention the property name or code.',
      };
    }
    if (amount === null || amount <= 0) {
      return {
        intent: 'invalid_amount',
        reply: `Please specify a valid payment amount for ${match.name}.`,
      };
    }

    const clientMatch = text.match(/^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+paid\b/);
    const clientName = clientMatch ? clientMatch[1] : match.clientName;
    const newPaidTotal = match.paidAmount + amount;
    const newPaymentStatus = newPaidTotal >= match.price ? 'Fully Paid' : 'Partial';

    return {
      intent: 'record_payment',
      toolName: 'record_payment',
      reply: `Please confirm recording a payment of ${formatCurrency(amount, currency)} from ${clientName || 'client'} for "${match.name}". New total paid: ${formatCurrency(newPaidTotal, currency)} (${newPaymentStatus}).`,
      operation: {
        type: 'record_payment',
        toolName: 'record_payment',
        propertyId: match.id,
        propertyName: match.name,
        paymentAmount: amount,
        paymentStatus: newPaymentStatus,
        clientName: clientName || undefined,
        transactionType: lower.includes('deposit') ? 'Reservation Deposit' : 'Installment Payment',
        requiresConfirmation: true,
        confirmationReason: 'Financially significant action: records payment and adds a ledger transaction.',
        summary: `Record ${formatCurrency(amount, currency)} payment on ${match.name}`,
      },
    };
  }

  // 9. Update price -> update_property
  if (/\b(price|reprice|change.*to|set.*to|update.*to)\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    const price = parseDollarAmount(text);
    if (!match) {
      return {
        intent: 'property_not_found',
        reply: 'I could not find the property whose price you want to update.',
      };
    }
    if (price === null || price <= 0) {
      return {
        intent: 'invalid_amount',
        reply: `Please provide a valid new price for ${match.name}.`,
      };
    }

    return {
      intent: 'update_price',
      toolName: 'update_property',
      reply: `Please confirm changing the price of "${match.name}" from ${formatCurrency(match.price, currency)} to ${formatCurrency(price, currency)}.`,
      operation: {
        type: 'update_price',
        toolName: 'update_property',
        propertyId: match.id,
        propertyName: match.name,
        price,
        requiresConfirmation: true,
        confirmationReason: 'Financially significant action: updates listing valuation.',
        summary: `Update ${match.name} price: ${formatCurrency(match.price, currency)} → ${formatCurrency(price, currency)}`,
      },
    };
  }

  // 10. Reserve or Available status update -> update_property_status
  if (/\breserv(e|ed)\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    if (!match) {
      return {
        intent: 'property_not_found',
        reply: 'I could not find that property to mark as reserved. Include the property name or code.',
      };
    }
    return {
      intent: 'mark_reserved',
      toolName: 'update_property_status',
      reply: `"${match.name}" (#${match.code}) is ready to be marked as Reserved.`,
      operation: {
        type: 'mark_reserved',
        toolName: 'update_property_status',
        propertyId: match.id,
        propertyName: match.name,
        status: 'Reserved',
        requiresConfirmation: false,
        summary: `Mark ${match.name} as Reserved`,
      },
    };
  }

  if (/\bavailable\b/i.test(lower)) {
    const match = findPropertyMatch(text, properties);
    if (!match) {
      return {
        intent: 'property_not_found',
        reply: 'I could not find that property to mark as available.',
      };
    }
    return {
      intent: 'mark_available',
      toolName: 'update_property_status',
      reply: `"${match.name}" (#${match.code}) is ready to be marked as Available.`,
      operation: {
        type: 'mark_available',
        toolName: 'update_property_status',
        propertyId: match.id,
        propertyName: match.name,
        status: 'Available',
        requiresConfirmation: false,
        summary: `Mark ${match.name} as Available`,
      },
    };
  }

  return {
    intent: 'unrecognized',
    reply:
      'I could not map that instruction to a safe action. Try:\n• "Oak Street house sold for $450,000. Full payment received."\n• "Add a new property at 25 Lake Road for $200,000."\n• "Add lead Maya Patel for Harbor Loft"\n• "Show me all leads"\n• "Show me my business summary"',
  };
}
