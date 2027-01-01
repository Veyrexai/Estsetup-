import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  fetchGroqAvailableModels,
  generateInboxAiSuggestion,
  getProviderConfig,
  getProviderHealthSnapshot,
  resolveGroqModelCandidates,
  runAiWithFallback,
  runBusinessCareCoachWithFallback,
  runPublicWidgetAiWithFallback,
} from './server/aiProvider.ts';
import {
  appendOwnerReply,
  appendVisitorReply,
  createOrAppendInquiryThread,
  getChannelAvailability,
  getInboxThreadForOrg,
  getVisitorThreadByToken,
  listInboxThreadsForOrg,
  updateInboxThreadMeta,
} from './server/inboxStore.ts';
import {
  createConsultationBooking,
  createCustomerSupportCase,
  getConsultationSlots,
  getCustomerSuccessOverview,
  listConsultationsForOrg,
  listErrorEventsForOrg,
  listSupportCasesForOrg,
  recordAppErrorEvent,
  syncTenantHealthSnapshot,
  updateConsultationBooking,
  updateSupportCaseByAdmin,
} from './server/businessCareStore.ts';
import {
  buildPublicWidgetLocalReply,
  checkIdempotency,
  checkWidgetQuota,
  deleteWidgetRecord,
  DEMO_SITE_SLUGS,
  DEMO_WIDGET_IDS,
  evaluateDomainAccess,
  getSecurityLogs,
  getSiteByHost,
  getSiteSnapshot,
  getWidgetConversations,
  getWidgetLeads,
  getWidgetOwner,
  getWidgetRecord,
  getWidgetSnapshot,
  normalizeDomain,
  normalizeSiteSlug,
  recordVisitorChatTurn,
  registerSiteSnapshot,
  registerWidgetSnapshot,
  saveIdempotency,
  submitWidgetLead,
  toSanitizedPublicConfig,
  verifyWidgetInstallation,
} from './server/widgetRegistry.ts';
import { appendSecurityEvent } from './server/persistentStore.ts';
import type { FinancialTransaction, Lead, Property, PublicSiteSnapshot, PublicWidgetSnapshot } from './src/types/domain.ts';

dotenv.config();

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// Configurable platform pricing (admin-editable at runtime, persisted in env defaults)
let platformPricing = {
  planName: process.env.PLAN_NAME || 'Executive Portfolio',
  setupFee: Number(process.env.PLAN_SETUP_FEE || 1200),
  monthlyFee: Number(process.env.PLAN_MONTHLY_FEE || 450),
  includedMessages: Number(process.env.PLAN_INCLUDED_MESSAGES || 2000),
  overagePerMessage: Number(process.env.PLAN_OVERAGE_RATE || 0.08),
};

const PLATFORM_ADMIN_EMAILS = new Set(
  (process.env.PLATFORM_ADMIN_EMAILS || 'buyern16@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

// Sliding-window rate limiter per client key
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;

function checkRateLimit(key: string, maxRequests = 25): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function getDomainArchitecture() {
  return [
    {
      host: 'estsetup.com',
      role: 'Public Site',
      status: 'pending_dns' as const,
      description: 'Public landing page, pricing, registration, login, and customer support.',
    },
    {
      host: 'www.estsetup.com',
      role: 'Canonical Redirect',
      status: 'redirect' as const,
      description: 'Permanent 301 redirect to https://estsetup.com preserving path and query.',
    },
    {
      host: 'app.estsetup.com',
      role: 'Client Workspace',
      status: 'pending_dns' as const,
      description: 'Multi-tenant authenticated workspace for portfolio, AI chat, leads, transactions, and bot management.',
    },
    {
      host: 'widget.estsetup.com',
      role: 'Embeddable Widget',
      status: 'pending_dns' as const,
      description: 'Isolated iframe AI assistant and /embed.js loader script with domain allowlist validation.',
    },
    {
      host: 'api.estsetup.com',
      role: 'Dedicated API',
      status: 'pending_dns' as const,
      description: 'Optional dedicated API hostname exposing /api/* endpoints.',
    },
  ];
}

// Host-based redirect: www.estsetup.com -> estsetup.com
app.use((req, res, next) => {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].split(':')[0].toLowerCase();
  if (host === 'www.estsetup.com') {
    res.redirect(301, `https://estsetup.com${req.originalUrl}`);
    return;
  }
  if (host === 'widget.estsetup.com') {
    res.setHeader('X-ESTSETUP-Surface', 'widget');
  } else if (host === 'app.estsetup.com') {
    res.setHeader('X-ESTSETUP-Surface', 'workspace');
  } else if (host === 'api.estsetup.com') {
    res.setHeader('X-ESTSETUP-Surface', 'api');
  } else if (host === 'estsetup.com') {
    res.setHeader('X-ESTSETUP-Surface', 'landing');
  }
  next();
});

// Helper: verify optional or required Firebase ID token cryptographically (zero IAM required)
async function verifyBearerToken(req: express.Request): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  const decoded = await adminAuth.verifyIdToken(token);
  return {
    uid: decoded.uid,
    email: (decoded.email || '').toLowerCase(),
    emailVerified: Boolean(decoded.email_verified),
  };
}

function getRequestOriginAndHost(req: express.Request) {
  const originHeader = (req.headers.origin || req.headers.referer || '').toString();
  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const secFetchSite = (req.headers['sec-fetch-site'] || '').toString().toLowerCase();
  const sameOriginBrowser = secFetchSite === 'same-origin' || secFetchSite === 'same-site';
  return { originHeader, serverHost, sameOriginBrowser };
}

function setApprovedCorsOrigin(res: express.Response, originHeader: string) {
  if (!originHeader) return;
  try {
    res.setHeader('Access-Control-Allow-Origin', new URL(originHeader).origin);
    res.setHeader('Vary', 'Origin');
  } catch {
    // Ignore malformed origin header
  }
}

// Validation schemas
const PropertySchema = z.object({
  id: z.string().max(128),
  ownerId: z.string().max(128),
  code: z.string().max(32),
  name: z.string().max(120),
  address: z.string().max(240),
  propertyType: z.enum([
    'House', 'Villa', 'Apartment', 'Duplex', 'Penthouse', 'Commercial', 'Land', 'Hotel Room',
  ]),
  moduleType: z.enum(['real_estate', 'hotel']).default('real_estate'),
  price: z.number().nonnegative().finite(),
  paidAmount: z.number().nonnegative().finite(),
  status: z.enum(['Available', 'Reserved', 'Sold']),
  paymentStatus: z.enum(['Unpaid', 'Partial', 'Fully Paid']),
  clientName: z.string().max(120),
  clientEmail: z.string().max(160),
  clientPhone: z.string().max(40),
  sellerName: z.string().max(120).optional(),
  sellerEmail: z.string().max(160).optional(),
  sellerPhone: z.string().max(40).optional(),
  description: z.string().max(1500),
  bedrooms: z.number().nonnegative().max(500).optional(),
  bathrooms: z.number().nonnegative().max(500).optional(),
  imageUrl: z.string().max(350_000),
  imageCount: z.number().int().nonnegative().max(10).optional(),
  soldMonth: z.string().max(7),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
});

const LeadSchema = z.object({
  id: z.string().max(128),
  ownerId: z.string().max(128),
  name: z.string().max(120),
  email: z.string().max(160),
  phone: z.string().max(40),
  contactType: z.enum(['Buyer', 'Seller', 'Investor', 'Tenant']),
  stage: z.enum(['New', 'Contacted', 'Viewing Scheduled', 'Offer Made', 'Won', 'Lost']),
  source: z.enum(['Website Bot', 'Direct Inquiry', 'Referral', 'AI Chat', 'Portal']),
  propertyId: z.string().max(128),
  propertyName: z.string().max(120),
  budget: z.number().nonnegative().finite(),
  notes: z.string().max(1500),
  preferredDate: z.string().max(40),
  assignedTo: z.string().max(100),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
});

const TransactionSchema = z.object({
  id: z.string().max(128),
  ownerId: z.string().max(128),
  propertyId: z.string().max(128),
  propertyName: z.string().max(120),
  type: z.enum(['Sale', 'Reservation Deposit', 'Installment Payment', 'Refund', 'Commission']),
  status: z.enum(['Completed', 'Pending', 'Cancelled']),
  amount: z.number().nonnegative().finite(),
  partyName: z.string().max(120),
  paymentMethod: z.enum(['Bank Transfer', 'Wire', 'Card', 'Check', 'Cash', 'Escrow']),
  referenceCode: z.string().max(64),
  notes: z.string().max(800),
  idempotencyKey: z.string().max(128),
  occurredAt: z.string().max(64),
  createdAt: z.string().max(64),
});

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  idempotencyKey: z.string().max(128).optional(),
  currency: z.enum(['USD', 'EUR', 'GBP', 'AED', 'CAD']).default('USD'),
  preferredModel: z.string().max(100).optional(),
  temperature: z.number().min(0).max(1).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) }))
    .max(12)
    .default([]),
  properties: z.array(PropertySchema).max(200).default([]),
  leads: z.array(LeadSchema).max(120).default([]),
  transactions: z.array(TransactionSchema).max(100).default([]),
});

const WidgetRegisterSchema = z.object({
  widgetId: z.string().regex(/^[a-zA-Z0-9_-]{6,64}$/),
  botName: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(''),
  welcomeMessage: z.string().trim().min(1).max(500),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  avatarUrl: z.string().max(220_000).default(''),
  theme: z.enum(['light', 'dark']).default('light'),
  position: z.enum(['bottom-right', 'bottom-left']).default('bottom-right'),
  personality: z.enum(['professional', 'friendly', 'concise', 'luxury']).default('professional'),
  aiModel: z.string().max(100).default('openai/gpt-oss-20b'),
  temperature: z.number().min(0).max(1).default(0.2),
  businessSummary: z.string().max(1200).default(''),
  businessName: z.string().trim().min(1).max(120),
  currency: z.enum(['USD', 'EUR', 'GBP', 'AED', 'CAD']).default('USD'),
  faqs: z
    .array(z.object({ id: z.string().max(64), question: z.string().max(240), answer: z.string().max(600) }))
    .max(20)
    .default([]),
  allowedDomains: z.array(z.string().max(160)).max(15).default([]),
  enabled: z.boolean().default(true),
  collectPhone: z.boolean().default(true),
  bookingEnabled: z.boolean().default(true),
  monthlyMessageLimit: z.number().int().positive().max(500_000).optional(),
  publicListings: z
    .array(
      z.object({
        id: z.string().max(128),
        code: z.string().max(32),
        name: z.string().max(120),
        address: z.string().max(240),
        propertyType: z.enum([
          'House', 'Villa', 'Apartment', 'Duplex', 'Penthouse', 'Commercial', 'Land', 'Hotel Room',
        ]),
        price: z.number().nonnegative().finite(),
        status: z.enum(['Available', 'Reserved', 'Sold']),
        bedrooms: z.number().nonnegative().max(500).optional(),
        bathrooms: z.number().nonnegative().max(500).optional(),
        description: z.string().max(600),
        imageUrl: z.string().max(350_000),
      })
    )
    .max(60)
    .default([]),
});

const SiteRegisterSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{3,60}$/),
  businessName: z.string().trim().min(1).max(120),
  headline: z.string().max(160).default('Curated Homes & Private Residences'),
  tagline: z.string().max(240).default(''),
  aboutText: z.string().max(2000).default(''),
  logoUrl: z.string().max(220_000).default(''),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#111318'),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0F766E'),
  contactEmail: z.string().max(160).default(''),
  contactPhone: z.string().max(40).default(''),
  officeAddress: z.string().max(240).default(''),
  customDomain: z.string().max(160).default(''),
  seoTitle: z.string().max(120).default(''),
  seoDescription: z.string().max(320).default(''),
  published: z.boolean().default(true),
  featuredWidgetId: z.string().max(64).default(''),
  currency: z.enum(['USD', 'EUR', 'GBP', 'AED', 'CAD']).default('USD'),
  templateId: z.enum(['luxury', 'modern', 'minimal', 'corporate', 'agent']).optional(),
  fontPairing: z.enum(['editorial', 'modern', 'geometric', 'classic']).optional(),
  faviconUrl: z.string().max(90_000).optional(),
  heroImageUrl: z.string().max(350_000).optional(),
  heroCtaText: z.string().max(60).optional(),
  featuredHeading: z.string().max(100).optional(),
  footerText: z.string().max(240).optional(),
  navLinks: z
    .array(
      z.object({
        id: z.string().max(40),
        label: z.string().max(40),
        target: z.string().max(80),
        visible: z.boolean(),
      })
    )
    .max(8)
    .optional(),
  sections: z
    .array(
      z.object({
        id: z.string().max(40),
        type: z.enum(['hero', 'featured', 'listings', 'about', 'contact', 'footer']),
        label: z.string().max(60),
        visible: z.boolean(),
      })
    )
    .max(10)
    .optional(),
  socialLinks: z
    .object({
      instagram: z.string().max(200).optional(),
      facebook: z.string().max(200).optional(),
      linkedin: z.string().max(200).optional(),
      youtube: z.string().max(200).optional(),
      twitter: z.string().max(200).optional(),
      whatsapp: z.string().max(200).optional(),
    })
    .optional(),
  publicListings: z
    .array(
      z.object({
        id: z.string().max(128),
        code: z.string().max(32),
        name: z.string().max(120),
        address: z.string().max(240),
        propertyType: z.enum([
          'House', 'Villa', 'Apartment', 'Duplex', 'Penthouse', 'Commercial', 'Land', 'Hotel Room',
        ]),
        price: z.number().nonnegative().finite(),
        status: z.enum(['Available', 'Reserved', 'Sold']),
        bedrooms: z.number().nonnegative().max(500).optional(),
        bathrooms: z.number().nonnegative().max(500).optional(),
        landSize: z.string().max(60).optional(),
        floorArea: z.string().max(60).optional(),
        amenities: z.array(z.string().max(60)).max(25).optional(),
        features: z.array(z.string().max(80)).max(25).optional(),
        featured: z.boolean().optional(),
        published: z.boolean().optional(),
        description: z.string().max(600),
        imageUrl: z.string().max(350_000),
        galleryUrls: z.array(z.string().max(350_000)).max(10).optional(),
      })
    )
    .max(80)
    .default([]),
});

const WidgetChatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  sessionId: z.string().max(80).optional(),
  visitorDomain: z.string().max(160).optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1000) }))
    .max(8)
    .default([]),
});

const WidgetLeadSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).default(''),
  propertyId: z.string().max(128).default(''),
  propertyName: z.string().max(120).default(''),
  preferredDate: z.string().max(40).default(''),
  message: z.string().max(1000).default(''),
  website: z.string().max(200).optional(),
  sessionId: z.string().max(80).optional(),
});

const VerifyDomainSchema = z.object({
  domain: z.string().trim().min(1).max(160),
});

const PricingUpdateSchema = z.object({
  planName: z.string().trim().min(1).max(64),
  setupFee: z.number().nonnegative().max(100_000),
  monthlyFee: z.number().nonnegative().max(50_000),
  includedMessages: z.number().int().nonnegative().max(1_000_000),
  overagePerMessage: z.number().nonnegative().max(10),
});

// ---- PUBLIC HEALTH & DOMAIN ENDPOINTS ----
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'estsetup-api', timestamp: new Date().toISOString() });
});

app.get('/api/domains', (_req, res) => {
  res.json({ domains: getDomainArchitecture() });
});

app.get('/api/pricing', (_req, res) => {
  res.json({ pricing: platformPricing });
});

// ---- AI STATUS ----
app.get('/api/ai/status', (_req, res) => {
  const cfg = getProviderConfig();
  const groqConfigured = Boolean(cfg.groqApiKey);
  const openRouterConfigured = Boolean(cfg.openRouterApiKey);
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );

  const activeProvider = groqConfigured ? 'groq' : openRouterConfigured ? 'openrouter' : 'none';
  const message =
    activeProvider === 'groq'
      ? openRouterConfigured
        ? `Groq primary (${cfg.groqModel}) with OpenRouter fallback (${cfg.openRouterModel}).`
        : `Groq primary (${cfg.groqModel}) configured. Add OPENROUTER_API_KEY for automatic fallback.`
      : activeProvider === 'openrouter'
        ? `OpenRouter (${cfg.openRouterModel}) active. Add GROQ_API_KEY to enable primary Groq inference.`
        : 'Neither GROQ_API_KEY nor OPENROUTER_API_KEY is configured on the server. Add one in environment secrets to enable live AI chat.';

  res.json({
    groqConfigured,
    openRouterConfigured,
    groqModel: cfg.groqModel,
    groqModelRaw: cfg.groqModelRaw,
    openRouterModel: cfg.openRouterModel,
    activeProvider,
    supabaseConfigured,
    message,
  });
});

app.get('/api/ai/diagnostics', async (_req, res) => {
  const cfg = getProviderConfig();
  const groqAvailableModels = cfg.groqApiKey ? await fetchGroqAvailableModels(cfg.groqApiKey) : [];
  const groqCandidates = cfg.groqApiKey ? await resolveGroqModelCandidates(cfg) : [];
  const health = getProviderHealthSnapshot();

  res.json({
    groqConfigured: Boolean(cfg.groqApiKey),
    openRouterConfigured: Boolean(cfg.openRouterApiKey),
    groqModelRaw: cfg.groqModelRaw,
    groqModelNormalized: cfg.groqModel,
    groqCandidates: groqCandidates.slice(0, 6),
    groqAvailableChatModels: groqAvailableModels.slice(0, 12),
    openRouterModel: cfg.openRouterModel,
    supabaseUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supabaseAnonKeyConfigured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    supabaseServiceRoleConfigured: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    totalRequests: health.totalRequests,
    fallbackCount: health.fallbackCount,
    errorCount: health.errorCount,
    avgLatencyMs: health.avgLatencyMs,
  });
});

// ---- INTERNAL BUSINESS ASSISTANT ENDPOINT (strictly separate from public widget) ----
app.post('/api/ai/chat', async (req, res) => {
  try {
    let rateKey = req.ip || 'anonymous';
    if (req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const verified = await verifyBearerToken(req);
        if (verified) rateKey = verified.uid;
      } catch {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }
    }

    if (!checkRateLimit(`internal:${rateKey}`, 25)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait a moment before sending another message.',
      });
      return;
    }

    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid request payload.',
        details: parsed.error.issues.slice(0, 3).map((i) => i.message),
      });
      return;
    }

    // Idempotency protection against accidental double-submission
    if (parsed.data.idempotencyKey) {
      const idem = checkIdempotency(`chat:${rateKey}:${parsed.data.idempotencyKey}`);
      if (idem.duplicate) {
        res.json({ ...(idem.cached as Record<string, unknown>), deduplicated: true });
        return;
      }
    }

    const sanitizedProperties = (parsed.data.properties as Property[]).map((p) => ({
      ...p,
      // Never send inline base64 images into LLM prompts
      imageUrl: p.imageUrl.startsWith('data:') ? '' : p.imageUrl,
    }));

    const result = await runAiWithFallback({
      message: parsed.data.message,
      history: parsed.data.history,
      properties: sanitizedProperties,
      leads: parsed.data.leads as Lead[],
      transactions: parsed.data.transactions as FinancialTransaction[],
      currency: parsed.data.currency,
      preferredModel: parsed.data.preferredModel,
      temperature: parsed.data.temperature,
    });

    const payload = { configured: true, ...result };
    if (parsed.data.idempotencyKey) {
      saveIdempotency(`chat:${rateKey}:${parsed.data.idempotencyKey}`, payload);
    }

    res.json(payload);
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : undefined;
    if (code === 'MISSING_API_KEYS') {
      res.status(503).json({
        configured: false,
        code: 'MISSING_API_KEYS',
        missingKeys: ['GROQ_API_KEY', 'OPENROUTER_API_KEY'],
        error:
          'External AI providers are not configured. Set GROQ_API_KEY (primary) and optionally OPENROUTER_API_KEY (fallback) in server environment variables.',
      });
      return;
    }

    console.error('AI chat orchestration failed:', err instanceof Error ? err.message : err);
    res.status(502).json({
      configured: true,
      code: 'PROVIDER_ERROR',
      error:
        err instanceof Error
          ? err.message
          : 'Unable to reach AI providers right now. No database changes were made.',
    });
  }
});

// ---- PUBLIC WEBSITE AI BOT REGISTRY & ISOLATED ENDPOINTS ----
app.post('/api/widget/register', async (req, res) => {
  try {
    const rateKey = req.ip || 'anonymous';
    if (!checkRateLimit(`reg:${rateKey}`, 40)) {
      res.status(429).json({ error: 'Too many widget updates.' });
      return;
    }

    let ownerUid: string | null = null;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const verified = await verifyBearerToken(req);
        ownerUid = verified?.uid ?? null;
      } catch {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }
    }

    const parsed = WidgetRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid widget configuration.', details: parsed.error.issues.slice(0, 3) });
      return;
    }

    if (!ownerUid && !DEMO_WIDGET_IDS.has(parsed.data.widgetId)) {
      res.status(401).json({ error: 'Authentication required to create or update client chatbots.' });
      return;
    }

    const result = registerWidgetSnapshot(
      {
        ...parsed.data,
        updatedAt: new Date().toISOString(),
      } as PublicWidgetSnapshot,
      ownerUid
    );

    if (!result.ok) {
      res.status(403).json({ error: result.error || 'Forbidden.' });
      return;
    }

    res.json({ ok: true, widgetId: parsed.data.widgetId });
  } catch (err) {
    console.error('Widget register error:', err);
    res.status(500).json({ error: 'Could not sync widget snapshot.' });
  }
});

app.delete('/api/widget/:widgetId', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  let verified;
  try {
    verified = await verifyBearerToken(req);
  } catch {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  if (!verified) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const result = deleteWidgetRecord(widgetId, verified.uid);
  if (!result.ok) {
    res.status(403).json({ error: result.error || 'Forbidden.' });
    return;
  }

  res.json({ ok: true });
});

app.get('/api/widget/:widgetId/config', (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  const record = getWidgetRecord(widgetId);
  if (!record || !record.snapshot.enabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }

  const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
  const domainEval = evaluateDomainAccess(record.snapshot.allowedDomains, originHeader, serverHost, {
    sameOriginBrowser,
  });
  if (!domainEval.allowed) {
    appendSecurityEvent({
      type: 'domain_blocked',
      widgetId,
      origin: domainEval.normalizedOrigin || normalizeDomain(originHeader),
      detail: domainEval.reason,
    });
    res.status(403).json({ error: domainEval.reason });
    return;
  }

  setApprovedCorsOrigin(res, originHeader);
  res.json({
    widget: toSanitizedPublicConfig(record.snapshot),
    metrics: {
      totalConversations: record.totalConversations,
      totalMessages: record.totalMessages,
      totalLeadsCaptured: record.totalLeadsCaptured,
      monthlyMessagesUsed: record.monthlyMessagesUsed,
      monthlyMessageLimit: record.snapshot.monthlyMessageLimit ?? 2000,
      domainVerificationStatus: record.domainVerificationStatus,
      verifiedDomain: record.verifiedDomain,
    },
  });
});

app.post('/api/widget/:widgetId/chat', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  if (!checkRateLimit(`widget:${widgetId}:${req.ip || 'anon'}`, 20)) {
    res.status(429).json({ error: 'Message limit reached. Please wait a moment.' });
    return;
  }

  const snapshot = getWidgetSnapshot(widgetId);
  if (!snapshot || !snapshot.enabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }

  const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
  const domainEval = evaluateDomainAccess(snapshot.allowedDomains, originHeader, serverHost, {
    sameOriginBrowser,
  });
  if (!domainEval.allowed) {
    appendSecurityEvent({
      type: 'domain_blocked',
      widgetId,
      origin: domainEval.normalizedOrigin || normalizeDomain(originHeader),
      detail: domainEval.reason,
    });
    res.status(403).json({ error: domainEval.reason });
    return;
  }
  setApprovedCorsOrigin(res, originHeader);

  const parsed = WidgetChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid message payload.' });
    return;
  }

  const quota = checkWidgetQuota(widgetId);
  if (!quota.allowed) {
    res.status(429).json({
      code: 'QUOTA_EXCEEDED',
      error: `This chatbot has reached its monthly limit (${quota.limit.toLocaleString()} messages).`,
    });
    return;
  }

  const visitorDomain = parsed.data.visitorDomain
    ? normalizeDomain(parsed.data.visitorDomain)
    : domainEval.normalizedOrigin || normalizeDomain(originHeader) || 'direct';

  const cfg = getProviderConfig();
  let replyPayload: {
    provider: string;
    model: string;
    liveAiConfigured: boolean;
    reply: string;
    suggestLeadCapture: boolean;
    matchedPropertyIds: string[];
  };

  if (!cfg.groqApiKey && !cfg.openRouterApiKey) {
    const localReply = buildPublicWidgetLocalReply(snapshot, parsed.data.message);
    replyPayload = {
      provider: 'public_faq_matcher',
      model: 'estsetup-public-lite',
      liveAiConfigured: false,
      ...localReply,
    };
  } else {
    try {
      const aiResult = await runPublicWidgetAiWithFallback({
        widget: snapshot,
        message: parsed.data.message,
        history: parsed.data.history,
      });
      replyPayload = { liveAiConfigured: true, ...aiResult };
    } catch (err) {
      console.error('Public widget AI error:', err instanceof Error ? err.message : err);
      const localReply = buildPublicWidgetLocalReply(snapshot, parsed.data.message);
      replyPayload = {
        provider: 'public_faq_matcher',
        model: 'fallback',
        liveAiConfigured: true,
        ...localReply,
      };
    }
  }

  const matchedProp = replyPayload.matchedPropertyIds[0]
    ? snapshot.publicListings.find((p) => p.id === replyPayload.matchedPropertyIds[0])?.name
    : undefined;

  const tracked = recordVisitorChatTurn({
    widgetId,
    sessionId: parsed.data.sessionId,
    visitorDomain,
    visitorMessage: parsed.data.message,
    assistantReply: replyPayload.reply,
    matchedPropertyName: matchedProp,
  });

  res.json({
    ...replyPayload,
    conversationId: tracked.conversationId,
    totalConversations: tracked.totalConversations,
    totalMessages: tracked.totalMessages,
    monthlyMessagesUsed: quota.used + 1,
    monthlyMessageLimit: quota.limit,
  });
});

app.post('/api/widget/:widgetId/lead', (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }
  if (!checkRateLimit(`lead:${widgetId}:${req.ip || 'anon'}`, 10)) {
    res.status(429).json({ error: 'Too many inquiries submitted. Please try again later.' });
    return;
  }

  const snapshot = getWidgetSnapshot(widgetId);
  if (!snapshot || !snapshot.enabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }

  const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
  const domainEval = evaluateDomainAccess(snapshot.allowedDomains, originHeader, serverHost, {
    sameOriginBrowser,
  });
  if (!domainEval.allowed) {
    appendSecurityEvent({
      type: 'domain_blocked',
      widgetId,
      origin: domainEval.normalizedOrigin || normalizeDomain(originHeader),
      detail: domainEval.reason,
    });
    res.status(403).json({ error: domainEval.reason });
    return;
  }
  setApprovedCorsOrigin(res, originHeader);

  const parsed = WidgetLeadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and email address.' });
    return;
  }

  const result = submitWidgetLead({
    widgetId,
    name: parsed.data.name,
    email: parsed.data.email,
    phone: parsed.data.phone,
    propertyId: parsed.data.propertyId,
    propertyName: parsed.data.propertyName,
    preferredDate: parsed.data.preferredDate,
    message: parsed.data.message,
    origin: domainEval.normalizedOrigin || normalizeDomain(originHeader) || 'direct',
    honeypot: parsed.data.website,
    sessionId: parsed.data.sessionId,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }

  const inboxResult = createOrAppendInquiryThread({
    orgId: result.lead.orgId || 'demo-tenant',
    siteSlug: '',
    widgetId,
    customerName: result.lead.name,
    customerEmail: result.lead.email,
    customerPhone: result.lead.phone,
    propertyId: result.lead.propertyId,
    propertyName: result.lead.propertyName,
    preferredDate: result.lead.preferredDate,
    inquirySource: 'Website Chatbot',
    message: result.lead.message,
    sessionId: parsed.data.sessionId,
  });

  res.status(201).json({
    ok: true,
    leadId: result.lead.id,
    lead: result.lead,
    threadId: inboxResult.thread.id,
    visitorToken: inboxResult.visitorToken,
  });
});

app.get('/api/widget/:widgetId/leads', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  let verified: { uid: string; email: string; emailVerified: boolean } | null = null;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      verified = await verifyBearerToken(req);
    } catch {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
  }

  const isDemo = DEMO_WIDGET_IDS.has(widgetId);
  if (!verified && !isDemo) {
    res.status(401).json({ error: 'Authentication required to access chatbot leads.' });
    return;
  }

  const ownerUid = getWidgetOwner(widgetId);
  if (!isDemo && ownerUid && ownerUid !== verified?.uid) {
    appendSecurityEvent({
      type: 'auth_rejected',
      widgetId,
      detail: `Rejected cross-tenant leads read by ${verified?.uid ?? 'anonymous'} for owner ${ownerUid}.`,
    });
    res.status(403).json({ error: 'Forbidden: you do not own this chatbot.' });
    return;
  }

  res.json({ leads: getWidgetLeads(widgetId) });
});

app.get('/api/widget/:widgetId/conversations', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  let verified: { uid: string; email: string; emailVerified: boolean } | null = null;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      verified = await verifyBearerToken(req);
    } catch {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
  }

  const isDemo = DEMO_WIDGET_IDS.has(widgetId);
  if (!verified && !isDemo) {
    res.status(401).json({ error: 'Authentication required to view visitor conversations.' });
    return;
  }

  const ownerUid = getWidgetOwner(widgetId);
  if (!isDemo && ownerUid && ownerUid !== verified?.uid) {
    appendSecurityEvent({
      type: 'auth_rejected',
      widgetId,
      detail: `Rejected cross-tenant conversations read by ${verified?.uid ?? 'anonymous'} for owner ${ownerUid}.`,
    });
    res.status(403).json({ error: 'Forbidden: you do not own this chatbot.' });
    return;
  }

  res.json({ conversations: getWidgetConversations(widgetId) });
});

app.post('/api/widget/:widgetId/verify', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  let verified: { uid: string; email: string; emailVerified: boolean } | null = null;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      verified = await verifyBearerToken(req);
    } catch {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
  }

  const isDemo = DEMO_WIDGET_IDS.has(widgetId);
  if (!verified && !isDemo) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const ownerUid = getWidgetOwner(widgetId);
  if (!isDemo && ownerUid && ownerUid !== verified?.uid) {
    res.status(403).json({ error: 'Forbidden: you do not own this chatbot.' });
    return;
  }

  const parsed = VerifyDomainSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid domain name (e.g., youragency.com).' });
    return;
  }

  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const verification = await verifyWidgetInstallation({
    widgetId,
    domain: parsed.data.domain,
    serverHost,
  });

  res.json(verification);
});

app.get('/api/security/logs', async (req, res) => {
  let verified: { uid: string; email: string; emailVerified: boolean } | null = null;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      verified = await verifyBearerToken(req);
    } catch {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
  }

  if (!verified) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const requestedIds = String(req.query.widgetIds || '')
    .split(',')
    .map((s) => s.trim())
    .filter((id) => /^[a-zA-Z0-9_-]{6,64}$/.test(id))
    .filter((id) => DEMO_WIDGET_IDS.has(id) || getWidgetOwner(id) === verified?.uid);

  res.json({ logs: getSecurityLogs(requestedIds) });
});

// ---- PUBLIC PROPERTY WEBSITE ENDPOINTS (Multi-tenant /site/:slug & custom domains) ----
app.post('/api/site/register', async (req, res) => {
  try {
    const rateKey = req.ip || 'anonymous';
    if (!checkRateLimit(`sitereg:${rateKey}`, 40)) {
      res.status(429).json({ error: 'Too many website sync requests.' });
      return;
    }

    let ownerUid: string | null = null;
    if (req.headers.authorization?.startsWith('Bearer ')) {
      try {
        const verified = await verifyBearerToken(req);
        ownerUid = verified?.uid ?? null;
      } catch {
        res.status(401).json({ error: 'Invalid authentication token.' });
        return;
      }
    }

    const parsed = SiteRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid property website settings.', details: parsed.error.issues.slice(0, 3) });
      return;
    }

    const cleanSlug = normalizeSiteSlug(parsed.data.slug);
    if (!ownerUid && !DEMO_SITE_SLUGS.has(cleanSlug)) {
      res.status(401).json({ error: 'Authentication required to publish a client property website.' });
      return;
    }

    const result = registerSiteSnapshot(
      {
        ...parsed.data,
        slug: cleanSlug,
        updatedAt: new Date().toISOString(),
      } as PublicSiteSnapshot,
      ownerUid
    );

    if (!result.ok) {
      res.status(403).json({ error: result.error || 'Forbidden.' });
      return;
    }

    res.json({ ok: true, slug: result.slug });
  } catch (err) {
    console.error('Site register error:', err);
    res.status(500).json({ error: 'Could not publish property website.' });
  }
});

app.get('/api/site-by-host', (req, res) => {
  const queryHost = String(req.query.host || '');
  const headerHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const targetHost = queryHost || headerHost;
  const site = getSiteByHost(targetHost);
  if (!site) {
    res.status(404).json({ error: 'No published property website mapped to this host.' });
    return;
  }
  res.json({ site });
});

app.get('/api/site/:slug', (req, res) => {
  const slug = normalizeSiteSlug(req.params.slug || '');
  if (slug.length < 3) {
    res.status(400).json({ error: 'Invalid website slug.' });
    return;
  }
  const site = getSiteSnapshot(slug);
  if (!site) {
    res.status(404).json({ error: 'Property website not found or currently unpublished.' });
    return;
  }
  res.json({ site });
});

app.post('/api/site/:slug/lead', (req, res) => {
  const slug = normalizeSiteSlug(req.params.slug || '');
  if (slug.length < 3) {
    res.status(400).json({ error: 'Invalid website slug.' });
    return;
  }
  if (!checkRateLimit(`sitelead:${slug}:${req.ip || 'anon'}`, 12)) {
    res.status(429).json({ error: 'Too many inquiries submitted. Please try again later.' });
    return;
  }

  const site = getSiteSnapshot(slug);
  if (!site) {
    res.status(404).json({ error: 'Property website not found or unavailable.' });
    return;
  }

  const parsed = WidgetLeadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and email address.' });
    return;
  }

  const targetWidgetId = site.featuredWidgetId || 'est_mercer_demo01';
  const { originHeader } = getRequestOriginAndHost(req);
  const result = submitWidgetLead({
    widgetId: targetWidgetId,
    name: parsed.data.name,
    email: parsed.data.email,
    phone: parsed.data.phone,
    propertyId: parsed.data.propertyId,
    propertyName: parsed.data.propertyName,
    preferredDate: parsed.data.preferredDate,
    message: parsed.data.message,
    origin: normalizeDomain(originHeader) || `${slug}.estsetup.com`,
    honeypot: parsed.data.website,
    sessionId: parsed.data.sessionId,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }

  const inboxResult = createOrAppendInquiryThread({
    orgId: result.lead.orgId || 'demo-tenant',
    siteSlug: slug,
    widgetId: targetWidgetId,
    customerName: result.lead.name,
    customerEmail: result.lead.email,
    customerPhone: result.lead.phone,
    propertyId: result.lead.propertyId,
    propertyName: result.lead.propertyName,
    preferredDate: result.lead.preferredDate,
    inquirySource: 'Property Website',
    message: result.lead.message,
    sessionId: parsed.data.sessionId,
  });

  res.status(201).json({
    ok: true,
    leadId: result.lead.id,
    lead: result.lead,
    threadId: inboxResult.thread.id,
    visitorToken: inboxResult.visitorToken,
  });
});

// ---- PUBLIC VISITOR TWO-WAY MESSAGING ENDPOINTS (token-scoped, strips internal notes) ----
app.get('/api/site/:slug/messages/:threadId', (req, res) => {
  const slug = normalizeSiteSlug(req.params.slug || '');
  const threadId = String(req.params.threadId || '').trim();
  const token = String(req.headers['x-visitor-token'] || req.query.token || '').trim();
  if (!slug || !threadId || !token) {
    res.status(401).json({ error: 'Conversation access token is required.' });
    return;
  }
  const view = getVisitorThreadByToken(slug, threadId, token);
  if (!view) {
    res.status(404).json({ error: 'Conversation not found or invalid access token.' });
    return;
  }
  res.json({ ok: true, thread: view });
});

app.post('/api/site/:slug/messages/:threadId/reply', (req, res) => {
  const slug = normalizeSiteSlug(req.params.slug || '');
  const threadId = String(req.params.threadId || '').trim();
  const token = String(req.headers['x-visitor-token'] || req.body?.visitorToken || '').trim();
  if (!slug || !threadId || !token) {
    res.status(401).json({ error: 'Conversation access token is required.' });
    return;
  }
  if (!checkRateLimit(`vreply:${threadId}`, 20)) {
    res.status(429).json({ error: 'Please wait a moment before sending another message.' });
    return;
  }
  const body = String(req.body?.body || '').trim();
  if (!body || body.length > 2000) {
    res.status(400).json({ error: 'Please enter a message up to 2,000 characters.' });
    return;
  }
  const result = appendVisitorReply({ siteSlug: slug, threadId, visitorToken: token, body });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, thread: result.thread });
});

// ---- OWNER UNIFIED CUSTOMER INBOX ENDPOINTS (strict tenant-scoped auth) ----
const InboxReplySchema = z.object({
  orgId: z.string().max(128).optional(),
  body: z.string().trim().min(1).max(2000),
  channel: z.enum(['website', 'email', 'whatsapp']).default('website'),
  senderName: z.string().max(80).optional(),
  aiAssisted: z.boolean().optional(),
  approvedByOwner: z.boolean().optional(),
});

const InboxPatchSchema = z.object({
  orgId: z.string().max(128).optional(),
  status: z.enum(['open', 'pending', 'replied', 'closed']).optional(),
  leadStatus: z.enum(['NEW', 'CONTACTED', 'FOLLOW_UP', 'QUALIFIED', 'CLOSED', 'LOST']).optional(),
  assignedTo: z.string().max(80).optional(),
  followUpAt: z.string().max(40).optional(),
  markRead: z.boolean().optional(),
  internalNote: z.string().max(1000).optional(),
  authorName: z.string().max(80).optional(),
});

app.get('/api/inbox', async (req, res) => {
  const ctx = await resolveTenantContext(req, String(req.query.orgId || ''));
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  res.json({
    ok: true,
    threads: listInboxThreadsForOrg(ctx.orgId),
    channels: getChannelAvailability(),
  });
});

app.post('/api/inbox/:threadId/reply', async (req, res) => {
  const parsed = InboxReplySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid reply message.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  const result = appendOwnerReply({
    orgId: ctx.orgId,
    threadId: req.params.threadId,
    body: parsed.data.body,
    channel: parsed.data.channel,
    senderName: parsed.data.senderName || 'Property Advisor',
    aiAssisted: parsed.data.aiAssisted,
    approvedByOwner: parsed.data.approvedByOwner !== false,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }
  res.json({ ok: true, thread: result.thread, message: result.message });
});

app.patch('/api/inbox/:threadId', async (req, res) => {
  const parsed = InboxPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid conversation update payload.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  const result = updateInboxThreadMeta({
    orgId: ctx.orgId,
    threadId: req.params.threadId,
    status: parsed.data.status,
    leadStatus: parsed.data.leadStatus,
    assignedTo: parsed.data.assignedTo,
    followUpAt: parsed.data.followUpAt,
    markRead: parsed.data.markRead,
    newInternalNote: parsed.data.internalNote?.trim()
      ? { authorName: parsed.data.authorName || 'Team Member', body: parsed.data.internalNote }
      : undefined,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, thread: result.thread });
});

app.post('/api/inbox/:threadId/ai-suggest', async (req, res) => {
  const ctx = await resolveTenantContext(req, String(req.body?.orgId || ''));
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  const thread = getInboxThreadForOrg(ctx.orgId, req.params.threadId);
  if (!thread) {
    res.status(404).json({ error: 'Conversation not found in your workspace.' });
    return;
  }

  // Strictly pull approved public listings from the tenant's published site/widget
  const siteSnap = thread.siteSlug ? getSiteSnapshot(thread.siteSlug) : null;
  const widgetSnap = thread.widgetId ? getWidgetSnapshot(thread.widgetId) : null;
  const approvedListings =
    siteSnap?.publicListings ?? widgetSnap?.publicListings ?? [];

  const suggestion = await generateInboxAiSuggestion({
    businessName: siteSnap?.businessName || widgetSnap?.businessName || 'Your Real Estate Agency',
    currency: siteSnap?.currency || widgetSnap?.currency || 'USD',
    customerName: thread.customerName,
    propertyName: thread.propertyName,
    preferredDate: thread.preferredDate,
    leadStatus: thread.leadStatus,
    messages: thread.messages.map((m) => ({
      senderRole: m.senderRole,
      senderName: m.senderName,
      body: m.body,
    })),
    approvedPublicListings: approvedListings,
  });

  res.json({ ok: true, suggestion });
});

// ---- EMBEDDABLE LOADER SCRIPT (widget.estsetup.com/embed.js) ----
app.get('/embed.js', (req, res) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').toString().split(',')[0];
  const origin = `${proto}://${host}`;

  const script = `(function() {
  if (window.__ESTSETUP_WIDGET_LOADED__) return;
  window.__ESTSETUP_WIDGET_LOADED__ = true;

  var current = document.currentScript || document.querySelector('script[data-widget-id]');
  if (!current) return;
  var widgetId = (current.getAttribute('data-widget-id') || '').trim();
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    console.warn('[ESTSETUP] Invalid data-widget-id attribute.');
    return;
  }

  var posAttr = current.getAttribute('data-position') === 'bottom-left' ? 'bottom-left' : 'bottom-right';
  var themeAttr = current.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  var colorAttr = current.getAttribute('data-color') || '';

  var baseUrl = ${JSON.stringify(origin)};
  var scriptSrc = current.getAttribute('src') || '';
  try {
    if (scriptSrc.indexOf('http') === 0) {
      baseUrl = new URL(scriptSrc).origin;
    }
  } catch (e) {}

  var container = document.createElement('div');
  container.id = 'estsetup-widget-container';
  var horiz = posAttr === 'bottom-left' ? 'left:20px;right:auto;' : 'right:20px;left:auto;';
  container.style.cssText = 'all:initial;position:fixed;bottom:20px;' + horiz + 'z-index:2147483000;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:' + (posAttr === 'bottom-left' ? 'flex-start' : 'flex-end') + ';';

  var isOpen = false;
  var configError = '';

  var errorNotice = document.createElement('div');
  errorNotice.style.cssText = 'display:none;max-width:300px;margin-bottom:10px;padding:12px 14px;border-radius:12px;border:1px solid #FECACA;background:#FEF2F2;color:#991B1B;font-size:12px;line-height:1.45;box-shadow:0 12px 30px rgba(17,19,24,0.12);';

  var iframe = document.createElement('iframe');
  iframe.title = 'ESTSETUP Website Assistant';
  iframe.src = baseUrl + '/widget/' + encodeURIComponent(widgetId) + '?embed=1&hostOrigin=' + encodeURIComponent(window.location.origin) + '&theme=' + encodeURIComponent(themeAttr) + '&position=' + encodeURIComponent(posAttr);
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  iframe.style.cssText = 'display:none;width:380px;max-width:calc(100vw - 24px);height:560px;max-height:calc(100vh - 104px);border:1px solid #E4E7EB;border-radius:16px;box-shadow:0 20px 50px rgba(17,19,24,0.18);background:#FFFFFF;margin-bottom:12px;';

  var launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.setAttribute('aria-label', 'Open property assistant chat');
  launcher.textContent = 'Chat';
  var bgColor = /^#[0-9a-fA-F]{6}$/.test(colorAttr) ? colorAttr : '#111318';
  launcher.style.cssText = 'display:flex;align-items:center;justify-content:center;height:52px;padding:0 20px;border-radius:999px;border:none;background:' + bgColor + ';color:#FFFFFF;font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(17,19,24,0.24);font-family:inherit;';

  function renderError(msg) {
    configError = msg;
    errorNotice.textContent = msg + ' ';
    var closeSpan = document.createElement('button');
    closeSpan.type = 'button';
    closeSpan.textContent = 'Dismiss';
    closeSpan.style.cssText = 'margin-left:6px;background:none;border:none;color:#991B1B;font-weight:700;text-decoration:underline;cursor:pointer;padding:0;font-size:12px;';
    closeSpan.onclick = function() { errorNotice.style.display = 'none'; };
    errorNotice.appendChild(closeSpan);
  }

  function toggle() {
    if (configError) {
      errorNotice.style.display = errorNotice.style.display === 'block' ? 'none' : 'block';
      return;
    }
    isOpen = !isOpen;
    iframe.style.display = isOpen ? 'block' : 'none';
    launcher.textContent = isOpen ? 'Close' : 'Chat';
    launcher.setAttribute('aria-label', isOpen ? 'Close property assistant chat' : 'Open property assistant chat');
  }

  launcher.addEventListener('click', toggle);
  window.addEventListener('message', function(event) {
    if (event.origin !== baseUrl) return;
    if (event.data && event.data.type === 'ESTSETUP_WIDGET_CLOSE' && isOpen) {
      toggle();
    }
  });

  fetch(baseUrl + '/api/widget/' + encodeURIComponent(widgetId) + '/config', { credentials: 'omit' })
    .then(function(r) { return r.json().then(function(d) { return { ok: r.ok, data: d }; }); })
    .then(function(res) {
      if (!res.ok || !res.data || !res.data.widget) {
        renderError((res.data && res.data.error) || 'Chatbot is unavailable on this domain.');
        return;
      }
      var w = res.data.widget;
      if (w.brandColor && /^#[0-9a-fA-F]{6}$/.test(w.brandColor) && !colorAttr) {
        launcher.style.background = w.brandColor;
      }
      if (w.botName) {
        launcher.textContent = w.botName.slice(0, 18);
      }
    })
    .catch(function() {
      renderError('Unable to connect to ESTSETUP assistant service.');
    });

  container.appendChild(errorNotice);
  container.appendChild(iframe);
  container.appendChild(launcher);
  document.body.appendChild(container);
})();`;

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.send(script);
});

// ---- PROTECTED PLATFORM ADMIN ENDPOINTS ----
app.get('/api/admin/overview', async (req, res) => {
  let authorized = false;
  try {
    const verified = await verifyBearerToken(req);
    if (verified && verified.emailVerified && PLATFORM_ADMIN_EMAILS.has(verified.email)) {
      authorized = true;
    }
  } catch {
    authorized = false;
  }

  const health = getProviderHealthSnapshot();
  const estimatedInfraCostMonthly = authorized
    ? 42 + Math.round(health.totalRequests * 0.002 * 100) / 100
    : 0;

  res.json({
    authorized,
    platformAdminsConfigured: PLATFORM_ADMIN_EMAILS.size > 0,
    pricing: platformPricing,
    providerHealth: authorized
      ? health
      : {
          groqConfigured: health.groqConfigured,
          openRouterConfigured: health.openRouterConfigured,
          groqModel: health.groqModel,
          openRouterModel: health.openRouterModel,
          totalRequests: 0,
          fallbackCount: 0,
          errorCount: 0,
          avgLatencyMs: 0,
          recentEvents: [],
        },
    domains: getDomainArchitecture(),
    estimatedInfraCostMonthly,
  });
});

app.post('/api/admin/pricing', async (req, res) => {
  try {
    const verified = await verifyBearerToken(req);
    if (!verified || !verified.emailVerified || !PLATFORM_ADMIN_EMAILS.has(verified.email)) {
      res.status(403).json({ error: 'Platform administrator access required.' });
      return;
    }
  } catch {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = PricingUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid pricing values.' });
    return;
  }

  platformPricing = parsed.data;
  res.json({ ok: true, pricing: platformPricing });
});

// ---- BUSINESS CARE AI, CONSULTATIONS, TELEMETRY & CUSTOMER SUCCESS ----

async function resolveTenantContext(
  req: express.Request,
  requestedOrgId?: string
): Promise<
  | { ok: true; orgId: string; uid: string | null; email: string; isAdmin: boolean }
  | { ok: false; status: number; error: string }
> {
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      const verified = await verifyBearerToken(req);
      if (!verified) {
        return { ok: false, status: 401, error: 'Invalid authentication token.' };
      }
      const isAdmin = Boolean(verified.emailVerified && PLATFORM_ADMIN_EMAILS.has(verified.email));
      const cleanReq = (requestedOrgId || '').trim();
      if (cleanReq && cleanReq !== verified.uid && !isAdmin) {
        appendSecurityEvent({
          type: 'auth_rejected',
          detail: `Cross-tenant access rejected for ${verified.uid} targeting ${cleanReq}.`,
        });
        return { ok: false, status: 403, error: 'Forbidden: cross-tenant organization access denied.' };
      }
      return {
        ok: true,
        orgId: cleanReq || verified.uid,
        uid: verified.uid,
        email: verified.email,
        isAdmin,
      };
    } catch {
      return { ok: false, status: 401, error: 'Invalid authentication token.' };
    }
  }

  const cleanReq = (requestedOrgId || 'demo-tenant').trim();
  if (cleanReq !== 'demo-tenant') {
    return { ok: false, status: 401, error: 'Authentication required for organization records.' };
  }
  return { ok: true, orgId: 'demo-tenant', uid: null, email: '', isAdmin: false };
}

const ConsultationCreateSchema = z.object({
  orgId: z.string().max(128).optional(),
  businessName: z.string().trim().min(1).max(120),
  requesterName: z.string().trim().min(1).max(120),
  requesterEmail: z.string().trim().email().max(160),
  requesterPhone: z.string().max(40).default(''),
  category: z.enum([
    'Onboarding & First Setup',
    'Property Portfolio & Pricing',
    'Branded Website & Domain',
    'Lead Follow-Up & Conversion',
    'Sales & Financial Tracking',
    'Technical Support',
  ]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeSlot: z.string().min(3).max(16),
  timezone: z.string().max(64).default('UTC'),
  notes: z.string().max(1200).default(''),
});

const ConsultationPatchSchema = z.object({
  orgId: z.string().max(128).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timeSlot: z.string().min(3).max(16).optional(),
  timezone: z.string().max(64).optional(),
  notes: z.string().max(1200).optional(),
  status: z.enum(['requested', 'confirmed', 'rescheduled', 'completed', 'cancelled']).optional(),
});

const SupportCaseCreateSchema = z.object({
  orgId: z.string().max(128).optional(),
  businessName: z.string().trim().min(1).max(120),
  contactEmail: z.string().max(160).default(''),
  category: z.enum([
    'Repeated Technical Failures',
    'Incomplete Onboarding',
    'Operational Issue',
    'Customer Assistance Request',
    'Unresolved Portfolio Alert',
  ]),
  severity: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  title: z.string().trim().min(2).max(180),
  supportingEvidence: z.array(z.string().max(240)).max(15).default([]),
  recommendedNextAction: z.string().max(500).default('Review case details and respond to customer.'),
  linkedIssueId: z.string().max(128).optional(),
});

const BusinessCareGuideSchema = z.object({
  question: z.string().trim().min(1).max(1000),
  currentRoute: z.string().max(40).default('home'),
  businessName: z.string().max(120).default('Your Business'),
  overallStatus: z.enum(['Strong', 'Needs Attention', 'Critical']).default('Needs Attention'),
  onboardingCompletionPercent: z.number().min(0).max(100).default(0),
  openIssues: z
    .array(
      z.object({
        title: z.string().max(180),
        severity: z.string().max(20),
        recommendedAction: z.string().max(500),
        targetRoute: z.string().max(40),
        evidenceCount: z.number().int().nonnegative(),
      })
    )
    .max(12)
    .default([]),
  nextMilestone: z
    .object({
      title: z.string().max(140),
      plainSummary: z.string().max(260),
      targetRoute: z.string().max(40),
      actionLabel: z.string().max(60),
    })
    .nullable()
    .optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(1000) }))
    .max(8)
    .default([]),
});

const HealthSyncSchema = z.object({
  orgId: z.string().max(128).optional(),
  businessName: z.string().max(120),
  ownerName: z.string().max(100),
  contactEmail: z.string().max(160),
  overallStatus: z.enum(['Strong', 'Needs Attention', 'Critical']),
  onboardingCompletionPercent: z.number().min(0).max(100),
  openIssuesCount: z.number().int().nonnegative().max(100),
  criticalCount: z.number().int().nonnegative().max(100),
  highCount: z.number().int().nonnegative().max(100),
  unfollowedLeadsCount: z.number().int().nonnegative().max(500),
  errorCount7d: z.number().int().nonnegative().max(500),
  allowSupportDiagnostics: z.boolean(),
  monitoringDisclosedAt: z.string().max(64),
  topSignals: z
    .array(
      z.object({
        ruleKey: z.string().max(80),
        severity: z.enum(['critical', 'high', 'medium', 'low']),
        title: z.string().max(180),
        category: z.string().max(64),
        evidenceCount: z.number().int().nonnegative(),
        recommendedAction: z.string().max(400),
      })
    )
    .max(8)
    .default([]),
});

const TelemetryErrorSchema = z.object({
  orgId: z.string().max(128).optional(),
  surface: z.string().trim().min(1).max(80),
  errorCode: z.string().trim().min(1).max(64),
  message: z.string().trim().min(1).max(300),
  businessName: z.string().max(120).optional(),
  contactEmail: z.string().max(160).optional(),
});

const AdminSupportCasePatchSchema = z.object({
  status: z.enum(['open', 'in_review', 'waiting_customer', 'resolved']).optional(),
  assignedRep: z.string().max(100).optional(),
  humanVerified: z.boolean().optional(),
  recommendedNextAction: z.string().max(500).optional(),
  note: z.string().max(400).optional(),
});

const AdminConsultationPatchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  timeSlot: z.string().min(3).max(16).optional(),
  status: z.enum(['requested', 'confirmed', 'rescheduled', 'completed', 'cancelled']).optional(),
  assignedSpecialist: z.string().max(100).optional(),
  videoMeetingUrl: z.string().max(300).optional(),
});

app.get('/api/consultations/slots', (req, res) => {
  const date = String(req.query.date || '').trim();
  const tz = String(req.query.tz || 'UTC').trim().slice(0, 64);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: 'Provide a valid date in YYYY-MM-DD format.' });
    return;
  }
  res.json({ date, timezone: tz, slots: getConsultationSlots(date, tz) });
});

app.get('/api/consultations', async (req, res) => {
  const ctx = await resolveTenantContext(req, String(req.query.orgId || ''));
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  res.json({ consultations: listConsultationsForOrg(ctx.orgId) });
});

app.post('/api/consultations', async (req, res) => {
  const parsed = ConsultationCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required booking fields.', details: parsed.error.issues.slice(0, 3) });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  if (!checkRateLimit(`cons:${ctx.orgId}`, 15)) {
    res.status(429).json({ error: 'Too many booking requests. Please wait a moment.' });
    return;
  }

  const result = createConsultationBooking({
    orgId: ctx.orgId,
    businessName: parsed.data.businessName,
    requesterName: parsed.data.requesterName,
    requesterEmail: parsed.data.requesterEmail,
    requesterPhone: parsed.data.requesterPhone,
    category: parsed.data.category,
    date: parsed.data.date,
    timeSlot: parsed.data.timeSlot,
    timezone: parsed.data.timezone,
    notes: parsed.data.notes,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.status(201).json({ ok: true, booking: result.booking });
});

app.patch('/api/consultations/:bookingId', async (req, res) => {
  const parsed = ConsultationPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid reschedule or cancellation payload.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }

  const result = updateConsultationBooking({
    bookingId: req.params.bookingId,
    callerOrgId: ctx.orgId,
    isPlatformAdmin: false,
    date: parsed.data.date,
    timeSlot: parsed.data.timeSlot,
    timezone: parsed.data.timezone,
    notes: parsed.data.notes,
    status: parsed.data.status,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, booking: result.booking });
});

app.get('/api/support-cases', async (req, res) => {
  const ctx = await resolveTenantContext(req, String(req.query.orgId || ''));
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  res.json({
    cases: listSupportCasesForOrg(ctx.orgId),
    errorEvents: listErrorEventsForOrg(ctx.orgId),
  });
});

app.post('/api/support-cases', async (req, res) => {
  const parsed = SupportCaseCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a clear title and category for assistance.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  if (!checkRateLimit(`case:${ctx.orgId}`, 12)) {
    res.status(429).json({ error: 'Too many support requests sent recently.' });
    return;
  }

  const supportCase = createCustomerSupportCase({
    orgId: ctx.orgId,
    businessName: parsed.data.businessName,
    contactEmail: parsed.data.contactEmail,
    category: parsed.data.category,
    severity: parsed.data.severity,
    title: parsed.data.title,
    supportingEvidence: parsed.data.supportingEvidence,
    recommendedNextAction: parsed.data.recommendedNextAction,
    linkedIssueId: parsed.data.linkedIssueId,
    origin: 'customer_request',
  });
  res.status(201).json({ ok: true, supportCase });
});

app.post('/api/business-care/guide', async (req, res) => {
  const parsed = BusinessCareGuideSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please ask a clear question.' });
    return;
  }
  const rateKey = req.ip || 'care-anon';
  if (!checkRateLimit(`careguide:${rateKey}`, 25)) {
    res.status(429).json({ error: 'Please wait a moment before asking another question.' });
    return;
  }

  const result = await runBusinessCareCoachWithFallback(parsed.data);
  res.json({ ok: true, ...result });
});

app.post('/api/business-care/health-sync', async (req, res) => {
  const parsed = HealthSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid health sync payload.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }

  const synced = syncTenantHealthSnapshot({
    orgId: ctx.orgId,
    businessName: parsed.data.businessName,
    ownerName: parsed.data.ownerName,
    contactEmail: parsed.data.contactEmail,
    overallStatus: parsed.data.overallStatus,
    onboardingCompletionPercent: parsed.data.onboardingCompletionPercent,
    openIssuesCount: parsed.data.openIssuesCount,
    criticalCount: parsed.data.criticalCount,
    highCount: parsed.data.highCount,
    unfollowedLeadsCount: parsed.data.unfollowedLeadsCount,
    errorCount7d: parsed.data.errorCount7d,
    allowSupportDiagnostics: parsed.data.allowSupportDiagnostics,
    monitoringDisclosedAt: parsed.data.monitoringDisclosedAt,
    topSignals: parsed.data.topSignals,
    lastSyncedAt: new Date().toISOString(),
  });
  res.json({ ok: true, flaggedCount: synced.autoFlaggedCases.length });
});

app.post('/api/telemetry/error', async (req, res) => {
  const parsed = TelemetryErrorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid error event.' });
    return;
  }
  const ctx = await resolveTenantContext(req, parsed.data.orgId);
  if (!ctx.ok) {
    res.status(ctx.status).json({ error: ctx.error });
    return;
  }
  if (!checkRateLimit(`err:${ctx.orgId}`, 30)) {
    res.status(429).json({ error: 'Error telemetry rate limit reached.' });
    return;
  }

  const result = recordAppErrorEvent({
    orgId: ctx.orgId,
    surface: parsed.data.surface,
    errorCode: parsed.data.errorCode,
    message: parsed.data.message,
    businessName: parsed.data.businessName,
    contactEmail: parsed.data.contactEmail,
  });
  res.status(201).json({ ok: true, event: result.event, escalated: Boolean(result.escalatedCase) });
});

app.get('/api/admin/customer-success', async (req, res) => {
  try {
    const verified = await verifyBearerToken(req);
    if (!verified || !verified.emailVerified || !PLATFORM_ADMIN_EMAILS.has(verified.email)) {
      res.status(403).json({ error: 'Platform administrator access required.' });
      return;
    }
    res.json({ ok: true, ...getCustomerSuccessOverview(verified.email) });
  } catch {
    res.status(401).json({ error: 'Authentication required.' });
  }
});

app.patch('/api/admin/support-cases/:caseId', async (req, res) => {
  let verified;
  try {
    verified = await verifyBearerToken(req);
    if (!verified || !verified.emailVerified || !PLATFORM_ADMIN_EMAILS.has(verified.email)) {
      res.status(403).json({ error: 'Platform administrator access required.' });
      return;
    }
  } catch {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = AdminSupportCasePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid support case update.' });
    return;
  }

  const result = updateSupportCaseByAdmin({
    caseId: req.params.caseId,
    adminEmail: verified.email,
    ...parsed.data,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, supportCase: result.supportCase });
});

app.patch('/api/admin/consultations/:bookingId', async (req, res) => {
  let verified;
  try {
    verified = await verifyBearerToken(req);
    if (!verified || !verified.emailVerified || !PLATFORM_ADMIN_EMAILS.has(verified.email)) {
      res.status(403).json({ error: 'Platform administrator access required.' });
      return;
    }
  } catch {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const parsed = AdminConsultationPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid consultation update payload.' });
    return;
  }

  const result = updateConsultationBooking({
    bookingId: req.params.bookingId,
    callerOrgId: null,
    isPlatformAdmin: true,
    adminEmail: verified.email,
    ...parsed.data,
  });
  if (!result.ok) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, booking: result.booking });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`ESTSETUP server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
