import type {
  ConsultationBooking,
  FinancialTransaction,
  Lead,
  Property,
  PropertyStatus,
  PropertyType,
  ProposedOperation,
} from '../src/types/domain.ts';

export type ServerReadToolName =
  | 'search_properties'
  | 'get_property_details'
  | 'check_property_availability'
  | 'search_leads'
  | 'get_sales_records'
  | 'get_payment_information'
  | 'search_consultations'
  | 'get_business_summary';

export interface AiToolContext {
  uid: string;
  orgId: string;
  isAdmin: boolean;
  currency: string;
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  consultations?: ConsultationBooking[];
  now?: Date;
}

export interface AiToolExecutionResult {
  ok: boolean;
  toolName: ServerReadToolName;
  source: 'verified_database';
  recordCount: number;
  summary: string;
  data: Record<string, unknown>;
  error?: string;
}

export interface GroundingMetadata {
  sourceLabel: 'verified_database' | 'user_provided' | 'suggestion';
  toolUsed: ServerReadToolName | null;
  verifiedRecordCount: number;
  unverifiedClaimsStripped: boolean;
  warnings: string[];
  hasMutationsPendingConfirmation: boolean;
}

function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMoney(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${currency} ${safe.toLocaleString('en-US')}`;
}

function parseNumericBudget(text: string): number | null {
  const match =
    text.match(/(?:under|below|less\s+than|max(?:imum)?|budget(?:\s+of)?)\s*(\$?\s*[\d,]+(?:\.\d{1,2})?\s*(?:k|m|million|thousand)?)/i) ||
    text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)\s*(k|m|million|thousand)?/i);
  if (!match) return null;

  const raw = (match[1] || match[0]).replace(/\$/g, '').trim();
  const inner = raw.match(/([\d,]+(?:\.\d{1,2})?)\s*(k|m|million|thousand)?/i);
  if (!inner) return null;

  let value = Number(inner[1].replace(/,/g, ''));
  if (!Number.isFinite(value) || value <= 0) return null;
  const suffix = (inner[2] || match[2] || '').toLowerCase();
  if (suffix === 'k' || suffix === 'thousand') value *= 1_000;
  if (suffix === 'm' || suffix === 'million') value *= 1_000_000;
  return Math.round(value);
}

function parseBedrooms(text: string): number | undefined {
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
    const n = Number(numMatch[1]);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  const wordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight)\s*-?\s*(?:bed(?:room)?s?|br)\b/i);
  return wordMatch ? wordMap[wordMatch[1].toLowerCase()] : undefined;
}

/**
 * Filter tenant records strictly by verified authenticated UID/orgId.
 * Never trusts model-supplied or mismatched ownerIds for non-admins.
 */
export function scopeContextToTenant(ctx: AiToolContext): {
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  consultations: ConsultationBooking[];
} {
  const matchesOwner = (ownerId?: string) => {
    if (ctx.isAdmin) {
      return !ctx.orgId || !ownerId || ownerId === ctx.orgId;
    }
    return ownerId === ctx.uid;
  };

  return {
    properties: (ctx.properties || []).filter((p) => matchesOwner(p.ownerId)),
    leads: (ctx.leads || []).filter((l) => matchesOwner(l.ownerId)),
    transactions: (ctx.transactions || []).filter((t) => matchesOwner(t.ownerId)),
    consultations: (ctx.consultations || []).filter((c) => matchesOwner(c.orgId)),
  };
}

export function findAuthorizedProperty(
  properties: Property[],
  query: string
): Property | undefined {
  const needle = query.trim().toLowerCase();
  if (!needle) return undefined;

  const byId = properties.find((p) => p.id.toLowerCase() === needle);
  if (byId) return byId;

  const byCode = properties.find(
    (p) => p.code && (p.code.toLowerCase() === needle || needle.includes(`#${p.code.toLowerCase()}`))
  );
  if (byCode) return byCode;

  const exactName = properties.find((p) => p.name.toLowerCase() === needle);
  if (exactName) return exactName;

  const contains = properties.filter(
    (p) =>
      p.name.toLowerCase().includes(needle) ||
      p.address.toLowerCase().includes(needle) ||
      needle.includes(p.name.toLowerCase())
  );
  if (contains.length === 1) return contains[0];

  // Token overlap fallback requiring strong specificity
  let best: { prop: Property; score: number } | null = null;
  for (const p of properties) {
    const tokens = p.name
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const hits = tokens.filter((t) => needle.includes(t)).length;
    if (hits >= 2 || (tokens.length === 1 && hits === 1)) {
      const score = hits * 10;
      if (!best || score > best.score) best = { prop: p, score };
    }
  }
  return best?.prop;
}

export interface DetectedReadTool {
  toolName: ServerReadToolName;
  args: Record<string, unknown>;
}

/**
 * Determine which authoritative read tool to run before sending context to the LLM.
 */
export function detectReadToolCall(
  message: string,
  properties: Property[]
): DetectedReadTool | null {
  const text = message.trim();
  const lower = text.toLowerCase();

  if (/\b(business summary|executive summary|overview|total revenue|portfolio value|how is my business|kpi|metrics)\b/i.test(lower)) {
    return { toolName: 'get_business_summary', args: {} };
  }

  if (/\b(payment|paid|balance|receivable|outstanding|deposit|installment|collected)\b/i.test(lower) && !/\b(add|record|log)\b/i.test(lower)) {
    const matched = findAuthorizedProperty(properties, text);
    return {
      toolName: 'get_payment_information',
      args: matched ? { propertyId: matched.id, query: matched.name } : { query: text },
    };
  }

  if (/\b(sales?|sold\s+this\s+month|closed\s+deals?|revenue)\b/i.test(lower) && !/\b(mark|update|set)\b/i.test(lower) && !/\bhouse\s+sold\b/i.test(lower)) {
    return {
      toolName: 'get_sales_records',
      args: { currentMonthOnly: /\b(this month|current month|monthly)\b/i.test(lower) },
    };
  }

  if (/\b(consultations?|appointments?|meetings?|bookings?)\b/i.test(lower)) {
    return { toolName: 'search_consultations', args: {} };
  }

  if (/\b(leads?|buyers?|sellers?|contacts?|inquiries|prospects?)\b/i.test(lower) && !/\b(add|create|new)\b/i.test(lower)) {
    const contactType = lower.includes('buyer')
      ? 'Buyer'
      : lower.includes('seller')
        ? 'Seller'
        : lower.includes('investor')
          ? 'Investor'
          : undefined;
    return { toolName: 'search_leads', args: { contactType } };
  }

  if (/\b(available|availability|is .+ sold|is .+ reserved|still on the market|status of)\b/i.test(lower)) {
    const matched = findAuthorizedProperty(properties, text);
    if (matched) {
      return { toolName: 'check_property_availability', args: { propertyId: matched.id } };
    }
  }

  if (/\b(details?|tell me about|how much is|what is the price of|info on|describe|specs?)\b/i.test(lower)) {
    const matched = findAuthorizedProperty(properties, text);
    return {
      toolName: 'get_property_details',
      args: matched ? { propertyId: matched.id, query: matched.name } : { query: text },
    };
  }

  if (/\b(show|list|find|search|which|what|all)\b.*\b(propert(?:y|ies)|houses?|homes?|villas?|apartments?|lofts?|duplex(?:es)?|penthouses?|commercial|land|listings?)\b/i.test(lower)) {
    let status: PropertyStatus | undefined;
    if (/\bavailable\b/i.test(lower)) status = 'Available';
    else if (/\breserved\b/i.test(lower)) status = 'Reserved';
    else if (/\bsold\b/i.test(lower)) status = 'Sold';

    let propertyType: PropertyType | undefined;
    if (/\bhouse(s)?\b/i.test(lower)) propertyType = 'House';
    else if (/\bvilla(s)?\b/i.test(lower)) propertyType = 'Villa';
    else if (/\b(apartment|loft|condo)(s)?\b/i.test(lower)) propertyType = 'Apartment';
    else if (/\bduplex(es)?\b/i.test(lower)) propertyType = 'Duplex';
    else if (/\bpenthouse(s)?\b/i.test(lower)) propertyType = 'Penthouse';
    else if (/\bcommercial\b/i.test(lower)) propertyType = 'Commercial';
    else if (/\bland\b/i.test(lower)) propertyType = 'Land';

    const maxPrice = parseNumericBudget(text);
    const minBedrooms = parseBedrooms(text);
    const locMatch = text.match(/\bin\s+([a-zA-Z][a-zA-Z\s.-]{1,40})(?=\s+(?:under|below|for|with)\b|$|[.?])/i);

    return {
      toolName: 'search_properties',
      args: {
        status,
        propertyType,
        maxPrice: maxPrice ?? undefined,
        minBedrooms,
        location: locMatch ? locMatch[1].trim() : undefined,
      },
    };
  }

  return null;
}

/**
 * Execute an authorized read-only tool strictly scoped to the verified tenant context.
 */
export function executeAuthorizedAiTool(
  toolName: ServerReadToolName,
  args: Record<string, unknown>,
  rawCtx: AiToolContext
): AiToolExecutionResult {
  const scoped = scopeContextToTenant(rawCtx);
  const currency = rawCtx.currency || 'USD';
  const curMonth = monthKey(rawCtx.now);

  try {
    if (toolName === 'search_properties') {
      const status = typeof args.status === 'string' ? args.status : undefined;
      const propertyType = typeof args.propertyType === 'string' ? args.propertyType : undefined;
      const maxPrice = typeof args.maxPrice === 'number' && Number.isFinite(args.maxPrice) ? args.maxPrice : undefined;
      const minPrice = typeof args.minPrice === 'number' && Number.isFinite(args.minPrice) ? args.minPrice : undefined;
      const minBedrooms = typeof args.minBedrooms === 'number' && Number.isFinite(args.minBedrooms) ? args.minBedrooms : undefined;
      const location = typeof args.location === 'string' ? args.location.trim().toLowerCase() : '';

      const matches = scoped.properties.filter((p) => {
        if (status && p.status !== status) return false;
        if (propertyType && p.propertyType !== propertyType) return false;
        if (maxPrice !== undefined && p.price > maxPrice) return false;
        if (minPrice !== undefined && p.price < minPrice) return false;
        if (minBedrooms !== undefined && (p.bedrooms ?? 0) < minBedrooms) return false;
        if (location && !`${p.name} ${p.address}`.toLowerCase().includes(location)) return false;
        return true;
      });

      const items = matches.slice(0, 25).map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        type: p.propertyType,
        price: p.price,
        paidAmount: p.paidAmount,
        balance: Math.max(0, p.price - p.paidAmount),
        status: p.status,
        paymentStatus: p.paymentStatus,
        bedrooms: p.bedrooms ?? null,
        bathrooms: p.bathrooms ?? null,
      }));

      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: matches.length,
        summary:
          matches.length === 0
            ? 'No matching properties found in your verified portfolio.'
            : `Found ${matches.length} verified ${matches.length === 1 ? 'property' : 'properties'}.`,
        data: { properties: items, totalMatched: matches.length },
      };
    }

    if (toolName === 'get_property_details' || toolName === 'check_property_availability') {
      const propId = typeof args.propertyId === 'string' ? args.propertyId : '';
      const query = typeof args.query === 'string' ? args.query : '';
      const matched =
        (propId ? scoped.properties.find((p) => p.id === propId) : undefined) ||
        (query ? findAuthorizedProperty(scoped.properties, query) : undefined);

      if (!matched) {
        return {
          ok: true,
          toolName,
          source: 'verified_database',
          recordCount: 0,
          summary: 'No matching property was found in your verified database records.',
          data: { found: false, property: null },
        };
      }

      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: 1,
        summary: `${matched.name} (#${matched.code}) is ${matched.status} at ${formatMoney(matched.price, currency)} (paid: ${formatMoney(matched.paidAmount, currency)}, balance: ${formatMoney(Math.max(0, matched.price - matched.paidAmount), currency)}).`,
        data: {
          found: true,
          property: {
            id: matched.id,
            code: matched.code,
            name: matched.name,
            address: matched.address,
            type: matched.propertyType,
            status: matched.status,
            available: matched.status === 'Available',
            price: matched.price,
            paidAmount: matched.paidAmount,
            outstandingBalance: Math.max(0, matched.price - matched.paidAmount),
            paymentStatus: matched.paymentStatus,
            bedrooms: matched.bedrooms ?? null,
            bathrooms: matched.bathrooms ?? null,
            landSize: matched.landSize ?? null,
            floorArea: matched.floorArea ?? null,
            amenities: matched.amenities ?? [],
            features: matched.features ?? [],
            clientName: matched.clientName || null,
            description: matched.description || null,
            soldMonth: matched.soldMonth || null,
          },
        },
      };
    }

    if (toolName === 'search_leads') {
      const contactType = typeof args.contactType === 'string' ? args.contactType : undefined;
      const stage = typeof args.stage === 'string' ? args.stage : undefined;
      const matches = scoped.leads.filter((l) => {
        if (contactType && l.contactType !== contactType) return false;
        if (stage && l.stage !== stage) return false;
        return true;
      });
      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: matches.length,
        summary:
          matches.length === 0
            ? 'No matching leads found in your verified records.'
            : `Found ${matches.length} verified ${matches.length === 1 ? 'lead' : 'leads'}.`,
        data: {
          leads: matches.slice(0, 25).map((l) => ({
            id: l.id,
            name: l.name,
            contactType: l.contactType,
            stage: l.stage,
            source: l.source,
            propertyName: l.propertyName,
            budget: l.budget,
            assignedTo: l.assignedTo || null,
          })),
          totalMatched: matches.length,
        },
      };
    }

    if (toolName === 'get_sales_records') {
      const currentMonthOnly = Boolean(args.currentMonthOnly);
      const soldProps = scoped.properties.filter(
        (p) => p.status === 'Sold' && (!currentMonthOnly || p.soldMonth === curMonth)
      );
      const completedSalesTx = scoped.transactions.filter(
        (t) =>
          t.status === 'Completed' &&
          t.type === 'Sale' &&
          (!currentMonthOnly || (t.occurredAt || '').startsWith(curMonth))
      );
      const contractValue = soldProps.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
      const collectedFromSold = soldProps.reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0);
      const ledgerSalesCollected = completedSalesTx.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: soldProps.length + completedSalesTx.length,
        summary: `${soldProps.length} sold ${soldProps.length === 1 ? 'property' : 'properties'}${currentMonthOnly ? ` in ${curMonth}` : ''} with contract value ${formatMoney(contractValue, currency)} and collected payments ${formatMoney(ledgerSalesCollected > 0 ? ledgerSalesCollected : collectedFromSold, currency)}.`,
        data: {
          month: currentMonthOnly ? curMonth : 'all_time',
          soldPropertyCount: soldProps.length,
          soldContractValue: contractValue,
          collectedPayments: ledgerSalesCollected > 0 ? ledgerSalesCollected : collectedFromSold,
          outstandingOnSold: Math.max(0, contractValue - collectedFromSold),
          soldProperties: soldProps.slice(0, 20).map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            price: p.price,
            paidAmount: p.paidAmount,
            paymentStatus: p.paymentStatus,
            soldMonth: p.soldMonth,
          })),
          saleTransactions: completedSalesTx.slice(0, 20).map((t) => ({
            id: t.id,
            propertyName: t.propertyName,
            amount: t.amount,
            partyName: t.partyName,
            occurredAt: t.occurredAt,
          })),
        },
      };
    }

    if (toolName === 'get_payment_information') {
      const propId = typeof args.propertyId === 'string' ? args.propertyId : '';
      const target = propId ? scoped.properties.find((p) => p.id === propId) : undefined;
      if (target) {
        const propTx = scoped.transactions.filter((t) => t.propertyId === target.id);
        return {
          ok: true,
          toolName,
          source: 'verified_database',
          recordCount: 1 + propTx.length,
          summary: `${target.name}: paid ${formatMoney(target.paidAmount, currency)} of ${formatMoney(target.price, currency)} (${target.paymentStatus}). Outstanding balance: ${formatMoney(Math.max(0, target.price - target.paidAmount), currency)}.`,
          data: {
            propertyId: target.id,
            propertyName: target.name,
            listingPrice: target.price,
            paidAmount: target.paidAmount,
            outstandingBalance: Math.max(0, target.price - target.paidAmount),
            paymentStatus: target.paymentStatus,
            transactions: propTx.slice(0, 15).map((t) => ({
              id: t.id,
              type: t.type,
              amount: t.amount,
              status: t.status,
              occurredAt: t.occurredAt,
            })),
          },
        };
      }

      const totalPaid = scoped.properties.reduce((s, p) => s + Math.max(0, Number(p.paidAmount) || 0), 0);
      const totalOutstanding = scoped.properties
        .filter((p) => p.status !== 'Available' || p.paidAmount > 0)
        .reduce((s, p) => s + Math.max(0, (Number(p.price) || 0) - (Number(p.paidAmount) || 0)), 0);
      const completedLedger = scoped.transactions
        .filter(
          (t) =>
            t.status === 'Completed' &&
            (t.type === 'Sale' || t.type === 'Reservation Deposit' || t.type === 'Installment Payment')
        )
        .reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0);

      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: scoped.properties.length,
        summary: `Total collected payments: ${formatMoney(completedLedger > 0 ? completedLedger : totalPaid, currency)}. Outstanding receivables across active/sold commitments: ${formatMoney(totalOutstanding, currency)}.`,
        data: {
          collectedPayments: completedLedger > 0 ? completedLedger : totalPaid,
          propertyPaidSum: totalPaid,
          outstandingReceivables: totalOutstanding,
          transactionCount: scoped.transactions.length,
        },
      };
    }

    if (toolName === 'search_consultations') {
      return {
        ok: true,
        toolName,
        source: 'verified_database',
        recordCount: scoped.consultations.length,
        summary:
          scoped.consultations.length === 0
            ? 'No consultations found in your verified records.'
            : `Found ${scoped.consultations.length} consultation bookings.`,
        data: {
          consultations: scoped.consultations.slice(0, 15).map((c) => ({
            id: c.id,
            category: c.category,
            status: c.status,
            date: c.date,
            timeSlot: c.timeSlot,
          })),
        },
      };
    }

    // get_business_summary
    const availableCount = scoped.properties.filter((p) => p.status === 'Available').length;
    const reservedCount = scoped.properties.filter((p) => p.status === 'Reserved').length;
    const soldProps = scoped.properties.filter((p) => p.status === 'Sold');
    const soldThisMonth = soldProps.filter((p) => p.soldMonth === curMonth);
    const totalPortfolioValue = scoped.properties.reduce((s, p) => s + Math.max(0, Number(p.price) || 0), 0);
    const soldContractValue = soldProps.reduce((s, p) => s + Math.max(0, Number(p.price) || 0), 0);
    const monthlyContractValue = soldThisMonth.reduce((s, p) => s + Math.max(0, Number(p.price) || 0), 0);
    const collectedPayments = scoped.properties.reduce((s, p) => s + Math.max(0, Number(p.paidAmount) || 0), 0);
    const outstandingReceivables = scoped.properties
      .filter((p) => p.status !== 'Available' || p.paidAmount > 0)
      .reduce((s, p) => s + Math.max(0, (Number(p.price) || 0) - (Number(p.paidAmount) || 0)), 0);
    const openLeads = scoped.leads.filter((l) => l.stage !== 'Won' && l.stage !== 'Lost').length;

    return {
      ok: true,
      toolName: 'get_business_summary',
      source: 'verified_database',
      recordCount: scoped.properties.length + scoped.leads.length,
      summary: `${scoped.properties.length} properties (${availableCount} available, ${reservedCount} reserved, ${soldProps.length} sold). Portfolio value: ${formatMoney(totalPortfolioValue, currency)}. Sold contract value this month: ${formatMoney(monthlyContractValue, currency)}. Collected payments: ${formatMoney(collectedPayments, currency)}. Open receivables: ${formatMoney(outstandingReceivables, currency)}. Active leads: ${openLeads}.`,
      data: {
        currentMonth: curMonth,
        totalProperties: scoped.properties.length,
        availableProperties: availableCount,
        reservedProperties: reservedCount,
        soldProperties: soldProps.length,
        soldThisMonthCount: soldThisMonth.length,
        soldThisMonthContractValue: monthlyContractValue,
        totalSoldContractValue: soldContractValue,
        totalPortfolioValue,
        collectedPayments,
        outstandingReceivables,
        activeLeads: openLeads,
        totalLeads: scoped.leads.length,
      },
    };
  } catch (err) {
    return {
      ok: false,
      toolName,
      source: 'verified_database',
      recordCount: 0,
      summary: 'Database lookup failed.',
      data: {},
      error: err instanceof Error ? err.message : 'Tool execution error',
    };
  }
}

const PREMATURE_SAVE_PATTERNS = [
  /\b(?:i have|i've|successfully)\s+(?:updated|saved|deleted|added|created|recorded|marked)\b/i,
  /\bhas been\s+(?:updated|saved|deleted|added|created|recorded|marked)\b/i,
];

/**
 * Post-response grounding check:
 * - Prevents premature claims that a mutation was already saved before user confirmation.
 * - Flags/blocks responses referencing unknown property records when a detail/availability tool returned 0 rows.
 * - Never lets unverified fallback prose claim database facts contradicted by verified tool results.
 */
export function verifyAndGroundAiResponse(params: {
  reply: string;
  intent: string;
  operation?: ProposedOperation;
  toolResult: AiToolExecutionResult | null;
  scopedProperties: Property[];
  isStructuredJson: boolean;
}): { reply: string; grounding: GroundingMetadata } {
  const warnings: string[] = [];
  let safeReply = params.reply.trim();
  let unverifiedClaimsStripped = false;

  // 1. If a read tool explicitly looked up a property and found 0 matches, do NOT let the LLM hallucinate details!
  if (
    params.toolResult &&
    (params.toolResult.toolName === 'get_property_details' ||
      params.toolResult.toolName === 'check_property_availability') &&
    params.toolResult.recordCount === 0
  ) {
    safeReply =
      'I could not find that property in your verified database records. Please verify the exact property name or code in My Properties.';
    unverifiedClaimsStripped = true;
    warnings.push('No matching property record found in verified database.');
    return {
      reply: safeReply,
      grounding: {
        sourceLabel: 'verified_database',
        toolUsed: params.toolResult.toolName,
        verifiedRecordCount: 0,
        unverifiedClaimsStripped,
        warnings,
        hasMutationsPendingConfirmation: false,
      },
    };
  }

  // 2. If search_properties returned 0 matches and model returned unstructured prose claiming prices/listings, replace safely.
  if (
    params.toolResult &&
    params.toolResult.toolName === 'search_properties' &&
    params.toolResult.recordCount === 0 &&
    !params.isStructuredJson
  ) {
    safeReply =
      'No properties matched your search criteria in your verified database records.';
    unverifiedClaimsStripped = true;
    warnings.push('Unstructured response replaced with verified zero-match result.');
  }

  // 3. Prevent claiming a database mutation already succeeded before confirmation
  if (params.operation?.requiresConfirmation) {
    const claimedSaved = PREMATURE_SAVE_PATTERNS.some((re) => re.test(safeReply));
    if (claimedSaved) {
      safeReply = `Pending your confirmation (nothing has been saved yet): ${params.operation.summary}. Click "Confirm & update" to apply this change.`;
      unverifiedClaimsStripped = true;
      warnings.push('Premature mutation confirmation language corrected.');
    }
  }

  // 4. Reject unverified plain-text replies that mention specific prices when the portfolio is empty
  if (
    !params.isStructuredJson &&
    params.scopedProperties.length === 0 &&
    /\$\s*[\d,]+/.test(safeReply) &&
    !params.operation
  ) {
    safeReply =
      'Your verified portfolio currently has 0 properties, so I cannot provide listing prices or property figures yet.';
    unverifiedClaimsStripped = true;
    warnings.push('Removed unverified price claims for empty portfolio.');
  }

  const sourceLabel: GroundingMetadata['sourceLabel'] = params.operation
    ? 'user_provided'
    : params.toolResult && params.toolResult.ok
      ? 'verified_database'
      : 'suggestion';

  return {
    reply: safeReply,
    grounding: {
      sourceLabel,
      toolUsed: params.toolResult?.toolName ?? null,
      verifiedRecordCount: params.toolResult?.recordCount ?? 0,
      unverifiedClaimsStripped,
      warnings,
      hasMutationsPendingConfirmation: Boolean(params.operation?.requiresConfirmation),
    },
  };
}
