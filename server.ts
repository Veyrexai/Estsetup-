import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  fetchGroqAvailableModels,
  getProviderConfig,
  getProviderHealthSnapshot,
  resolveGroqModelCandidates,
  runAiWithFallback,
  runPublicWidgetAiWithFallback,
} from './server/aiProvider.ts';
import {
  addWidgetLead,
  buildPublicWidgetLocalReply,
  checkIdempotency,
  getWidgetLeads,
  getWidgetOwner,
  getWidgetSnapshot,
  isDomainAllowed,
  normalizeDomain,
  registerWidgetSnapshot,
  saveIdempotency,
} from './server/widgetRegistry.ts';
import type { FinancialTransaction, Lead, Property, PublicWidgetSnapshot } from './src/types/domain.ts';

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
  welcomeMessage: z.string().trim().min(1).max(500),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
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
        description: z.string().max(600),
        imageUrl: z.string().max(350_000),
      })
    )
    .max(60)
    .default([]),
});

const WidgetChatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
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

app.get('/api/widget/:widgetId/config', (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  const snapshot = getWidgetSnapshot(widgetId);
  if (!snapshot || !snapshot.enabled) {
    res.status(404).json({ error: 'Widget not found or currently disabled.' });
    return;
  }

  const origin = (req.headers.origin || req.headers.referer || '').toString();
  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (!isDomainAllowed(snapshot.allowedDomains, origin, serverHost)) {
    res.status(403).json({
      error: `Domain "${normalizeDomain(origin)}" is not in this widget's allowed domains list.`,
    });
    return;
  }

  // Explicitly allow embedding only from approved origin when cross-origin
  if (origin) {
    try {
      res.setHeader('Access-Control-Allow-Origin', new URL(origin).origin);
      res.setHeader('Vary', 'Origin');
    } catch {
      // Ignore malformed origin header
    }
  }

  res.json({ widget: snapshot });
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

  const origin = (req.headers.origin || req.headers.referer || '').toString();
  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (!isDomainAllowed(snapshot.allowedDomains, origin, serverHost)) {
    res.status(403).json({ error: 'Origin domain not authorized for this widget.' });
    return;
  }

  const parsed = WidgetChatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid message payload.' });
    return;
  }

  const cfg = getProviderConfig();
  if (!cfg.groqApiKey && !cfg.openRouterApiKey) {
    // Public widget gracefully falls back to strict public FAQ + listing matcher (zero internal access!)
    const localReply = buildPublicWidgetLocalReply(snapshot, parsed.data.message);
    res.json({
      provider: 'public_faq_matcher',
      model: 'estsetup-public-lite',
      liveAiConfigured: false,
      ...localReply,
    });
    return;
  }

  try {
    const aiResult = await runPublicWidgetAiWithFallback({
      widget: snapshot,
      message: parsed.data.message,
      history: parsed.data.history,
    });
    res.json({ liveAiConfigured: true, ...aiResult });
  } catch (err) {
    console.error('Public widget AI error:', err instanceof Error ? err.message : err);
    const localReply = buildPublicWidgetLocalReply(snapshot, parsed.data.message);
    res.json({
      provider: 'public_faq_matcher',
      model: 'fallback',
      liveAiConfigured: true,
      ...localReply,
    });
  }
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

  const originHeader = (req.headers.origin || req.headers.referer || '').toString();
  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  if (!isDomainAllowed(snapshot.allowedDomains, originHeader, serverHost)) {
    res.status(403).json({ error: 'Origin domain not authorized to submit inquiries for this widget.' });
    return;
  }

  const parsed = WidgetLeadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid name and email address.' });
    return;
  }

  const origin = normalizeDomain((req.headers.origin || req.headers.referer || 'direct').toString());
  const submission = {
    id: `wlead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    widgetId,
    ...parsed.data,
    origin,
    createdAt: new Date().toISOString(),
  };
  addWidgetLead(submission);
  res.status(201).json({ ok: true, leadId: submission.id });
});

app.get('/api/widget/:widgetId/leads', async (req, res) => {
  const widgetId = req.params.widgetId;
  if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
    res.status(400).json({ error: 'Invalid widget ID.' });
    return;
  }

  let requesterUid: string | null = null;
  if (req.headers.authorization?.startsWith('Bearer ')) {
    try {
      const verified = await verifyBearerToken(req);
      requesterUid = verified?.uid ?? null;
    } catch {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
  }

  const ownerUid = getWidgetOwner(widgetId);
  if (ownerUid && ownerUid !== requesterUid) {
    res.status(403).json({ error: 'Forbidden: you do not own this widget.' });
    return;
  }

  res.json({ leads: getWidgetLeads(widgetId) });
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

  var baseUrl = ${JSON.stringify(origin)};
  var scriptSrc = current.getAttribute('src') || '';
  try {
    if (scriptSrc.indexOf('http') === 0) {
      baseUrl = new URL(scriptSrc).origin;
    }
  } catch (e) {}

  var container = document.createElement('div');
  container.id = 'estsetup-widget-container';
  container.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:2147483000;font-family:system-ui,-apple-system,sans-serif;';

  var isOpen = false;
  var iframe = document.createElement('iframe');
  iframe.title = 'ESTSETUP Website Assistant';
  iframe.src = baseUrl + '/widget/' + encodeURIComponent(widgetId) + '?embed=1';
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms');
  iframe.style.cssText = 'display:none;width:380px;max-width:calc(100vw - 32px);height:560px;max-height:calc(100vh - 104px);border:1px solid #E4E7EB;border-radius:16px;box-shadow:0 20px 50px rgba(17,19,24,0.18);background:#FFFFFF;margin-bottom:12px;';

  var launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.setAttribute('aria-label', 'Open property assistant chat');
  launcher.textContent = 'Chat';
  launcher.style.cssText = 'display:flex;align-items:center;justify-content:center;height:52px;padding:0 20px;border-radius:999px;border:none;background:#111318;color:#FFFFFF;font-size:14px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(17,19,24,0.24);margin-left:auto;';

  function toggle() {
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
