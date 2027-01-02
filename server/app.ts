import express from 'express';
import { z } from 'zod';
import {
  fetchGroqAvailableModels,
  generateInboxAiSuggestion,
  getProviderConfig,
  getProviderHealthSnapshot,
  resolveGroqModelCandidates,
  runAiWithFallback,
  runBusinessCareCoachWithFallback,
  runPublicWidgetAiWithFallback,
  validateAiConfiguration,
} from './aiProvider.ts';
import {
  getFirebaseAdminAuth,
  getStoreBackendInfo,
} from './firestoreBackend.ts';
import {
  appendOwnerReply,
  appendVisitorReply,
  createOrAppendInquiryThread,
  getChannelAvailability,
  getInboxThreadForOrg,
  getVisitorThreadByToken,
  listInboxThreadsForOrg,
  updateInboxThreadMeta,
} from './inboxStore.ts';
import {
  appendAdminAudit,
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
} from './businessCareStore.ts';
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
} from './widgetRegistry.ts';
import {
  appendSecurityEvent,
  awaitPendingStoreFlush,
  flushPersistentStore,
  getPersistentStore,
  getStoreHealth,
  hydrateStoreIfConfigured,
  type PlatformPricingConfig,
} from './persistentStore.ts';
import type {
  FinancialTransaction,
  Lead,
  Property,
  PublicSiteSnapshot,
  PublicWidgetSnapshot,
} from '../src/types/domain.ts';

export interface VerifiedIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export type TokenVerifier = (token: string) => Promise<VerifiedIdentity>;

export interface CreateAppOptions {
  verifyToken?: TokenVerifier;
  runAi?: typeof runAiWithFallback;
  runCareCoach?: typeof runBusinessCareCoachWithFallback;
  runWidgetAi?: typeof runPublicWidgetAiWithFallback;
}

const DEFAULT_PRICING: PlatformPricingConfig = {
  planName: process.env.PLAN_NAME || 'Executive Portfolio',
  setupFee: Number(process.env.PLAN_SETUP_FEE || 1200),
  monthlyFee: Number(process.env.PLAN_MONTHLY_FEE || 450),
  includedMessages: Number(process.env.PLAN_INCLUDED_MESSAGES || 2000),
  overagePerMessage: Number(process.env.PLAN_OVERAGE_RATE || 0.08),
};

function getPlatformPricing(): PlatformPricingConfig {
  const store = getPersistentStore();
  return store.platformPricing ?? {
    planName: process.env.PLAN_NAME || DEFAULT_PRICING.planName,
    setupFee: Number(process.env.PLAN_SETUP_FEE || DEFAULT_PRICING.setupFee),
    monthlyFee: Number(process.env.PLAN_MONTHLY_FEE || DEFAULT_PRICING.monthlyFee),
    includedMessages: Number(process.env.PLAN_INCLUDED_MESSAGES || DEFAULT_PRICING.includedMessages),
    overagePerMessage: Number(process.env.PLAN_OVERAGE_RATE || DEFAULT_PRICING.overagePerMessage),
  };
}

function getPlatformAdminEmails(): Set<string> {
  return new Set(
    (process.env.PLATFORM_ADMIN_EMAILS || 'buyern16@gmail.com')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function isPlatformAdmin(identity: VerifiedIdentity | null): boolean {
  if (!identity || !identity.emailVerified) return false;
  return getPlatformAdminEmails().has(identity.email.toLowerCase());
}

async function defaultVerifyToken(token: string): Promise<VerifiedIdentity> {
  const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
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
  bedrooms: z.number().nonnegative().max(500).optional(),
  bathrooms: z.number().nonnegative().max(500).optional(),
  landSize: z.string().max(60).optional(),
  floorArea: z.string().max(60).optional(),
  amenities: z.array(z.string().max(60)).max(25).optional(),
  features: z.array(z.string().max(80)).max(25).optional(),
  featured: z.boolean().optional(),
  published: z.boolean().optional(),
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
  orgId: z.string().max(128).optional(),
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

function getRequestOriginAndHost(req: express.Request) {
  const originHeader = (req.headers.origin || req.headers.referer || '').toString();
  const serverHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  const secFetchSite = (req.headers['sec-fetch-site'] || '').toString().toLowerCase();
  const sameOriginBrowser = secFetchSite === 'same-origin' || secFetchSite === 'same-site';
  return { originHeader, serverHost, sameOriginBrowser };
}

function setApprovedCorsOrigin(res: express.Response, originHeader: string, methods = 'GET, POST, OPTIONS') {
  if (!originHeader) return;
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
    res.setHeader('Access-Control-Allow-Origin', parsed.origin);
    res.setHeader('Access-Control-Allow-Methods', methods);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-visitor-token');
    res.setHeader('Vary', 'Origin');
  } catch {
    // Ignore malformed origin header
  }
}

export function createApp(options: CreateAppOptions = {}) {
  const verifyToken = options.verifyToken ?? defaultVerifyToken;
  const runAi = options.runAi ?? runAiWithFallback;
  const runCareCoach = options.runCareCoach ?? runBusinessCareCoachWithFallback;
  const runWidgetAi = options.runWidgetAi ?? runPublicWidgetAiWithFallback;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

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

  // Baseline security headers & canonical redirects
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const reqPath = req.path || '';
    if (!reqPath.startsWith('/widget/') && !reqPath.startsWith('/site/')) {
      res.setHeader('X-Frame-Options', 'DENY');
    }

    const host = (req.headers['x-forwarded-host'] || req.headers.host || '')
      .toString()
      .split(',')[0]
      .split(':')[0]
      .toLowerCase();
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

  // Ensure Firestore store is hydrated on API requests when configured
  app.use('/api', async (_req, _res, next) => {
    try {
      await hydrateStoreIfConfigured();
    } catch (err) {
      console.error('[ESTSETUP] Store hydration middleware error:', err instanceof Error ? err.message : err);
    }
    next();
  });

  async function verifyBearerToken(req: express.Request): Promise<VerifiedIdentity | null> {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;
    return verifyToken(token);
  }

  async function requireAuth(req: express.Request, res: express.Response): Promise<VerifiedIdentity | null> {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in and try again.' });
      return null;
    }
    try {
      const verified = await verifyBearerToken(req);
      if (!verified || !verified.uid) {
        res.status(401).json({ error: 'Invalid or expired authentication token.' });
        return null;
      }
      return verified;
    } catch {
      appendSecurityEvent({
        type: 'auth_rejected',
        detail: `Invalid bearer token rejected on ${req.method} ${req.path}.`,
      });
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return null;
    }
  }

  async function requireAdmin(req: express.Request, res: express.Response): Promise<VerifiedIdentity | null> {
    const verified = await requireAuth(req, res);
    if (!verified) return null;
    if (!isPlatformAdmin(verified)) {
      appendSecurityEvent({
        type: 'auth_rejected',
        detail: `Non-admin access rejected for ${verified.uid} (${verified.email || 'no-email'}) on ${req.method} ${req.path}.`,
      });
      res.status(403).json({ error: 'Platform administrator access required.' });
      return null;
    }
    return verified;
  }

  async function resolveAuthenticatedTenant(
    req: express.Request,
    res: express.Response,
    requestedOrgId?: string,
    auditAction?: string
  ): Promise<{ orgId: string; uid: string; email: string; isAdmin: boolean } | null> {
    const verified = await requireAuth(req, res);
    if (!verified) return null;

    const admin = isPlatformAdmin(verified);
    const cleanReq = (requestedOrgId || '').trim();
    if (cleanReq && cleanReq !== verified.uid && !admin) {
      appendSecurityEvent({
        type: 'auth_rejected',
        detail: `Cross-tenant access rejected for ${verified.uid} targeting ${cleanReq} on ${req.method} ${req.path}.`,
      });
      res.status(403).json({ error: 'Forbidden: cross-tenant organization access denied.' });
      return null;
    }

    const effectiveOrgId = cleanReq || verified.uid;
    if (admin && cleanReq && cleanReq !== verified.uid && auditAction) {
      appendAdminAudit({
        adminEmail: verified.email,
        action: auditAction,
        targetOrgId: effectiveOrgId,
        detail: `Platform admin accessed ${req.method} ${req.path} for tenant ${effectiveOrgId}.`,
      });
    }

    return {
      orgId: effectiveOrgId,
      uid: verified.uid,
      email: verified.email,
      isAdmin: admin,
    };
  }

  // CORS preflight for public widget endpoints (strict allowlist, no wildcard *)
  app.options(/^\/api\/widget\/[a-zA-Z0-9_-]{6,64}\/(config|chat|lead)$/, (req, res) => {
    const widgetId = req.path.split('/')[3] || '';
    const record = getWidgetRecord(widgetId);
    if (!record || !record.snapshot.enabled) {
      res.status(404).end();
      return;
    }
    const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
    const domainEval = evaluateDomainAccess(record.snapshot.allowedDomains, originHeader, serverHost, {
      sameOriginBrowser,
    });
    if (!domainEval.allowed) {
      res.status(403).end();
      return;
    }
    setApprovedCorsOrigin(res, originHeader, 'GET, POST, OPTIONS');
    res.status(204).end();
  });

  // CORS preflight for public property site endpoints (strict allowlist, no wildcard *)
  app.options(/^\/api\/site\/[a-z0-9-]{3,60}\/(lead|messages(\/.*)?)$/, (req, res) => {
    const slug = normalizeSiteSlug(req.path.split('/')[3] || '');
    const site = getSiteSnapshot(slug);
    if (!site) {
      res.status(404).end();
      return;
    }
    const linkedWidget = site.featuredWidgetId ? getWidgetSnapshot(site.featuredWidgetId) : null;
    const allowlist = [
      site.customDomain,
      `${site.slug}.estsetup.com`,
      ...(linkedWidget?.allowedDomains ?? []),
    ].filter(Boolean);
    const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
    const domainEval = evaluateDomainAccess(allowlist, originHeader, serverHost, {
      sameOriginBrowser,
    });
    if (!domainEval.allowed) {
      res.status(403).end();
      return;
    }
    setApprovedCorsOrigin(res, originHeader, 'GET, POST, OPTIONS');
    res.status(204).end();
  });

  // ---- PUBLIC HEALTH, DOMAIN & PRICING ENDPOINTS ----
  app.get('/api/health', (_req, res) => {
    const backend = getStoreBackendInfo();
    res.json({
      ok: true,
      service: 'estsetup-api',
      storageMode: backend.mode,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/domains', (_req, res) => {
    res.json({ domains: getDomainArchitecture() });
  });

  app.get('/api/pricing', (_req, res) => {
    res.json({ pricing: getPlatformPricing() });
  });

  // ---- AI STATUS (non-sensitive summary only; NEVER exposes API keys) ----
  app.get('/api/ai/status', (_req, res) => {
    const cfg = getProviderConfig();
    const validation = validateAiConfiguration(cfg);
    const groqConfigured = Boolean(cfg.groqApiKey);
    const openRouterConfigured = Boolean(cfg.openRouterApiKey);
    const activeProvider = validation.activeProvider;
    const message = validation.configError
      ? validation.configError
      : activeProvider === 'groq'
        ? openRouterConfigured
          ? 'Primary and fallback AI providers are configured.'
          : 'Primary AI provider is configured. Add OPENROUTER_API_KEY for automatic fallback.'
        : activeProvider === 'openrouter'
          ? 'Fallback AI provider is active. Add GROQ_API_KEY for primary inference.'
          : 'Live AI providers are not configured on the server.';

    res.json({
      groqConfigured,
      openRouterConfigured,
      groqModel: cfg.groqModel || null,
      openRouterModel: cfg.openRouterModel || null,
      modelConfigured: validation.modelConfigured,
      toolCallingSupported: validation.toolCallingSupported,
      configError: validation.configError,
      activeProvider,
      message,
    });
  });

  // ---- PROTECTED ADMIN AI DIAGNOSTICS ----
  app.get('/api/ai/diagnostics', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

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
      storage: getStoreHealth(),
      totalRequests: health.totalRequests,
      fallbackCount: health.fallbackCount,
      errorCount: health.errorCount,
      avgLatencyMs: health.avgLatencyMs,
    });
  });

  // ---- INTERNAL BUSINESS ASSISTANT ENDPOINT (mandatory auth + tenant isolation) ----
  app.post('/api/ai/chat', async (req, res) => {
    const verified = await requireAuth(req, res);
    if (!verified) return;

    try {
      if (!checkRateLimit(`internal:${verified.uid}`, 25)) {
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

      const admin = isPlatformAdmin(verified);
      const requestedOrgId = (parsed.data.orgId || '').trim();
      if (requestedOrgId && requestedOrgId !== verified.uid && !admin) {
        appendSecurityEvent({
          type: 'auth_rejected',
          detail: `Cross-tenant AI chat rejected for ${verified.uid} targeting ${requestedOrgId}.`,
        });
        res.status(403).json({ error: 'Forbidden: cross-tenant organization access denied.' });
        return;
      }

      // Verify ownership of every submitted record to enforce strict tenant isolation
      if (!admin) {
        const foreignProperty = parsed.data.properties.find((p) => p.ownerId && p.ownerId !== verified.uid);
        const foreignLead = parsed.data.leads.find((l) => l.ownerId && l.ownerId !== verified.uid);
        const foreignTx = parsed.data.transactions.find((t) => t.ownerId && t.ownerId !== verified.uid);
        if (foreignProperty || foreignLead || foreignTx) {
          appendSecurityEvent({
            type: 'auth_rejected',
            detail: `Cross-tenant record payload rejected in /api/ai/chat for ${verified.uid}.`,
          });
          res.status(403).json({ error: 'Forbidden: submitted business records must belong to your organization.' });
          return;
        }
      } else if (requestedOrgId && requestedOrgId !== verified.uid) {
        appendAdminAudit({
          adminEmail: verified.email,
          action: 'ai_chat_cross_tenant',
          targetOrgId: requestedOrgId,
          detail: `Platform admin ran /api/ai/chat scoped to tenant ${requestedOrgId}.`,
        });
      }

      if (parsed.data.idempotencyKey) {
        const idem = checkIdempotency(`chat:${verified.uid}:${parsed.data.idempotencyKey}`);
        if (idem.duplicate) {
          res.json({ ...(idem.cached as Record<string, unknown>), deduplicated: true });
          return;
        }
      }

      const sanitizedProperties = (parsed.data.properties as Property[]).map((p) => ({
        ...p,
        ownerId: admin ? p.ownerId : verified.uid,
        imageUrl: p.imageUrl.startsWith('data:') ? '' : p.imageUrl,
      }));

      const result = await runAi({
        message: parsed.data.message,
        history: parsed.data.history,
        properties: sanitizedProperties,
        leads: parsed.data.leads as Lead[],
        transactions: parsed.data.transactions as FinancialTransaction[],
        currency: parsed.data.currency,
        preferredModel: parsed.data.preferredModel,
        temperature: parsed.data.temperature,
        uid: verified.uid,
        orgId: admin ? requestedOrgId || verified.uid : verified.uid,
        isAdmin: admin,
      });

      const payload = { configured: true, ...result };
      if (parsed.data.idempotencyKey) {
        saveIdempotency(`chat:${verified.uid}:${parsed.data.idempotencyKey}`, payload);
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
    const verified = await requireAuth(req, res);
    if (!verified) return;

    try {
      if (!checkRateLimit(`reg:${verified.uid}`, 40)) {
        res.status(429).json({ error: 'Too many widget updates.' });
        return;
      }

      const parsed = WidgetRegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid widget configuration.', details: parsed.error.issues.slice(0, 3) });
        return;
      }

      if (DEMO_WIDGET_IDS.has(parsed.data.widgetId) && !isPlatformAdmin(verified)) {
        appendSecurityEvent({
          type: 'auth_rejected',
          widgetId: parsed.data.widgetId,
          detail: `Non-admin ${verified.uid} attempted to mutate reserved demo widget.`,
        });
        res.status(403).json({ error: 'Reserved demo widgets cannot be modified.' });
        return;
      }

      const ownerUid = DEMO_WIDGET_IDS.has(parsed.data.widgetId) ? 'demo-tenant' : verified.uid;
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

      await awaitPendingStoreFlush();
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

    const verified = await requireAuth(req, res);
    if (!verified) return;

    if (DEMO_WIDGET_IDS.has(widgetId) && !isPlatformAdmin(verified)) {
      res.status(403).json({ error: 'Reserved demo widgets cannot be deleted.' });
      return;
    }

    const result = deleteWidgetRecord(widgetId, verified.uid);
    if (!result.ok) {
      res.status(403).json({ error: result.error || 'Forbidden.' });
      return;
    }

    await awaitPendingStoreFlush();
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
        const aiResult = await runWidgetAi({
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

  app.post('/api/widget/:widgetId/lead', async (req, res) => {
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

    await awaitPendingStoreFlush();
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

    const verified = await requireAuth(req, res);
    if (!verified) return;

    const ownerUid = getWidgetOwner(widgetId);
    const admin = isPlatformAdmin(verified);
    if (!admin && (!ownerUid || ownerUid !== verified.uid)) {
      appendSecurityEvent({
        type: 'auth_rejected',
        widgetId,
        detail: `Rejected cross-tenant leads read by ${verified.uid} for owner ${ownerUid ?? 'unowned'}.`,
      });
      res.status(403).json({ error: 'Forbidden: you do not own this chatbot.' });
      return;
    }

    if (admin && ownerUid && ownerUid !== verified.uid) {
      appendAdminAudit({
        adminEmail: verified.email,
        action: 'widget_leads_viewed',
        targetOrgId: ownerUid,
        detail: `Viewed leads for widget ${widgetId}.`,
      });
    }

    res.json({ leads: getWidgetLeads(widgetId) });
  });

  app.get('/api/widget/:widgetId/conversations', async (req, res) => {
    const widgetId = req.params.widgetId;
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
      res.status(400).json({ error: 'Invalid widget ID.' });
      return;
    }

    const verified = await requireAuth(req, res);
    if (!verified) return;

    const ownerUid = getWidgetOwner(widgetId);
    const admin = isPlatformAdmin(verified);
    if (!admin && (!ownerUid || ownerUid !== verified.uid)) {
      appendSecurityEvent({
        type: 'auth_rejected',
        widgetId,
        detail: `Rejected cross-tenant conversations read by ${verified.uid} for owner ${ownerUid ?? 'unowned'}.`,
      });
      res.status(403).json({ error: 'Forbidden: you do not own this chatbot.' });
      return;
    }

    if (admin && ownerUid && ownerUid !== verified.uid) {
      appendAdminAudit({
        adminEmail: verified.email,
        action: 'widget_conversations_viewed',
        targetOrgId: ownerUid,
        detail: `Viewed conversations for widget ${widgetId}.`,
      });
    }

    res.json({ conversations: getWidgetConversations(widgetId) });
  });

  app.post('/api/widget/:widgetId/verify', async (req, res) => {
    const widgetId = req.params.widgetId;
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(widgetId)) {
      res.status(400).json({ error: 'Invalid widget ID.' });
      return;
    }

    const verified = await requireAuth(req, res);
    if (!verified) return;

    const ownerUid = getWidgetOwner(widgetId);
    const admin = isPlatformAdmin(verified);
    if (!admin && (!ownerUid || ownerUid !== verified.uid)) {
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

    await awaitPendingStoreFlush();
    res.json(verification);
  });

  app.get('/api/security/logs', async (req, res) => {
    const verified = await requireAuth(req, res);
    if (!verified) return;

    const admin = isPlatformAdmin(verified);
    const requestedIds = String(req.query.widgetIds || '')
      .split(',')
      .map((s) => s.trim())
      .filter((id) => /^[a-zA-Z0-9_-]{6,64}$/.test(id))
      .filter((id) => admin || getWidgetOwner(id) === verified.uid);

    res.json({ logs: getSecurityLogs(requestedIds) });
  });

  // ---- PUBLIC PROPERTY WEBSITE ENDPOINTS ----
  app.post('/api/site/register', async (req, res) => {
    const verified = await requireAuth(req, res);
    if (!verified) return;

    try {
      if (!checkRateLimit(`sitereg:${verified.uid}`, 40)) {
        res.status(429).json({ error: 'Too many website sync requests.' });
        return;
      }

      const parsed = SiteRegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid property website settings.', details: parsed.error.issues.slice(0, 3) });
        return;
      }

      const cleanSlug = normalizeSiteSlug(parsed.data.slug);
      if (DEMO_SITE_SLUGS.has(cleanSlug) && !isPlatformAdmin(verified)) {
        appendSecurityEvent({
          type: 'auth_rejected',
          detail: `Non-admin ${verified.uid} attempted to overwrite reserved demo site /site/${cleanSlug}.`,
        });
        res.status(403).json({ error: 'Reserved demo website slugs cannot be modified.' });
        return;
      }

      const ownerUid = DEMO_SITE_SLUGS.has(cleanSlug) ? 'demo-tenant' : verified.uid;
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

      await awaitPendingStoreFlush();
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

  app.post('/api/site/:slug/lead', async (req, res) => {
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

    const targetWidgetId = site.featuredWidgetId || 'est_mercer_demo01';
    const linkedWidget = getWidgetSnapshot(targetWidgetId);
    const allowlist = [
      site.customDomain,
      `${site.slug}.estsetup.com`,
      ...(linkedWidget?.allowedDomains ?? []),
    ].filter(Boolean);

    const { originHeader, serverHost, sameOriginBrowser } = getRequestOriginAndHost(req);
    const domainEval = evaluateDomainAccess(allowlist, originHeader, serverHost, {
      sameOriginBrowser,
    });
    if (!domainEval.allowed) {
      appendSecurityEvent({
        type: 'domain_blocked',
        widgetId: targetWidgetId,
        origin: domainEval.normalizedOrigin || normalizeDomain(originHeader),
        detail: `Site /site/${slug} lead rejected: ${domainEval.reason}`,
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
      widgetId: targetWidgetId,
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      propertyId: parsed.data.propertyId,
      propertyName: parsed.data.propertyName,
      preferredDate: parsed.data.preferredDate,
      message: parsed.data.message,
      origin: domainEval.normalizedOrigin || normalizeDomain(originHeader) || `${slug}.estsetup.com`,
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

    await awaitPendingStoreFlush();
    res.status(201).json({
      ok: true,
      leadId: result.lead.id,
      lead: result.lead,
      threadId: inboxResult.thread.id,
      visitorToken: inboxResult.visitorToken,
    });
  });

  // ---- PUBLIC VISITOR TWO-WAY MESSAGING ENDPOINTS (strict header token only) ----
  app.get('/api/site/:slug/messages/:threadId', (req, res) => {
    const slug = normalizeSiteSlug(req.params.slug || '');
    const threadId = String(req.params.threadId || '').trim();
    const token = String(req.headers['x-visitor-token'] || '').trim();
    if (!slug || !threadId || !token) {
      res.status(401).json({ error: 'Conversation access token header is required.' });
      return;
    }
    const view = getVisitorThreadByToken(slug, threadId, token);
    if (!view) {
      res.status(404).json({ error: 'Conversation not found or invalid access token.' });
      return;
    }
    res.json({ ok: true, thread: view });
  });

  app.post('/api/site/:slug/messages/:threadId/reply', async (req, res) => {
    const slug = normalizeSiteSlug(req.params.slug || '');
    const threadId = String(req.params.threadId || '').trim();
    const token = String(req.headers['x-visitor-token'] || '').trim();
    if (!slug || !threadId || !token) {
      res.status(401).json({ error: 'Conversation access token header is required.' });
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
    await awaitPendingStoreFlush();
    res.json({ ok: true, thread: result.thread });
  });

  // ---- OWNER UNIFIED CUSTOMER INBOX ENDPOINTS (strict auth + tenant isolation) ----
  app.get('/api/inbox', async (req, res) => {
    const ctx = await resolveAuthenticatedTenant(req, res, String(req.query.orgId || ''), 'inbox_viewed');
    if (!ctx) return;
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
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'inbox_replied');
    if (!ctx) return;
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
    await awaitPendingStoreFlush();
    res.json({ ok: true, thread: result.thread, message: result.message });
  });

  app.patch('/api/inbox/:threadId', async (req, res) => {
    const parsed = InboxPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation update payload.' });
      return;
    }
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'inbox_updated');
    if (!ctx) return;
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
    await awaitPendingStoreFlush();
    res.json({ ok: true, thread: result.thread });
  });

  app.post('/api/inbox/:threadId/ai-suggest', async (req, res) => {
    const ctx = await resolveAuthenticatedTenant(req, res, String(req.body?.orgId || ''), 'inbox_ai_suggest');
    if (!ctx) return;
    const thread = getInboxThreadForOrg(ctx.orgId, req.params.threadId);
    if (!thread) {
      res.status(404).json({ error: 'Conversation not found in your workspace.' });
      return;
    }

    const siteSnap = thread.siteSlug ? getSiteSnapshot(thread.siteSlug) : null;
    const widgetSnap = thread.widgetId ? getWidgetSnapshot(thread.widgetId) : null;
    const approvedListings = siteSnap?.publicListings ?? widgetSnap?.publicListings ?? [];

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

  // ---- EMBEDDABLE LOADER SCRIPT ----
  app.get('/embed.js', (req, res) => {
    const rawProto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').toString().split(',')[0].trim();
    const safeHost = /^[a-zA-Z0-9.:-]+$/.test(rawHost) ? rawHost : 'localhost:3000';
    const origin = `${proto}://${safeHost}`;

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
    if (scriptSrc.indexOf('http://') === 0 || scriptSrc.indexOf('https://') === 0) {
      baseUrl = new URL(scriptSrc).origin;
    }
  } catch (e) {}

  var container = document.createElement('div');
  container.id = 'estsetup-widget-container';
  var horiz = posAttr === 'bottom-left'
    ? 'left:max(16px,env(safe-area-inset-left));right:auto;'
    : 'right:max(16px,env(safe-area-inset-right));left:auto;';
  container.style.cssText = 'all:initial;position:fixed;bottom:max(16px,env(safe-area-inset-bottom));' + horiz + 'z-index:2147483000;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;display:flex;flex-direction:column;align-items:' + (posAttr === 'bottom-left' ? 'flex-start' : 'flex-end') + ';';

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
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const health = getProviderHealthSnapshot();
    const estimatedInfraCostMonthly = 42 + Math.round(health.totalRequests * 0.002 * 100) / 100;

    res.json({
      authorized: true,
      platformAdminsConfigured: getPlatformAdminEmails().size > 0,
      pricing: getPlatformPricing(),
      providerHealth: health,
      storage: getStoreHealth(),
      domains: getDomainArchitecture(),
      estimatedInfraCostMonthly,
    });
  });

  app.post('/api/admin/pricing', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const parsed = PricingUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pricing values.' });
      return;
    }

    const store = getPersistentStore();
    const prev = getPlatformPricing();
    store.platformPricing = parsed.data;
    flushPersistentStore();

    appendAdminAudit({
      adminEmail: admin.email,
      action: 'platform_pricing_updated',
      targetOrgId: 'platform',
      detail: `Updated pricing from ${prev.planName} ($${prev.monthlyFee}/mo) to ${parsed.data.planName} ($${parsed.data.monthlyFee}/mo).`,
    });

    await awaitPendingStoreFlush();
    res.json({ ok: true, pricing: parsed.data });
  });

  // ---- BUSINESS CARE AI, CONSULTATIONS, TELEMETRY & CUSTOMER SUCCESS ----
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
    const ctx = await resolveAuthenticatedTenant(req, res, String(req.query.orgId || ''), 'consultations_viewed');
    if (!ctx) return;
    res.json({ consultations: listConsultationsForOrg(ctx.orgId) });
  });

  app.post('/api/consultations', async (req, res) => {
    const parsed = ConsultationCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required booking fields.', details: parsed.error.issues.slice(0, 3) });
      return;
    }
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'consultation_created');
    if (!ctx) return;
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
    await awaitPendingStoreFlush();
    res.status(201).json({ ok: true, booking: result.booking });
  });

  app.patch('/api/consultations/:bookingId', async (req, res) => {
    const parsed = ConsultationPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reschedule or cancellation payload.' });
      return;
    }
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'consultation_updated');
    if (!ctx) return;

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
    await awaitPendingStoreFlush();
    res.json({ ok: true, booking: result.booking });
  });

  app.get('/api/support-cases', async (req, res) => {
    const ctx = await resolveAuthenticatedTenant(req, res, String(req.query.orgId || ''), 'support_cases_viewed');
    if (!ctx) return;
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
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'support_case_created');
    if (!ctx) return;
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
    await awaitPendingStoreFlush();
    res.status(201).json({ ok: true, supportCase });
  });

  app.post('/api/business-care/guide', async (req, res) => {
    const verified = await requireAuth(req, res);
    if (!verified) return;

    const parsed = BusinessCareGuideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please ask a clear question.' });
      return;
    }
    if (!checkRateLimit(`careguide:${verified.uid}`, 25)) {
      res.status(429).json({ error: 'Please wait a moment before asking another question.' });
      return;
    }

    const result = await runCareCoach(parsed.data);
    res.json({ ok: true, ...result });
  });

  app.post('/api/business-care/health-sync', async (req, res) => {
    const parsed = HealthSyncSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid health sync payload.' });
      return;
    }
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'health_snapshot_synced');
    if (!ctx) return;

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
    await awaitPendingStoreFlush();
    res.json({ ok: true, flaggedCount: synced.autoFlaggedCases.length });
  });

  app.post('/api/telemetry/error', async (req, res) => {
    const parsed = TelemetryErrorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid error event.' });
      return;
    }
    const ctx = await resolveAuthenticatedTenant(req, res, parsed.data.orgId, 'telemetry_error_recorded');
    if (!ctx) return;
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
    await awaitPendingStoreFlush();
    res.status(201).json({ ok: true, event: result.event, escalated: Boolean(result.escalatedCase) });
  });

  app.get('/api/admin/customer-success', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const overview = getCustomerSuccessOverview(admin.email);
    await awaitPendingStoreFlush();
    res.json({ ok: true, ...overview });
  });

  app.patch('/api/admin/support-cases/:caseId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const parsed = AdminSupportCasePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid support case update.' });
      return;
    }

    const result = updateSupportCaseByAdmin({
      caseId: req.params.caseId,
      adminEmail: admin.email,
      ...parsed.data,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    await awaitPendingStoreFlush();
    res.json({ ok: true, supportCase: result.supportCase });
  });

  app.patch('/api/admin/consultations/:bookingId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;

    const parsed = AdminConsultationPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid consultation update payload.' });
      return;
    }

    const result = updateConsultationBooking({
      bookingId: req.params.bookingId,
      callerOrgId: null,
      isPlatformAdmin: true,
      adminEmail: admin.email,
      ...parsed.data,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    await awaitPendingStoreFlush();
    res.json({ ok: true, booking: result.booking });
  });

  return app;
}

export const app = createApp();
export default app;
