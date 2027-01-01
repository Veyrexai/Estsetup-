import { createSeedProperties, createDefaultOrganization, createDefaultWebsiteBot } from '../src/data/seedData.ts';
import type { PublicPropertyListing, PublicWidgetSnapshot } from '../src/types/domain.ts';

export interface WidgetLeadSubmission {
  id: string;
  widgetId: string;
  name: string;
  email: string;
  phone: string;
  propertyId: string;
  propertyName: string;
  preferredDate: string;
  message: string;
  origin: string;
  createdAt: string;
}

const widgetSnapshots = new Map<string, PublicWidgetSnapshot>();
const widgetOwners = new Map<string, string>();
const widgetLeads = new Map<string, WidgetLeadSubmission[]>();
const processedIdempotencyKeys = new Map<string, { timestamp: number; response: unknown }>();

// Seed default public widget snapshot for live preview out of the box (strictly public-safe fields only!)
function initDemoWidget(): void {
  const org = createDefaultOrganization('demo-tenant');
  const bot = createDefaultWebsiteBot('demo-tenant');
  const publicListings: PublicPropertyListing[] = createSeedProperties('demo-tenant')
    .filter((p) => p.status === 'Available' || p.status === 'Reserved')
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      address: p.address,
      propertyType: p.propertyType,
      price: p.price,
      status: p.status,
      description: p.description,
      imageUrl: p.imageUrl,
    }));

  widgetSnapshots.set(bot.widgetId, {
    widgetId: bot.widgetId,
    botName: bot.botName,
    welcomeMessage: bot.welcomeMessage,
    brandColor: bot.brandColor,
    businessSummary: bot.businessSummary,
    businessName: org.businessName,
    currency: org.currency,
    faqs: bot.faqs,
    allowedDomains: bot.allowedDomains,
    enabled: bot.enabled,
    collectPhone: bot.collectPhone,
    bookingEnabled: bot.bookingEnabled,
    publicListings,
    updatedAt: new Date().toISOString(),
  });
}

initDemoWidget();

export function registerWidgetSnapshot(
  snapshot: PublicWidgetSnapshot,
  ownerUid?: string | null
): { ok: boolean; error?: string } {
  const existingOwner = widgetOwners.get(snapshot.widgetId);
  if (existingOwner) {
    if (!ownerUid || existingOwner !== ownerUid) {
      return { ok: false, error: 'You do not have permission to update this widget.' };
    }
  } else if (ownerUid) {
    widgetOwners.set(snapshot.widgetId, ownerUid);
  }

  // Enforce strict public projection: never retain Sold records or private fields
  const sanitized: PublicWidgetSnapshot = {
    widgetId: snapshot.widgetId,
    botName: snapshot.botName.slice(0, 80),
    welcomeMessage: snapshot.welcomeMessage.slice(0, 500),
    brandColor: /^#[0-9a-fA-F]{6}$/.test(snapshot.brandColor) ? snapshot.brandColor : '#111318',
    businessSummary: snapshot.businessSummary.slice(0, 1200),
    businessName: snapshot.businessName.slice(0, 120),
    currency: snapshot.currency,
    faqs: snapshot.faqs.slice(0, 20),
    allowedDomains: snapshot.allowedDomains.slice(0, 15).map((d) => normalizeDomain(d)).filter(Boolean),
    enabled: Boolean(snapshot.enabled),
    collectPhone: Boolean(snapshot.collectPhone),
    bookingEnabled: Boolean(snapshot.bookingEnabled),
    publicListings: snapshot.publicListings
      .filter((p) => p.status === 'Available' || p.status === 'Reserved')
      .slice(0, 60)
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        propertyType: p.propertyType,
        price: Math.max(0, Number(p.price)),
        status: p.status,
        description: p.description.slice(0, 600),
        imageUrl: p.imageUrl,
      })),
    updatedAt: new Date().toISOString(),
  };
  widgetSnapshots.set(sanitized.widgetId, sanitized);
  return { ok: true };
}

export function getWidgetOwner(widgetId: string): string | null {
  return widgetOwners.get(widgetId) ?? null;
}

export function getWidgetSnapshot(widgetId: string): PublicWidgetSnapshot | null {
  return widgetSnapshots.get(widgetId) ?? null;
}

export function normalizeDomain(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    return url.hostname;
  } catch {
    return trimmed.replace(/^https?:\/\//, '').split('/')[0].split(':')[0];
  }
}

export function isDomainAllowed(allowedDomains: string[], originOrReferer: string | undefined, serverHost?: string): boolean {
  // Always allow same-host preview / local dev
  if (!originOrReferer) return true;
  const reqHost = normalizeDomain(originOrReferer);
  if (!reqHost) return true;
  if (reqHost === 'localhost' || reqHost === '127.0.0.1') return true;
  if (serverHost && reqHost === normalizeDomain(serverHost)) return true;
  if (reqHost.endsWith('.run.app')) return true;
  if (allowedDomains.length === 0) return true;

  return allowedDomains.some((entry) => {
    const rule = normalizeDomain(entry);
    if (!rule) return false;
    if (rule.startsWith('*.')) {
      const suffix = rule.slice(2);
      return reqHost === suffix || reqHost.endsWith(`.${suffix}`);
    }
    return reqHost === rule || reqHost === `www.${rule}` || `www.${reqHost}` === rule;
  });
}

export function addWidgetLead(lead: WidgetLeadSubmission): void {
  const list = widgetLeads.get(lead.widgetId) ?? [];
  list.unshift(lead);
  if (list.length > 100) list.length = 100;
  widgetLeads.set(lead.widgetId, list);
}

export function getWidgetLeads(widgetId: string): WidgetLeadSubmission[] {
  return widgetLeads.get(widgetId) ?? [];
}

export function buildPublicWidgetLocalReply(
  widget: PublicWidgetSnapshot,
  message: string
): { reply: string; suggestLeadCapture: boolean; matchedPropertyIds: string[] } {
  const lower = message.toLowerCase();

  // Block attempts to probe private / administrative info
  if (
    /(revenue|profit|owner email|client list|internal|admin|delete|paid amount|bank|password|api key)/i.test(lower)
  ) {
    return {
      reply:
        'I can only assist with publicly listed properties, viewing requests, and general inquiries. I cannot access private financial or account records. Would you like an agent to follow up with you?',
      suggestLeadCapture: true,
      matchedPropertyIds: [],
    };
  }

  // Match FAQ
  for (const faq of widget.faqs) {
    const words = faq.question
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4);
    const hits = words.filter((w) => lower.includes(w));
    if (hits.length >= 2) {
      return {
        reply: faq.answer,
        suggestLeadCapture: /(viewing|tour|book|visit|contact|price|financing)/i.test(lower),
        matchedPropertyIds: [],
      };
    }
  }

  // Filter listings
  if (/(available|list|homes|houses|villa|apartment|loft|price|bedroom|under|buy|show|property|properties)/i.test(lower)) {
    const budgetMatch = lower.match(/under\s*\$?\s*([\d,]+)\s*(k|m)?/i);
    let maxPrice = Infinity;
    if (budgetMatch) {
      maxPrice = Number(budgetMatch[1].replace(/,/g, ''));
      if (budgetMatch[2]?.toLowerCase() === 'k') maxPrice *= 1000;
      if (budgetMatch[2]?.toLowerCase() === 'm') maxPrice *= 1_000_000;
    }

    const matches = widget.publicListings.filter((p) => {
      if (p.price > maxPrice) return false;
      if (lower.includes('villa') && p.propertyType !== 'Villa') return false;
      if ((lower.includes('loft') || lower.includes('apartment')) && p.propertyType !== 'Apartment') return false;
      if (lower.includes('house') && p.propertyType !== 'House') return false;
      return true;
    });

    if (matches.length === 0) {
      return {
        reply: `We don't have an exact match right now${maxPrice < Infinity ? ' under that budget' : ''}. Share your details below and our team can notify you as soon as matching listings open up.`,
        suggestLeadCapture: true,
        matchedPropertyIds: [],
      };
    }

    const formatted = matches
      .slice(0, 4)
      .map(
        (p) =>
          `• ${p.name} (${p.propertyType}) — $${p.price.toLocaleString()} · ${p.status} · ${p.address}`
      )
      .join('\n');
    return {
      reply: `Here are the matching public listings from ${widget.businessName}:\n${formatted}\n\nWould you like to schedule a viewing?`,
      suggestLeadCapture: true,
      matchedPropertyIds: matches.slice(0, 4).map((p) => p.id),
    };
  }

  if (/(viewing|tour|visit|book|appointment|schedule|call|agent|contact)/i.test(lower)) {
    return {
      reply:
        'I would be happy to arrange a private viewing or agent callback. Please use the inquiry form below to share your name, email, and preferred date.',
      suggestLeadCapture: true,
      matchedPropertyIds: [],
    };
  }

  return {
    reply: `Welcome to ${widget.businessName}. I can help you browse available properties, answer common questions, or request a viewing appointment. Try asking "What properties are available?" or "Schedule a viewing."`,
    suggestLeadCapture: false,
    matchedPropertyIds: [],
  };
}

export function checkIdempotency(key: string): { duplicate: boolean; cached?: unknown } {
  const now = Date.now();
  // Clean entries older than 15 minutes
  for (const [k, v] of processedIdempotencyKeys.entries()) {
    if (now - v.timestamp > 15 * 60_000) processedIdempotencyKeys.delete(k);
  }
  const hit = processedIdempotencyKeys.get(key);
  if (hit) {
    return { duplicate: true, cached: hit.response };
  }
  return { duplicate: false };
}

export function saveIdempotency(key: string, response: unknown): void {
  if (!key) return;
  processedIdempotencyKeys.set(key, { timestamp: Date.now(), response });
}
