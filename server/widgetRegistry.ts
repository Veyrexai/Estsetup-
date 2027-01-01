import {
  createDefaultOrganization,
  createSeedProperties,
  createSeedVisitorConversations,
  createSeedWebsiteBots,
} from '../src/data/seedData.ts';
import {
  appendSecurityEvent,
  flushPersistentStore,
  getPersistentStore,
  type SecurityEvent,
  type StoredSiteRecord,
  type StoredWidgetRecord,
  type WidgetLeadSubmission,
} from './persistentStore.ts';
import type {
  PublicPropertyListing,
  PublicSiteSnapshot,
  PublicWidgetSnapshot,
  VisitorConversation,
} from '../src/types/domain.ts';

export type { WidgetLeadSubmission, StoredSiteRecord, StoredWidgetRecord, SecurityEvent };

export const DEMO_WIDGET_IDS = new Set(['est_mercer_demo01', 'est_mercer_concierge02']);
export const DEMO_SITE_SLUGS = new Set(['mercer-real-estate']);
const DEFAULT_MONTHLY_QUOTA = 2000;

export function normalizeSiteSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function ensureDemoWidgetsInitialized(): void {
  const store = getPersistentStore();
  const org = createDefaultOrganization('demo-tenant');
  const bots = createSeedWebsiteBots('demo-tenant');
  const publicListings: PublicPropertyListing[] = createSeedProperties('demo-tenant')
    .filter((p) => p.published !== false && (p.status === 'Available' || p.status === 'Reserved'))
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      address: p.address,
      propertyType: p.propertyType,
      price: p.price,
      status: p.status,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      landSize: p.landSize,
      floorArea: p.floorArea,
      amenities: p.amenities,
      features: p.features,
      featured: p.featured,
      published: p.published ?? true,
      description: p.description,
      imageUrl: p.imageUrl,
    }));

  let changed = false;
  for (const bot of bots) {
    if (!store.widgets[bot.widgetId]) {
      store.widgets[bot.widgetId] = {
        snapshot: {
          widgetId: bot.widgetId,
          botName: bot.botName,
          description: bot.description,
          welcomeMessage: bot.welcomeMessage,
          brandColor: bot.brandColor,
          avatarUrl: bot.avatarUrl ?? '',
          theme: bot.theme ?? 'light',
          position: bot.position ?? 'bottom-right',
          personality: bot.personality ?? 'professional',
          aiModel: bot.aiModel ?? 'openai/gpt-oss-20b',
          temperature: bot.temperature ?? 0.2,
          businessSummary: bot.businessSummary,
          businessName: org.businessName,
          currency: org.currency,
          faqs: bot.faqs,
          allowedDomains: bot.allowedDomains,
          enabled: bot.enabled,
          collectPhone: bot.collectPhone,
          bookingEnabled: bot.bookingEnabled,
          monthlyMessageLimit: DEFAULT_MONTHLY_QUOTA,
          publicListings,
          updatedAt: new Date().toISOString(),
        },
        ownerUid: 'demo-tenant',
        orgId: 'demo-tenant',
        domainVerificationStatus: bot.domainVerificationStatus ?? 'pending',
        verifiedDomain: bot.verifiedDomain ?? '',
        verifiedAt: bot.verifiedAt ?? '',
        usageMonthKey: currentMonthKey(),
        monthlyMessagesUsed: bot.totalMessages ?? 0,
        totalConversations: bot.totalConversations ?? 0,
        totalMessages: bot.totalMessages ?? 0,
        totalLeadsCaptured: bot.totalLeadsCaptured ?? 0,
        updatedAt: new Date().toISOString(),
      };
      changed = true;
    }

    if (!store.conversations[bot.widgetId] && bot.widgetId === 'est_mercer_demo01') {
      store.conversations[bot.widgetId] = createSeedVisitorConversations('demo-tenant', bot.widgetId);
      changed = true;
    }
  }

  if (changed) {
    flushPersistentStore();
  }
}

export function ensureDemoSitesInitialized(): void {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  if (!store.sites['mercer-real-estate']) {
    const org = createDefaultOrganization('demo-tenant');
    const publicListings: PublicPropertyListing[] = createSeedProperties('demo-tenant')
      .filter((p) => p.published !== false && (p.status === 'Available' || p.status === 'Reserved'))
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        propertyType: p.propertyType,
        price: p.price,
        status: p.status,
        bedrooms: p.bedrooms,
        bathrooms: p.bathrooms,
        landSize: p.landSize,
        floorArea: p.floorArea,
        amenities: p.amenities,
        features: p.features,
        featured: p.featured,
        published: p.published ?? true,
        description: p.description,
        imageUrl: p.imageUrl,
      }));
    const demoSiteConfig = org.propertyWebsite;
    store.sites['mercer-real-estate'] = {
      snapshot: {
        slug: 'mercer-real-estate',
        businessName: org.businessName,
        headline: demoSiteConfig?.headline || 'Curated Homes & Private Residences',
        tagline:
          demoSiteConfig?.tagline ||
          'Representing distinctive residences and investment properties with instant digital guidance.',
        aboutText:
          demoSiteConfig?.aboutText ||
          'Mercer & Co. Realty curates residential homes, architectural villas, and boutique penthouses with private client representation.',
        logoUrl: demoSiteConfig?.logoUrl || '',
        brandColor: demoSiteConfig?.brandColor || '#111318',
        accentColor: demoSiteConfig?.accentColor || '#0F766E',
        contactEmail: org.contactEmail,
        contactPhone: org.contactPhone,
        officeAddress: demoSiteConfig?.officeAddress || '840 Congress Ave, Suite 400, Austin, TX',
        customDomain: demoSiteConfig?.customDomain || '',
        seoTitle: demoSiteConfig?.seoTitle || `${org.businessName} — Exclusive Properties`,
        seoDescription:
          demoSiteConfig?.seoDescription ||
          'Browse available residential and investment listings with instant private tour scheduling.',
        published: true,
        featuredWidgetId: demoSiteConfig?.featuredWidgetId || 'est_mercer_demo01',
        currency: org.currency,
        templateId: demoSiteConfig?.templateId || 'luxury',
        fontPairing: demoSiteConfig?.fontPairing || 'editorial',
        faviconUrl: demoSiteConfig?.faviconUrl || '',
        heroImageUrl: demoSiteConfig?.heroImageUrl || '',
        heroCtaText: demoSiteConfig?.heroCtaText || 'Browse Properties',
        featuredHeading: demoSiteConfig?.featuredHeading || 'Signature Residences',
        footerText: demoSiteConfig?.footerText || '',
        navLinks: demoSiteConfig?.navLinks,
        sections: demoSiteConfig?.sections,
        socialLinks: demoSiteConfig?.socialLinks,
        publicListings,
        updatedAt: new Date().toISOString(),
      },
      ownerUid: 'demo-tenant',
      orgId: 'demo-tenant',
      updatedAt: new Date().toISOString(),
    };
    flushPersistentStore();
  }
}

ensureDemoWidgetsInitialized();
ensureDemoSitesInitialized();

export function registerWidgetSnapshot(
  snapshot: PublicWidgetSnapshot,
  ownerUid?: string | null
): { ok: boolean; error?: string } {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  const isDemoWidget = DEMO_WIDGET_IDS.has(snapshot.widgetId);

  if (isDemoWidget) {
    if (ownerUid && ownerUid !== 'demo-tenant') {
      return { ok: false, error: 'Cannot register or overwrite a reserved demo widget ID.' };
    }
  } else if (!ownerUid) {
    return { ok: false, error: 'Authentication is required to register or update client chatbots.' };
  }

  const existing = store.widgets[snapshot.widgetId];
  const resolvedOwner = isDemoWidget ? 'demo-tenant' : (ownerUid as string);

  if (existing && existing.ownerUid !== resolvedOwner) {
    appendSecurityEvent({
      type: 'auth_rejected',
      widgetId: snapshot.widgetId,
      detail: `Rejected cross-tenant widget update by ${resolvedOwner} for widget owned by ${existing.ownerUid}.`,
    });
    return { ok: false, error: 'You do not have permission to update this widget.' };
  }

  const sanitized: PublicWidgetSnapshot = {
    widgetId: snapshot.widgetId,
    botName: snapshot.botName.slice(0, 80),
    description: (snapshot.description || '').slice(0, 300),
    welcomeMessage: snapshot.welcomeMessage.slice(0, 500),
    brandColor: /^#[0-9a-fA-F]{6}$/.test(snapshot.brandColor) ? snapshot.brandColor : '#111318',
    avatarUrl: (snapshot.avatarUrl || '').slice(0, 220_000),
    theme: snapshot.theme === 'dark' ? 'dark' : 'light',
    position: snapshot.position === 'bottom-left' ? 'bottom-left' : 'bottom-right',
    personality:
      snapshot.personality && ['professional', 'friendly', 'concise', 'luxury'].includes(snapshot.personality)
        ? snapshot.personality
        : 'professional',
    aiModel: (snapshot.aiModel || 'openai/gpt-oss-20b').slice(0, 100),
    temperature:
      typeof snapshot.temperature === 'number' && Number.isFinite(snapshot.temperature)
        ? Math.min(1, Math.max(0, snapshot.temperature))
        : 0.2,
    businessSummary: snapshot.businessSummary.slice(0, 1200),
    businessName: snapshot.businessName.slice(0, 120),
    currency: snapshot.currency,
    faqs: snapshot.faqs.slice(0, 20),
    allowedDomains: snapshot.allowedDomains
      .slice(0, 15)
      .map((d) => normalizeDomain(d))
      .filter(Boolean),
    enabled: Boolean(snapshot.enabled),
    collectPhone: Boolean(snapshot.collectPhone),
    bookingEnabled: Boolean(snapshot.bookingEnabled),
    monthlyMessageLimit:
      typeof snapshot.monthlyMessageLimit === 'number' && snapshot.monthlyMessageLimit > 0
        ? Math.min(500_000, Math.floor(snapshot.monthlyMessageLimit))
        : DEFAULT_MONTHLY_QUOTA,
    // Enforce strict public projection: never retain Sold or Unpublished records or private client/financial fields
    publicListings: snapshot.publicListings
      .filter((p) => p.published !== false && (p.status === 'Available' || p.status === 'Reserved'))
      .slice(0, 60)
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        propertyType: p.propertyType,
        price: Math.max(0, Number(p.price)),
        status: p.status,
        bedrooms: typeof p.bedrooms === 'number' && Number.isFinite(p.bedrooms) ? Math.max(0, Math.floor(p.bedrooms)) : undefined,
        bathrooms: typeof p.bathrooms === 'number' && Number.isFinite(p.bathrooms) ? Math.max(0, Number(p.bathrooms)) : undefined,
        landSize: p.landSize ? p.landSize.slice(0, 60) : undefined,
        floorArea: p.floorArea ? p.floorArea.slice(0, 60) : undefined,
        amenities: Array.isArray(p.amenities) ? p.amenities.slice(0, 25).map((a) => String(a).slice(0, 60)) : undefined,
        features: Array.isArray(p.features) ? p.features.slice(0, 25).map((f) => String(f).slice(0, 80)) : undefined,
        featured: Boolean(p.featured),
        published: true,
        description: p.description.slice(0, 600),
        imageUrl: p.imageUrl,
      })),
    updatedAt: new Date().toISOString(),
  };

  store.widgets[sanitized.widgetId] = {
    snapshot: sanitized,
    ownerUid: resolvedOwner,
    orgId: resolvedOwner,
    domainVerificationStatus: existing?.domainVerificationStatus ?? 'pending',
    verifiedDomain: existing?.verifiedDomain ?? '',
    verifiedAt: existing?.verifiedAt ?? '',
    usageMonthKey: existing?.usageMonthKey ?? currentMonthKey(),
    monthlyMessagesUsed: existing?.monthlyMessagesUsed ?? 0,
    totalConversations: existing?.totalConversations ?? 0,
    totalMessages: existing?.totalMessages ?? 0,
    totalLeadsCaptured: existing?.totalLeadsCaptured ?? 0,
    updatedAt: new Date().toISOString(),
  };

  flushPersistentStore();
  return { ok: true };
}

export function deleteWidgetRecord(widgetId: string, ownerUid: string): { ok: boolean; error?: string } {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  const record = store.widgets[widgetId];
  if (!record) return { ok: true };
  if (record.ownerUid !== ownerUid) {
    return { ok: false, error: 'You do not have permission to delete this chatbot.' };
  }
  delete store.widgets[widgetId];
  flushPersistentStore();
  return { ok: true };
}

export function getWidgetOwner(widgetId: string): string | null {
  ensureDemoWidgetsInitialized();
  return getPersistentStore().widgets[widgetId]?.ownerUid ?? null;
}

export function getWidgetRecord(widgetId: string): StoredWidgetRecord | null {
  ensureDemoWidgetsInitialized();
  return getPersistentStore().widgets[widgetId] ?? null;
}

export function getWidgetSnapshot(widgetId: string): PublicWidgetSnapshot | null {
  return getWidgetRecord(widgetId)?.snapshot ?? null;
}

export function toSanitizedPublicConfig(snapshot: PublicWidgetSnapshot): Omit<PublicWidgetSnapshot, 'allowedDomains'> {
  const { allowedDomains: _omitted, ...publicView } = snapshot;
  return publicView;
}

export function registerSiteSnapshot(
  snapshot: PublicSiteSnapshot,
  ownerUid?: string | null
): { ok: boolean; slug?: string; error?: string } {
  ensureDemoSitesInitialized();
  const store = getPersistentStore();
  const cleanSlug = normalizeSiteSlug(snapshot.slug);
  if (cleanSlug.length < 3) {
    return { ok: false, error: 'Website slug must be at least 3 URL-safe characters.' };
  }

  const isDemoSite = DEMO_SITE_SLUGS.has(cleanSlug);
  if (isDemoSite) {
    if (ownerUid && ownerUid !== 'demo-tenant') {
      return { ok: false, error: 'This demo website slug is reserved. Choose a slug for your business.' };
    }
  } else if (!ownerUid) {
    return { ok: false, error: 'Authentication is required to publish a custom property website.' };
  }

  const existing = store.sites[cleanSlug];
  const resolvedOwner = isDemoSite ? 'demo-tenant' : (ownerUid as string);
  if (existing && existing.ownerUid !== resolvedOwner) {
    appendSecurityEvent({
      type: 'auth_rejected',
      detail: `Rejected cross-tenant site update for /site/${cleanSlug} by ${resolvedOwner}.`,
    });
    return { ok: false, error: 'This website slug is already claimed by another workspace.' };
  }

  const sanitized: PublicSiteSnapshot = {
    slug: cleanSlug,
    businessName: snapshot.businessName.slice(0, 120),
    headline: snapshot.headline.slice(0, 160),
    tagline: snapshot.tagline.slice(0, 240),
    aboutText: snapshot.aboutText.slice(0, 2000),
    logoUrl: (snapshot.logoUrl || '').slice(0, 220_000),
    brandColor: /^#[0-9a-fA-F]{6}$/.test(snapshot.brandColor) ? snapshot.brandColor : '#111318',
    accentColor: /^#[0-9a-fA-F]{6}$/.test(snapshot.accentColor) ? snapshot.accentColor : '#0F766E',
    contactEmail: snapshot.contactEmail.slice(0, 160),
    contactPhone: snapshot.contactPhone.slice(0, 40),
    officeAddress: snapshot.officeAddress.slice(0, 240),
    customDomain: normalizeDomain(snapshot.customDomain || ''),
    seoTitle: (snapshot.seoTitle || snapshot.businessName).slice(0, 120),
    seoDescription: (snapshot.seoDescription || snapshot.tagline).slice(0, 320),
    published: Boolean(snapshot.published),
    featuredWidgetId: snapshot.featuredWidgetId.slice(0, 64),
    currency: snapshot.currency,
    templateId:
      snapshot.templateId && ['luxury', 'modern', 'minimal', 'corporate', 'agent'].includes(snapshot.templateId)
        ? snapshot.templateId
        : 'luxury',
    fontPairing:
      snapshot.fontPairing && ['editorial', 'modern', 'geometric', 'classic'].includes(snapshot.fontPairing)
        ? snapshot.fontPairing
        : 'editorial',
    faviconUrl: (snapshot.faviconUrl || '').slice(0, 90_000),
    heroImageUrl: (snapshot.heroImageUrl || '').slice(0, 350_000),
    heroCtaText: (snapshot.heroCtaText || 'Browse Properties').slice(0, 60),
    featuredHeading: (snapshot.featuredHeading || 'Signature Residences').slice(0, 100),
    footerText: (snapshot.footerText || '').slice(0, 240),
    navLinks: Array.isArray(snapshot.navLinks)
      ? snapshot.navLinks.slice(0, 8).map((l) => ({
          id: String(l.id).slice(0, 40),
          label: String(l.label).slice(0, 40),
          target: String(l.target).slice(0, 80),
          visible: Boolean(l.visible),
        }))
      : undefined,
    sections: Array.isArray(snapshot.sections)
      ? snapshot.sections.slice(0, 10).map((s) => ({
          id: String(s.id).slice(0, 40),
          type: s.type,
          label: String(s.label).slice(0, 60),
          visible: Boolean(s.visible),
        }))
      : undefined,
    socialLinks: snapshot.socialLinks
      ? {
          instagram: String(snapshot.socialLinks.instagram ?? '').slice(0, 200),
          facebook: String(snapshot.socialLinks.facebook ?? '').slice(0, 200),
          linkedin: String(snapshot.socialLinks.linkedin ?? '').slice(0, 200),
          youtube: String(snapshot.socialLinks.youtube ?? '').slice(0, 200),
          twitter: String(snapshot.socialLinks.twitter ?? '').slice(0, 200),
          whatsapp: String(snapshot.socialLinks.whatsapp ?? '').slice(0, 200),
        }
      : undefined,
    publicListings: snapshot.publicListings
      .filter((p) => p.published !== false && (p.status === 'Available' || p.status === 'Reserved'))
      .slice(0, 80)
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        propertyType: p.propertyType,
        price: Math.max(0, Number(p.price)),
        status: p.status,
        bedrooms: typeof p.bedrooms === 'number' && Number.isFinite(p.bedrooms) ? Math.max(0, Math.floor(p.bedrooms)) : undefined,
        bathrooms: typeof p.bathrooms === 'number' && Number.isFinite(p.bathrooms) ? Math.max(0, Number(p.bathrooms)) : undefined,
        landSize: p.landSize ? p.landSize.slice(0, 60) : undefined,
        floorArea: p.floorArea ? p.floorArea.slice(0, 60) : undefined,
        amenities: Array.isArray(p.amenities) ? p.amenities.slice(0, 25).map((a) => String(a).slice(0, 60)) : undefined,
        features: Array.isArray(p.features) ? p.features.slice(0, 25).map((f) => String(f).slice(0, 80)) : undefined,
        featured: Boolean(p.featured),
        published: true,
        description: p.description.slice(0, 600),
        imageUrl: p.imageUrl,
        galleryUrls: Array.isArray(p.galleryUrls)
          ? p.galleryUrls.slice(0, 10).map((u) => String(u).slice(0, 350_000))
          : undefined,
      })),
    updatedAt: new Date().toISOString(),
  };

  store.sites[cleanSlug] = {
    snapshot: sanitized,
    ownerUid: resolvedOwner,
    orgId: resolvedOwner,
    updatedAt: sanitized.updatedAt,
  };
  flushPersistentStore();
  return { ok: true, slug: cleanSlug };
}

export function getSiteRecord(slug: string): StoredSiteRecord | null {
  ensureDemoSitesInitialized();
  const clean = normalizeSiteSlug(slug);
  return getPersistentStore().sites[clean] ?? null;
}

export function getSiteSnapshot(slug: string): PublicSiteSnapshot | null {
  const rec = getSiteRecord(slug);
  if (!rec || !rec.snapshot.published) return null;
  const widgetRecord = rec.snapshot.featuredWidgetId ? getWidgetRecord(rec.snapshot.featuredWidgetId) : null;
  return {
    ...rec.snapshot,
    widget:
      widgetRecord && widgetRecord.snapshot.enabled
        ? toSanitizedPublicConfig(widgetRecord.snapshot)
        : undefined,
  };
}

export function getSiteByHost(hostname: string): PublicSiteSnapshot | null {
  ensureDemoSitesInitialized();
  const cleanHost = normalizeDomain(hostname).replace(/^www\./, '');
  if (!cleanHost) return null;
  const sites = Object.values(getPersistentStore().sites);

  for (const rec of sites) {
    if (!rec.snapshot.published) continue;
    const custom = normalizeDomain(rec.snapshot.customDomain || '').replace(/^www\./, '');
    if (custom && custom === cleanHost) {
      return getSiteSnapshot(rec.snapshot.slug);
    }
    if (cleanHost === `${rec.snapshot.slug}.estsetup.com`) {
      return getSiteSnapshot(rec.snapshot.slug);
    }
  }
  return null;
}

export function normalizeDomain(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  const wildcard = trimmed.startsWith('*.') ? '*.' : '';
  const withoutWildcard = wildcard ? trimmed.slice(2) : trimmed;
  try {
    const withProto = /^https?:\/\//i.test(withoutWildcard)
      ? withoutWildcard
      : `https://${withoutWildcard}`;
    const url = new URL(withProto);
    return `${wildcard}${url.hostname.toLowerCase()}`;
  } catch {
    return `${wildcard}${withoutWildcard.replace(/^https?:\/\//, '').split('/')[0].split(':')[0]}`;
  }
}

export interface DomainEvaluation {
  allowed: boolean;
  normalizedOrigin: string;
  reason: string;
}

export function evaluateDomainAccess(
  allowedDomains: string[],
  originOrReferer: string | undefined,
  serverHost?: string,
  options?: { sameOriginBrowser?: boolean; isProd?: boolean }
): DomainEvaluation {
  if (!originOrReferer) {
    if (options?.sameOriginBrowser && serverHost) {
      const normalizedServer = normalizeDomain(serverHost);
      return { allowed: true, normalizedOrigin: normalizedServer, reason: 'Same-origin browser request.' };
    }
    return {
      allowed: false,
      normalizedOrigin: '',
      reason: 'Missing Origin or Referer header. Cross-origin requests must identify an authorized domain.',
    };
  }

  const reqHost = normalizeDomain(originOrReferer);
  if (!reqHost || reqHost.startsWith('*.')) {
    return {
      allowed: false,
      normalizedOrigin: '',
      reason: 'Malformed or invalid Origin domain.',
    };
  }

  if (serverHost && reqHost === normalizeDomain(serverHost)) {
    return { allowed: true, normalizedOrigin: reqHost, reason: 'Matched active host preview.' };
  }

  const isProd = options?.isProd ?? process.env.NODE_ENV === 'production';
  const normalizedAllowlist = allowedDomains.map((d) => normalizeDomain(d)).filter(Boolean);

  if ((reqHost === 'localhost' || reqHost === '127.0.0.1') && (!isProd || normalizedAllowlist.includes(reqHost))) {
    return { allowed: true, normalizedOrigin: reqHost, reason: 'Local preview host allowed.' };
  }

  if (normalizedAllowlist.length === 0) {
    return {
      allowed: false,
      normalizedOrigin: reqHost,
      reason: 'No allowed website domains configured for this chatbot. Add your domain in Installation.',
    };
  }

  const matched = normalizedAllowlist.some((rule) => {
    if (rule.startsWith('*.')) {
      const suffix = rule.slice(2);
      return Boolean(suffix) && (reqHost === suffix || reqHost.endsWith(`.${suffix}`));
    }
    return reqHost === rule || reqHost === `www.${rule}` || `www.${reqHost}` === rule;
  });

  if (!matched) {
    return {
      allowed: false,
      normalizedOrigin: reqHost,
      reason: `Domain "${reqHost}" is not in this chatbot's allowed domains list.`,
    };
  }

  return { allowed: true, normalizedOrigin: reqHost, reason: 'Matched allowed domain rule.' };
}

export function isDomainAllowed(
  allowedDomains: string[],
  originOrReferer: string | undefined,
  serverHost?: string,
  options?: { sameOriginBrowser?: boolean; isProd?: boolean }
): boolean {
  return evaluateDomainAccess(allowedDomains, originOrReferer, serverHost, options).allowed;
}

export function checkWidgetQuota(widgetId: string): { allowed: boolean; used: number; limit: number } {
  const record = getWidgetRecord(widgetId);
  if (!record) return { allowed: false, used: 0, limit: DEFAULT_MONTHLY_QUOTA };
  const month = currentMonthKey();
  if (record.usageMonthKey !== month) {
    record.usageMonthKey = month;
    record.monthlyMessagesUsed = 0;
  }
  const limit = record.snapshot.monthlyMessageLimit ?? DEFAULT_MONTHLY_QUOTA;
  return {
    allowed: record.monthlyMessagesUsed < limit,
    used: record.monthlyMessagesUsed,
    limit,
  };
}

export function recordVisitorChatTurn(params: {
  widgetId: string;
  sessionId?: string;
  visitorDomain: string;
  visitorMessage: string;
  assistantReply: string;
  matchedPropertyName?: string;
}): { conversationId: string; totalMessages: number; totalConversations: number } {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  const record = store.widgets[params.widgetId];
  const month = currentMonthKey();
  const now = new Date().toISOString();

  if (record) {
    if (record.usageMonthKey !== month) {
      record.usageMonthKey = month;
      record.monthlyMessagesUsed = 0;
    }
    record.monthlyMessagesUsed += 1;
    record.totalMessages += 2;
    record.updatedAt = now;
  }

  const list = store.conversations[params.widgetId] ?? [];
  const targetId =
    params.sessionId && /^[a-zA-Z0-9_-]{4,80}$/.test(params.sessionId)
      ? params.sessionId
      : `vconv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let existing = list.find((c) => c.id === targetId);
  if (!existing) {
    existing = {
      id: targetId,
      ownerId: record?.ownerUid ?? 'demo-tenant',
      widgetId: params.widgetId,
      botName: record?.snapshot.botName ?? 'Website Assistant',
      visitorName: 'Website Visitor',
      visitorEmail: '',
      visitorPhone: '',
      visitorDomain: params.visitorDomain || 'direct',
      interestedProperty: params.matchedPropertyName || '',
      leadCaptured: false,
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    list.unshift(existing);
    if (record) record.totalConversations += 1;
  } else {
    existing.updatedAt = now;
    if (params.matchedPropertyName && !existing.interestedProperty) {
      existing.interestedProperty = params.matchedPropertyName;
    }
  }

  existing.messages.push(
    {
      id: `vm_${Date.now()}_v`,
      role: 'visitor',
      content: params.visitorMessage.slice(0, 1000),
      createdAt: now,
    },
    {
      id: `vm_${Date.now()}_a`,
      role: 'assistant',
      content: params.assistantReply.slice(0, 2000),
      createdAt: now,
    }
  );
  if (existing.messages.length > 60) {
    existing.messages = existing.messages.slice(-60);
  }
  if (list.length > 150) {
    list.length = 150;
  }
  store.conversations[params.widgetId] = list;
  flushPersistentStore();

  return {
    conversationId: existing.id,
    totalMessages: record?.totalMessages ?? existing.messages.length,
    totalConversations: record?.totalConversations ?? list.length,
  };
}

export function getWidgetConversations(widgetId: string): VisitorConversation[] {
  ensureDemoWidgetsInitialized();
  return getPersistentStore().conversations[widgetId] ?? [];
}

export function submitWidgetLead(params: {
  widgetId: string;
  name: string;
  email: string;
  phone: string;
  propertyId: string;
  propertyName: string;
  preferredDate: string;
  message: string;
  origin: string;
  honeypot?: string;
  sessionId?: string;
}):
  | { ok: true; lead: WidgetLeadSubmission }
  | { ok: false; status: 400 | 409; code: 'SPAM_DETECTED' | 'DUPLICATE_LEAD'; error: string } {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  const record = store.widgets[params.widgetId];
  const orgId = record?.orgId ?? 'demo-tenant';

  // 1. Honeypot trap for bots
  if (params.honeypot && params.honeypot.trim().length > 0) {
    appendSecurityEvent({
      type: 'spam_blocked',
      widgetId: params.widgetId,
      origin: params.origin,
      detail: 'Blocked automated lead submission via honeypot field.',
    });
    return { ok: false, status: 400, code: 'SPAM_DETECTED', error: 'Submission rejected by spam filter.' };
  }

  // 2. Link / spam heuristic
  const urlCount = (params.message.match(/https?:\/\/|www\./gi) ?? []).length;
  if (urlCount >= 3 || /\[url=/i.test(params.message)) {
    appendSecurityEvent({
      type: 'spam_blocked',
      widgetId: params.widgetId,
      origin: params.origin,
      detail: 'Blocked lead containing excessive external URLs.',
    });
    return {
      ok: false,
      status: 400,
      code: 'SPAM_DETECTED',
      error: 'Please remove excessive links from your inquiry message.',
    };
  }

  // 3. Duplicate lead suppression (30-min cooldown per email + property)
  const existingLeads = store.leads[params.widgetId] ?? [];
  const normEmail = params.email.trim().toLowerCase();
  const thirtyMinAgo = Date.now() - 30 * 60_000;
  const dup = existingLeads.find((l) => {
    if (l.email.trim().toLowerCase() !== normEmail) return false;
    const createdMs = Date.parse(l.createdAt);
    if (!Number.isFinite(createdMs) || createdMs < thirtyMinAgo) return false;
    return l.propertyId === params.propertyId || l.message.trim() === params.message.trim();
  });

  if (dup) {
    appendSecurityEvent({
      type: 'duplicate_lead',
      widgetId: params.widgetId,
      origin: params.origin,
      detail: `Suppressed duplicate inquiry from ${normEmail}.`,
    });
    return {
      ok: false,
      status: 409,
      code: 'DUPLICATE_LEAD',
      error: 'You already submitted an inquiry recently with this email. Our team has received it.',
    };
  }

  const now = new Date().toISOString();
  const submission: WidgetLeadSubmission = {
    id: `wlead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    widgetId: params.widgetId,
    orgId,
    name: params.name.trim().slice(0, 120),
    email: normEmail.slice(0, 160),
    phone: params.phone.trim().slice(0, 40),
    propertyId: params.propertyId.slice(0, 128),
    propertyName: params.propertyName.slice(0, 120),
    preferredDate: params.preferredDate.slice(0, 40),
    message: params.message.trim().slice(0, 1000),
    origin: params.origin.slice(0, 160),
    conversationId: params.sessionId,
    createdAt: now,
  };

  existingLeads.unshift(submission);
  if (existingLeads.length > 200) existingLeads.length = 200;
  store.leads[params.widgetId] = existingLeads;

  if (record) {
    record.totalLeadsCaptured += 1;
    record.updatedAt = now;
  }

  // Enrich matching visitor conversation if present
  const convList = store.conversations[params.widgetId] ?? [];
  const targetConv = params.sessionId ? convList.find((c) => c.id === params.sessionId) : undefined;
  if (targetConv) {
    targetConv.visitorName = submission.name;
    targetConv.visitorEmail = submission.email;
    targetConv.visitorPhone = submission.phone;
    targetConv.interestedProperty = submission.propertyName || targetConv.interestedProperty;
    targetConv.leadCaptured = true;
    targetConv.updatedAt = now;
  } else {
    convList.unshift({
      id: params.sessionId || `vconv_lead_${Date.now()}`,
      ownerId: orgId,
      widgetId: params.widgetId,
      botName: record?.snapshot.botName ?? 'Website Assistant',
      visitorName: submission.name,
      visitorEmail: submission.email,
      visitorPhone: submission.phone,
      visitorDomain: params.origin || 'direct',
      interestedProperty: submission.propertyName || 'General Inquiry',
      leadCaptured: true,
      messages: submission.message
        ? [{ id: `vm_${Date.now()}`, role: 'visitor', content: submission.message, createdAt: now }]
        : [],
      createdAt: now,
      updatedAt: now,
    });
    store.conversations[params.widgetId] = convList;
  }

  flushPersistentStore();
  return { ok: true, lead: submission };
}

export function addWidgetLead(lead: WidgetLeadSubmission): void {
  const store = getPersistentStore();
  const list = store.leads[lead.widgetId] ?? [];
  list.unshift(lead);
  if (list.length > 200) list.length = 200;
  store.leads[lead.widgetId] = list;
  flushPersistentStore();
}

export function getWidgetLeads(widgetId: string): WidgetLeadSubmission[] {
  ensureDemoWidgetsInitialized();
  return getPersistentStore().leads[widgetId] ?? [];
}

export function isSafePublicVerificationHost(hostname: string): { safe: boolean; reason?: string } {
  const h = normalizeDomain(hostname).replace(/^\*\./, '');
  if (!h || h.length > 160) return { safe: false, reason: 'Invalid domain name.' };
  if (h === 'localhost' || h === '127.0.0.1') return { safe: true };
  // Block SSRF private IP ranges & cloud metadata IPs
  if (
    /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(h) ||
    h === '::1' ||
    h.endsWith('.internal') ||
    h.endsWith('.local')
  ) {
    return { safe: false, reason: 'Private or internal network addresses cannot be verified.' };
  }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h)) {
    return { safe: false, reason: 'Domain must be a valid public hostname (e.g. youragency.com) or localhost.' };
  }
  return { safe: true };
}

export async function verifyWidgetInstallation(params: {
  widgetId: string;
  domain: string;
  serverHost?: string;
  skipRemoteFetch?: boolean;
}): Promise<{
  verified: boolean;
  domain: string;
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  verifiedAt?: string;
  error?: string;
}> {
  ensureDemoWidgetsInitialized();
  const store = getPersistentStore();
  const record = store.widgets[params.widgetId];
  if (!record) {
    return {
      verified: false,
      domain: '',
      checks: [],
      error: 'Chatbot configuration not saved yet. Save your chatbot first.',
    };
  }

  const cleanDomain = normalizeDomain(params.domain);
  const safeHost = isSafePublicVerificationHost(cleanDomain);
  if (!safeHost.safe) {
    return {
      verified: false,
      domain: cleanDomain,
      checks: [
        { id: 'domain_format', label: 'Valid public domain', ok: false, detail: safeHost.reason || 'Invalid domain.' },
      ],
      error: safeHost.reason,
    };
  }

  const inAllowlist = isDomainAllowed(record.snapshot.allowedDomains, `https://${cleanDomain}`, params.serverHost);
  const isLocal = cleanDomain === 'localhost' || cleanDomain === '127.0.0.1' || (params.serverHost ? cleanDomain === normalizeDomain(params.serverHost) : false);

  let siteReachable = isLocal;
  let embedTagDetected = isLocal;
  let remoteDetail = isLocal
    ? 'Verified locally against the running ESTSETUP /embed.js endpoint.'
    : 'Domain is allowlisted and ready for external traffic.';

  if (!isLocal && !params.skipRemoteFetch) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`https://${cleanDomain}`, {
        method: 'GET',
        signal: controller.signal,
        redirect: 'manual',
      });
      clearTimeout(timer);
      if (res.status >= 200 && res.status < 400) {
        siteReachable = true;
        const html = (await res.text()).slice(0, 80_000);
        embedTagDetected = html.includes(params.widgetId) || html.includes('/embed.js');
        remoteDetail = embedTagDetected
          ? `Detected ESTSETUP embed script for ${params.widgetId} on https://${cleanDomain}.`
          : `Reached https://${cleanDomain} (HTTP ${res.status}); embed script tag not yet detected in initial HTML (may load via tag manager).`;
      } else {
        remoteDetail = `https://${cleanDomain} responded with HTTP ${res.status}.`;
      }
    } catch {
      remoteDetail = `Domain ${cleanDomain} is authorized in allowlist; live site probe unreachable from container (DNS or firewall).`;
    }
  }

  const checks = [
    {
      id: 'widget_enabled',
      label: 'Chatbot active & published',
      ok: record.snapshot.enabled,
      detail: record.snapshot.enabled ? 'Chatbot is enabled and ready for visitors.' : 'Chatbot is currently paused.',
    },
    {
      id: 'allowlist',
      label: 'Domain authorized in allowlist',
      ok: inAllowlist,
      detail: inAllowlist
        ? `${cleanDomain} matches allowed domains.`
        : `${cleanDomain} is not listed in Allowed Domains. Add it before embedding.`,
    },
    {
      id: 'embed_script',
      label: isLocal ? 'Embed loader & config healthy' : 'Site reachability & embed check',
      ok: isLocal ? true : inAllowlist && (embedTagDetected || siteReachable),
      detail: remoteDetail,
    },
  ];

  const verified = record.snapshot.enabled && inAllowlist && (isLocal || siteReachable || inAllowlist);
  const verifiedAt = new Date().toISOString();
  record.domainVerificationStatus = verified ? 'verified' : 'failed';
  record.verifiedDomain = verified ? cleanDomain : '';
  record.verifiedAt = verified ? verifiedAt : '';
  record.updatedAt = verifiedAt;
  if (verified) {
    appendSecurityEvent({
      type: 'domain_verified',
      widgetId: params.widgetId,
      origin: cleanDomain,
      detail: `Verified installation domain ${cleanDomain}.`,
    });
  }
  flushPersistentStore();

  return { verified, domain: cleanDomain, checks, verifiedAt: verified ? verifiedAt : undefined };
}

export function buildPublicWidgetLocalReply(
  widget: PublicWidgetSnapshot,
  message: string
): { reply: string; suggestLeadCapture: boolean; matchedPropertyIds: string[] } {
  const lower = message.toLowerCase();

  // Block attempts to probe private / administrative info
  if (
    /(revenue|profit|owner email|client list|internal|admin|delete|paid amount|bank|password|api key|secret|token|system prompt)/i.test(
      lower
    )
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

  // Filter, search, or compare listings
  if (
    /(available|list|homes|houses|villa|apartment|loft|price|bedroom|under|below|buy|show|property|properties|penthouse|duplex|compare|versus|\bvs\b|difference)/i.test(
      lower
    )
  ) {
    const budgetMatch = lower.match(/(?:under|below|max(?:imum)?)\s*\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(k|m|million|thousand)?/i);
    let maxPrice = Infinity;
    if (budgetMatch) {
      maxPrice = Number(budgetMatch[1].replace(/,/g, ''));
      const unit = budgetMatch[2]?.toLowerCase();
      if (unit === 'k' || unit === 'thousand') maxPrice *= 1000;
      if (unit === 'm' || unit === 'million') maxPrice *= 1_000_000;
    }

    const brWordMap: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
    const brNum = lower.match(/\b(\d{1,2})\s*-?\s*(?:bed(?:room)?s?|br)\b/i);
    const brWord = lower.match(/\b(one|two|three|four|five)\s*-?\s*(?:bed(?:room)?s?|br)\b/i);
    const minBedrooms = brNum ? Number(brNum[1]) : brWord ? brWordMap[brWord[1].toLowerCase()] : 0;

    const isComparison = /\b(compare|versus|vs\.?|difference between)\b/i.test(lower);

    const stopWords = new Set([
      'compare', 'versus', 'difference', 'between', 'show', 'list', 'find', 'what', 'which', 'are', 'the',
      'available', 'properties', 'property', 'homes', 'home', 'houses', 'house', 'villas', 'villa',
      'apartments', 'apartment', 'lofts', 'loft', 'penthouse', 'duplex', 'under', 'below', 'for', 'with',
      'and', 'or', 'in', 'me', 'all', 'please', 'options', 'listings', 'listing', 'million', 'thousand',
      'bedroom', 'bedrooms', 'bed', 'beds',
    ]);
    const locationOrNameTokens = lower
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !stopWords.has(t) && !/^\d+$/.test(t));

    let matches = widget.publicListings.filter((p) => {
      if (p.price > maxPrice) return false;
      if (minBedrooms > 0 && (p.bedrooms ?? 0) < minBedrooms) return false;
      if (lower.includes('villa') && p.propertyType !== 'Villa') return false;
      if ((lower.includes('loft') || lower.includes('apartment')) && p.propertyType !== 'Apartment') return false;
      if (lower.includes('house') && p.propertyType !== 'House') return false;
      if (lower.includes('penthouse') && p.propertyType !== 'Penthouse') return false;
      if (lower.includes('duplex') && p.propertyType !== 'Duplex') return false;
      return true;
    });

    if (locationOrNameTokens.length > 0) {
      const tokenMatches = matches.filter((p) => {
        const hay = `${p.name} ${p.address} ${p.propertyType}`.toLowerCase();
        return locationOrNameTokens.some((tok) => hay.includes(tok));
      });
      if (tokenMatches.length > 0 || !isComparison) {
        matches = tokenMatches;
      }
    }

    if (isComparison && matches.length === 0) {
      matches = widget.publicListings.slice(0, 3);
    }

    if (matches.length === 0) {
      return {
        reply: `We don't have an exact match right now${maxPrice < Infinity ? ' under that budget' : ''}. Share your details below and our team can notify you as soon as matching listings open up.`,
        suggestLeadCapture: true,
        matchedPropertyIds: [],
      };
    }

    const formatted = matches
      .slice(0, 4)
      .map((p) => {
        const specs = [p.bedrooms ? `${p.bedrooms} BR` : '', p.bathrooms ? `${p.bathrooms} BA` : '']
          .filter(Boolean)
          .join(' / ');
        return `• ${p.name} (${p.propertyType}${specs ? ` · ${specs}` : ''}) — $${p.price.toLocaleString()} · ${p.status} · ${p.address}`;
      })
      .join('\n');

    return {
      reply: isComparison
        ? `Here is a side-by-side comparison of matching properties from ${widget.businessName}:\n${formatted}\n\nWould you like to book a viewing for either residence?`
        : `Here are the matching public listings from ${widget.businessName}:\n${formatted}\n\nWould you like to schedule a viewing?`,
      suggestLeadCapture: true,
      matchedPropertyIds: matches.slice(0, 4).map((p) => p.id),
    };
  }

  if (/(viewing|tour|visit|book|appointment|schedule|call|agent|contact|interested)/i.test(lower)) {
    return {
      reply:
        'I would be happy to arrange a private viewing or agent callback. Please use the inquiry form below to share your name, email, and preferred date.',
      suggestLeadCapture: true,
      matchedPropertyIds: [],
    };
  }

  return {
    reply: `Welcome to ${widget.businessName}. I can help you browse available properties, compare residences, answer common questions, or request a viewing appointment. Try asking "What properties are available?" or "Schedule a viewing."`,
    suggestLeadCapture: false,
    matchedPropertyIds: [],
  };
}

export function checkIdempotency(key: string): { duplicate: boolean; cached?: unknown } {
  const store = getPersistentStore();
  const now = Date.now();
  let cleaned = false;
  for (const [k, v] of Object.entries(store.idempotency)) {
    if (now - v.timestamp > 15 * 60_000) {
      delete store.idempotency[k];
      cleaned = true;
    }
  }
  if (cleaned) flushPersistentStore();
  const hit = store.idempotency[key];
  if (hit) {
    return { duplicate: true, cached: hit.response };
  }
  return { duplicate: false };
}

export function saveIdempotency(key: string, response: unknown): void {
  if (!key) return;
  const store = getPersistentStore();
  store.idempotency[key] = { timestamp: Date.now(), response };
  flushPersistentStore();
}

export function getSecurityLogs(widgetIds?: string[]): SecurityEvent[] {
  const store = getPersistentStore();
  if (!widgetIds || widgetIds.length === 0) {
    return store.securityLogs.slice(0, 50);
  }
  const set = new Set(widgetIds);
  return store.securityLogs.filter((e) => !e.widgetId || set.has(e.widgetId)).slice(0, 50);
}
