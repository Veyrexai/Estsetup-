import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOutFirebase, optionalAuthFetch, signInWithGoogle, testConnection } from '../lib/firebase';
import {
  appendAuditLog,
  fetchAuditLogs,
  fetchChatMessages,
  fetchChatThreads,
  fetchLeads,
  fetchMembers,
  fetchProperties,
  fetchPropertyImages,
  fetchTransactions,
  fetchUsageMetric,
  fetchVisitorConversations,
  fetchWebsiteBots,
  loadOrCreateOrganization,
  patchLead,
  patchMember,
  patchProperty,
  recordPropertyPaymentAtomic,
  recordPropertySaleAtomic,
  removeChatThread,
  removeLeadDoc,
  removeMemberDoc,
  removeProperty,
  removeWebsiteBotDoc,
  saveChatMessage,
  saveMember,
  saveNewLead,
  saveNewProperty,
  saveNewTransaction,
  saveUsageMetric,
  saveVisitorConversationDoc,
  saveWebsiteBotDoc,
  syncPropertyImages,
  updateChatMessageStatus,
  updateOrganizationCareState,
  updateOrganizationSettings,
  updateOrganizationWebsite,
  upsertChatThread,
} from '../lib/firestoreStore';
import { auditBusinessHealth } from '../lib/businessHealth';
import {
  getCoverImageUrl,
  idbDeletePropertyImages,
  idbLoadPropertyImages,
  idbSavePropertyImages,
  normalizeCoverImages,
} from '../lib/imageUtils';
import {
  derivePaymentStatus,
  formatCurrency,
  getMonthKey,
  validatePaymentAmount,
  validateStatusTransition,
} from '../lib/businessLogic';
import { parseLocalBusinessCommand } from '../lib/commandEngine';
import {
  createDefaultCarePreferences,
  createDefaultOnboardingState,
  createDefaultOrganization,
  createDefaultPropertyWebsite,
  createDefaultWebsiteBot,
  createInitialUsage,
  createSeedAuditLogs,
  createSeedLeads,
  createSeedMembers,
  createSeedMessages,
  createSeedProperties,
  createSeedTransactions,
  createSeedVisitorConversations,
  createSeedWebsiteBots,
  SEED_IMAGES,
} from '../data/seedData';
import type {
  AIStatusResponse,
  AppErrorEvent,
  AppRoute,
  AuditActor,
  AuditLog,
  CareNotificationPreferences,
  ChatConversation,
  ChatMessage,
  ConsultationBooking,
  ConsultationCategory,
  ConsultationStatus,
  FinancialTransaction,
  HealthIssueSeverity,
  Lead,
  LeadDraft,
  MemberRole,
  Organization,
  OrganizationMember,
  Property,
  PropertyDraft,
  PropertyImageItem,
  PropertyWebsiteConfig,
  ProposedOperation,
  PublicPropertyListing,
  SupportCase,
  SupportCaseCategory,
  TransactionDraft,
  UsageMetric,
  VisitorConversation,
  WebsiteBotConfig,
  WorkspaceMode,
} from '../types/domain';

const DEMO_STORAGE_KEY = 'estsetup_demo_workspace_v2';

const DEFAULT_THREAD_ID = 'default';

const DEMO_WIDGET_IDS = new Set(['est_mercer_demo01', 'est_mercer_concierge02']);
const DEMO_SITE_SLUGS = new Set(['mercer-real-estate']);

interface DemoState {
  organization: Organization;
  members: OrganizationMember[];
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  websiteBots: WebsiteBotConfig[];
  websiteBot?: WebsiteBotConfig;
  activeBotId: string;
  visitorConversations: VisitorConversation[];
  conversations: ChatConversation[];
  messages: ChatMessage[];
  auditLogs: AuditLog[];
  usage: UsageMetric;
}

function createDefaultConversation(ownerId: string): ChatConversation {
  const now = new Date().toISOString();
  return {
    id: DEFAULT_THREAD_ID,
    ownerId,
    title: 'Main Portfolio Chat',
    createdAt: now,
    updatedAt: now,
  };
}

function createFreshDemoState(): DemoState {
  const ownerId = 'demo-tenant';
  const org = createDefaultOrganization(ownerId);
  const bots = createSeedWebsiteBots(ownerId);
  return {
    organization: org,
    members: createSeedMembers(ownerId, org.ownerName, org.contactEmail),
    properties: createSeedProperties(ownerId),
    leads: createSeedLeads(ownerId),
    transactions: createSeedTransactions(ownerId),
    websiteBots: bots,
    activeBotId: bots[0].id,
    visitorConversations: createSeedVisitorConversations(ownerId, bots[0].widgetId),
    conversations: [createDefaultConversation(ownerId)],
    messages: createSeedMessages(ownerId).map((m) => ({
      ...m,
      conversationId: m.conversationId || DEFAULT_THREAD_ID,
    })),
    auditLogs: createSeedAuditLogs(ownerId),
    usage: createInitialUsage(ownerId),
  };
}

function loadDemoState(): DemoState {
  try {
    // Support seamless upgrade from v1/v2 demo storage if present
    const raw =
      window.localStorage.getItem(DEMO_STORAGE_KEY) ||
      window.localStorage.getItem('estsetup_demo_workspace_v1');
    if (!raw) return createFreshDemoState();
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed.organization || !Array.isArray(parsed.properties)) {
      return createFreshDemoState();
    }
    const fresh = createFreshDemoState();
    const ownerId = parsed.organization.ownerId || 'demo-tenant';
    const conversations =
      Array.isArray(parsed.conversations) && parsed.conversations.length > 0
        ? parsed.conversations
        : [createDefaultConversation(ownerId)];
    const fallbackThreadId = conversations[0].id;
    const resolvedBots =
      Array.isArray(parsed.websiteBots) && parsed.websiteBots.length > 0
        ? parsed.websiteBots
        : parsed.websiteBot
          ? [parsed.websiteBot, ...fresh.websiteBots.filter((b) => b.widgetId !== parsed.websiteBot!.widgetId)]
          : fresh.websiteBots;
    const resolvedActiveBotId =
      parsed.activeBotId && resolvedBots.some((b) => b.id === parsed.activeBotId)
        ? parsed.activeBotId
        : resolvedBots[0].id;

    const seedPropsById = new Map(fresh.properties.map((p) => [p.id, p]));
    const upgradedProperties = parsed.properties.map((p) => {
      const seed = seedPropsById.get(p.id);
      if (!seed) return p;
      return {
        ...p,
        bedrooms: typeof p.bedrooms === 'number' ? p.bedrooms : seed.bedrooms,
        bathrooms: typeof p.bathrooms === 'number' ? p.bathrooms : seed.bathrooms,
      };
    });

    return {
      organization: {
        ...parsed.organization,
        propertyWebsite: parsed.organization.propertyWebsite ?? fresh.organization.propertyWebsite,
      },
      members: Array.isArray(parsed.members) && parsed.members.length > 0 ? parsed.members : fresh.members,
      properties: upgradedProperties,
      leads: Array.isArray(parsed.leads) ? parsed.leads : fresh.leads,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : fresh.transactions,
      websiteBots: resolvedBots,
      activeBotId: resolvedActiveBotId,
      visitorConversations: Array.isArray(parsed.visitorConversations)
        ? parsed.visitorConversations
        : fresh.visitorConversations,
      conversations,
      messages: (Array.isArray(parsed.messages) ? parsed.messages : fresh.messages).map((m) => ({
        ...m,
        conversationId: m.conversationId || fallbackThreadId,
      })),
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : fresh.auditLogs,
      usage: parsed.usage ?? fresh.usage,
    };
  } catch {
    return createFreshDemoState();
  }
}

function saveDemoState(state: DemoState): void {
  try {
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface SendChatOutcome {
  ok: boolean;
  missingApiKeys?: boolean;
  error?: string;
}

export interface VerifyDomainResult {
  verified: boolean;
  domain: string;
  checks: Array<{ id: string; label: string; ok: boolean; detail: string }>;
  verifiedAt?: string;
  error?: string;
}

export function useWorkspace() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('demo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const initialDemoRef = useRef<DemoState | null>(null);
  if (!initialDemoRef.current) {
    initialDemoRef.current = loadDemoState();
  }

  const [organization, setOrganization] = useState<Organization>(() => initialDemoRef.current!.organization);
  const [members, setMembers] = useState<OrganizationMember[]>(() => initialDemoRef.current!.members);
  const [properties, setProperties] = useState<Property[]>(() => initialDemoRef.current!.properties);
  const [leads, setLeads] = useState<Lead[]>(() => initialDemoRef.current!.leads);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(() => initialDemoRef.current!.transactions);
  const [websiteBots, setWebsiteBots] = useState<WebsiteBotConfig[]>(
    () => initialDemoRef.current!.websiteBots
  );
  const [activeBotId, setActiveBotId] = useState<string>(() => initialDemoRef.current!.activeBotId);
  const [visitorConversations, setVisitorConversations] = useState<VisitorConversation[]>(
    () => initialDemoRef.current!.visitorConversations
  );
  const [conversations, setConversations] = useState<ChatConversation[]>(
    () => initialDemoRef.current!.conversations
  );
  const [activeConversationId, setActiveConversationId] = useState<string>(
    () => initialDemoRef.current!.conversations[0]?.id || DEFAULT_THREAD_ID
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() => initialDemoRef.current!.messages);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>(() => initialDemoRef.current!.auditLogs);
  const [usage, setUsage] = useState<UsageMetric>(() => initialDemoRef.current!.usage);
  const [resolvedRuleKeys, setResolvedRuleKeys] = useState<string[]>([]);
  const [consultations, setConsultations] = useState<ConsultationBooking[]>([]);
  const [supportCases, setSupportCases] = useState<SupportCase[]>([]);
  const [errorEvents, setErrorEvents] = useState<AppErrorEvent[]>([]);

  const websiteBot =
    websiteBots.find((b) => b.id === activeBotId) ?? websiteBots[0] ?? createDefaultWebsiteBot(organization.ownerId);

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const chatInFlightRef = useRef(false);
  const [localPreviewMode, setLocalPreviewMode] = useState(false);
  const lastHealthSyncDigestRef = useRef<string>('');

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  // Load AI server status once
  useEffect(() => {
    let active = true;
    fetch('/api/ai/status')
      .then((res) => res.json())
      .then((data: AIStatusResponse) => {
        if (!active) return;
        setAiStatus(data);
      })
      .catch(() => {
        if (!active) return;
        setAiStatus({
          groqConfigured: false,
          openRouterConfigured: false,
          groqModel: null,
          openRouterModel: null,
          modelConfigured: false,
          toolCallingSupported: false,
          configError: 'Unable to reach AI configuration endpoint.',
          activeProvider: 'none',
          supabaseConfigured: false,
          message: 'Unable to reach AI configuration endpoint.',
        });
      });
    return () => {
      active = false;
    };
  }, []);

  // Startup Firestore connection check & auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        const demo = loadDemoState();
        setWorkspaceMode('demo');
        setOrganization(demo.organization);
        setMembers(demo.members);
        setProperties(demo.properties);
        setLeads(demo.leads);
        setTransactions(demo.transactions);
        setWebsiteBots(demo.websiteBots);
        setActiveBotId(demo.activeBotId);
        setVisitorConversations(demo.visitorConversations);
        setConversations(demo.conversations);
        setActiveConversationId(demo.conversations[0]?.id || DEFAULT_THREAD_ID);
        setMessages(demo.messages);
        setAuditLogs(demo.auditLogs);
        setUsage(demo.usage);
        setError(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const [org, mems, props, leadDocs, txDocs, botDocs, visitorDocs, threadDocs, msgs, logs, usageDoc] =
          await Promise.all([
            loadOrCreateOrganization(user.uid, user.displayName ?? 'Owner', user.email ?? ''),
            fetchMembers(user.uid).catch(() => []),
            fetchProperties(user.uid),
            fetchLeads(user.uid).catch(() => []),
            fetchTransactions(user.uid).catch(() => []),
            fetchWebsiteBots(user.uid).catch(() => []),
            fetchVisitorConversations(user.uid).catch(() => []),
            fetchChatThreads(user.uid).catch(() => []),
            fetchChatMessages(user.uid),
            fetchAuditLogs(user.uid),
            fetchUsageMetric(user.uid),
          ]);

        setWorkspaceMode('cloud');
        setOrganization(org);
        setMembers(
          mems.length > 0
            ? mems
            : [
                {
                  id: `mem-${user.uid}-owner`,
                  orgId: user.uid,
                  userId: user.uid,
                  email: user.email ?? '',
                  displayName: user.displayName ?? org.ownerName,
                  role: 'owner',
                  status: 'active',
                  createdAt: org.createdAt,
                  updatedAt: org.updatedAt,
                },
              ]
        );
        setProperties(props);
        setLeads(leadDocs);
        setTransactions(txDocs);
        const resolvedBots = botDocs.length > 0 ? botDocs : [createDefaultWebsiteBot(user.uid)];
        setWebsiteBots(resolvedBots);
        setActiveBotId(resolvedBots[0].id);
        setVisitorConversations(visitorDocs);
        const resolvedThreads =
          threadDocs.length > 0 ? threadDocs : [createDefaultConversation(user.uid)];
        setConversations(resolvedThreads);
        setActiveConversationId(resolvedThreads[0].id);
        setMessages(
          msgs.length > 0
            ? msgs.map((m) => ({ ...m, conversationId: m.conversationId || resolvedThreads[0].id }))
            : [
                {
                  id: `welcome-${user.uid}`,
                  ownerId: user.uid,
                  conversationId: resolvedThreads[0].id,
                  role: 'assistant',
                  content:
                    'Welcome to your ESTSETUP AI Assistant. Ask about your verified property listings, buyer leads, sales contract values, or collected payments. Any database changes require your confirmation before saving.',
                  provider: 'system',
                  model: 'estsetup-core',
                  intent: 'welcome',
                  status: 'sent',
                  createdAt: new Date().toISOString(),
                },
              ]
        );
        setAuditLogs(logs);
        setUsage(usageDoc);
      } catch (err) {
        console.error('Failed loading cloud workspace:', err);
        setError('Unable to load your cloud workspace records. Please refresh or try again.');
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  // Persist demo workspace state whenever it changes in demo mode
  useEffect(() => {
    if (workspaceMode === 'demo' && authReady) {
      saveDemoState({
        organization,
        members,
        properties,
        leads,
        transactions,
        websiteBots,
        activeBotId,
        visitorConversations,
        conversations,
        messages,
        auditLogs,
        usage,
      });
    }
  }, [
    workspaceMode,
    authReady,
    organization,
    members,
    properties,
    leads,
    transactions,
    websiteBots,
    activeBotId,
    visitorConversations,
    conversations,
    messages,
    auditLogs,
    usage,
  ]);

  // Keep server's public widget & branded property website projections synced (strictly public-safe fields only!)
  useEffect(() => {
    if (!authReady || loading) return;
    if (workspaceMode !== 'cloud' || !firebaseUser) return;
    const timer = window.setTimeout(() => {
      const isCloudAuthed = true;
      for (const bot of websiteBots) {
        if (!isCloudAuthed && !DEMO_WIDGET_IDS.has(bot.widgetId)) {
          continue;
        }
        const publicListings: PublicPropertyListing[] = properties
          .filter((p) => (bot.includeSoldListings ? true : p.status !== 'Sold'))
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
            description: p.description.slice(0, 600),
            imageUrl: p.imageUrl.length <= 350_000 ? p.imageUrl : '',
          }));

        optionalAuthFetch('/api/widget/register', {
          method: 'POST',
          body: JSON.stringify({
            widgetId: bot.widgetId,
            botName: bot.botName,
            description: bot.description ?? '',
            welcomeMessage: bot.welcomeMessage,
            brandColor: bot.brandColor,
            avatarUrl: bot.avatarUrl ?? '',
            theme: bot.theme ?? 'light',
            position: bot.position ?? 'bottom-right',
            personality: bot.personality ?? 'professional',
            aiModel: bot.aiModel ?? organization.aiSettings?.groqModel ?? 'openai/gpt-oss-20b',
            temperature: bot.temperature ?? organization.aiSettings?.defaultTemperature ?? 0.2,
            businessSummary: bot.businessSummary,
            businessName: organization.businessName,
            currency: organization.currency,
            faqs: bot.faqs,
            allowedDomains: bot.allowedDomains,
            enabled: bot.enabled,
            collectPhone: bot.collectPhone,
            bookingEnabled: bot.bookingEnabled,
            monthlyMessageLimit: organization.aiSettings?.monthlyMessageLimit ?? organization.includedMessages,
            publicListings,
          }),
        }).catch(() => {
          // Non-fatal during offline states
        });
      }

      const siteCfg =
        organization.propertyWebsite ??
        createDefaultPropertyWebsite(
          organization.ownerId,
          organization.businessName,
          organization.contactEmail,
          organization.contactPhone,
          websiteBots[0]?.widgetId || ''
        );
      if (isCloudAuthed || DEMO_SITE_SLUGS.has(siteCfg.slug)) {
        const siteListings: PublicPropertyListing[] = properties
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
            featured: Boolean(p.featured),
            published: true,
            description: p.description.slice(0, 600),
            imageUrl: p.imageUrl.length <= 350_000 ? p.imageUrl : '',
          }));

        optionalAuthFetch('/api/site/register', {
          method: 'POST',
          body: JSON.stringify({
            slug: siteCfg.slug,
            businessName: siteCfg.businessDisplayName || organization.businessName,
            headline: siteCfg.headline,
            tagline: siteCfg.tagline,
            aboutText: siteCfg.aboutText,
            logoUrl: siteCfg.logoUrl,
            brandColor: siteCfg.brandColor,
            accentColor: siteCfg.accentColor,
            contactEmail: siteCfg.contactEmail || organization.contactEmail,
            contactPhone: siteCfg.contactPhone || organization.contactPhone,
            officeAddress: siteCfg.officeAddress,
            customDomain: siteCfg.customDomain,
            seoTitle: siteCfg.seoTitle,
            seoDescription: siteCfg.seoDescription,
            published: siteCfg.published,
            featuredWidgetId: siteCfg.featuredWidgetId || websiteBots[0]?.widgetId || '',
            currency: organization.currency,
            templateId: siteCfg.templateId || 'luxury',
            fontPairing: siteCfg.fontPairing || 'editorial',
            faviconUrl: siteCfg.faviconUrl || '',
            heroImageUrl: siteCfg.heroImageUrl || '',
            heroCtaText: siteCfg.heroCtaText || 'Browse Properties',
            featuredHeading: siteCfg.featuredHeading || 'Signature Residences',
            footerText: siteCfg.footerText || '',
            navLinks: siteCfg.navLinks,
            sections: siteCfg.sections,
            socialLinks: siteCfg.socialLinks,
            publicListings: siteListings,
          }),
        }).catch(() => {
          // Non-fatal during offline states
        });
      }
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    loading,
    workspaceMode,
    firebaseUser,
    websiteBots,
    properties,
    organization.ownerId,
    organization.businessName,
    organization.contactEmail,
    organization.contactPhone,
    organization.currency,
    organization.aiSettings,
    organization.includedMessages,
    organization.propertyWebsite,
  ]);

  const signIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in to your cloud workspace.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Unable to complete Google sign-in.', 'error');
      }
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    try {
      await logOutFirebase();
      showToast('Signed out. Viewing local demo workspace.');
    } catch {
      showToast('Unable to sign out right now.', 'error');
    }
  }, [showToast]);

  const resetDemoWorkspace = useCallback(() => {
    if (workspaceMode !== 'demo') return;
    const fresh = createFreshDemoState();
    setOrganization(fresh.organization);
    setMembers(fresh.members);
    setProperties(fresh.properties);
    setLeads(fresh.leads);
    setTransactions(fresh.transactions);
    setWebsiteBots(fresh.websiteBots);
    setActiveBotId(fresh.activeBotId);
    setVisitorConversations(fresh.visitorConversations);
    setConversations(fresh.conversations);
    setActiveConversationId(fresh.conversations[0].id);
    setMessages(fresh.messages);
    setAuditLogs(fresh.auditLogs);
    setUsage(fresh.usage);
    saveDemoState(fresh);
    showToast('Demo workspace reset to sample portfolio.');
  }, [workspaceMode, showToast]);

  const loadSampleDataIntoCloud = useCallback(async () => {
    if (workspaceMode !== 'cloud' || !firebaseUser) return;
    setLoading(true);
    try {
      const seeds = createSeedProperties(firebaseUser.uid);
      const created: Property[] = [];
      for (const s of seeds) {
        const { id, ownerId: _o, createdAt: _c, updatedAt: _u, ...draft } = s;
        created.push(await saveNewProperty(firebaseUser.uid, draft, id));
      }
      const log = await appendAuditLog(firebaseUser.uid, {
        actor: 'user',
        action: 'sample_imported',
        entityType: 'system',
        entityId: 'portfolio',
        entityName: 'Sample Portfolio',
        summary: `Imported ${created.length} sample real estate listings.`,
        amount: 0,
      });
      setProperties(created);
      setAuditLogs((prev) => [log, ...prev]);
      showToast(`Loaded ${created.length} sample properties into your cloud workspace.`);
    } catch (err) {
      console.error(err);
      showToast('Could not import sample properties.', 'error');
    } finally {
      setLoading(false);
    }
  }, [workspaceMode, firebaseUser, showToast]);

  const recordAudit = useCallback(
    async (entry: Omit<AuditLog, 'id' | 'ownerId' | 'createdAt'>) => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        const saved = await appendAuditLog(firebaseUser.uid, entry);
        setAuditLogs((prev) => [saved, ...prev]);
      } else {
        const local: AuditLog = {
          id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: organization.ownerId,
          ...entry,
          createdAt: new Date().toISOString(),
        };
        setAuditLogs((prev) => [local, ...prev]);
      }
    },
    [workspaceMode, firebaseUser, organization.ownerId]
  );

  // ---- TRANSACTIONS (with idempotency deduplication) ----
  const recordTransaction = useCallback(
    async (draft: TransactionDraft, actor: AuditActor = 'user'): Promise<FinancialTransaction> => {
      const duplicate = transactions.find(
        (t) => draft.idempotencyKey && t.idempotencyKey === draft.idempotencyKey
      );
      if (duplicate) {
        return duplicate;
      }
      const now = new Date().toISOString();
      const safeDraft: TransactionDraft = {
        ...draft,
        referenceCode: draft.referenceCode.trim() || `TX-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        idempotencyKey: draft.idempotencyKey || `idem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        occurredAt: draft.occurredAt || now,
      };
      let created: FinancialTransaction;
      if (workspaceMode === 'cloud' && firebaseUser) {
        created = await saveNewTransaction(firebaseUser.uid, safeDraft);
      } else {
        created = {
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: organization.ownerId,
          ...safeDraft,
          createdAt: now,
        };
      }
      setTransactions((prev) => [created, ...prev]);
      await recordAudit({
        actor,
        action: 'transaction_recorded',
        entityType: 'transaction',
        entityId: created.id,
        entityName: created.propertyName || created.partyName,
        summary: `${created.type}: ${formatCurrency(created.amount, organization.currency)} (${created.partyName || created.paymentMethod}).`,
        amount: created.amount,
      });
      return created;
    },
    [transactions, workspaceMode, firebaseUser, organization.ownerId, organization.currency, recordAudit]
  );

  // ---- PROPERTY GALLERY IMAGES ----
  const loadPropertyImages = useCallback(
    async (propertyId: string, fallbackUrl = ''): Promise<PropertyImageItem[]> => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        const imgs = await fetchPropertyImages(firebaseUser.uid, propertyId).catch(() => []);
        if (imgs.length > 0) return normalizeCoverImages(imgs);
      } else {
        const imgs = await idbLoadPropertyImages(propertyId);
        if (imgs.length > 0) return normalizeCoverImages(imgs);
      }
      if (!fallbackUrl) return [];
      return [
        {
          id: 'cover_default',
          url: fallbackUrl,
          isCover: true,
          name: 'Cover photo',
          sizeBytes: 0,
          contentType: 'image/jpeg',
          storageBackend: fallbackUrl.startsWith('data:') ? 'firestore' : 'bundled',
          createdAt: new Date().toISOString(),
        },
      ];
    },
    [workspaceMode, firebaseUser]
  );

  const savePropertyImages = useCallback(
    async (propertyId: string, rawImages: PropertyImageItem[]): Promise<string> => {
      const normalized = normalizeCoverImages(rawImages);
      const coverUrl = getCoverImageUrl(normalized, '');
      if (workspaceMode === 'cloud' && firebaseUser) {
        await syncPropertyImages(firebaseUser.uid, propertyId, normalized);
      } else {
        await idbSavePropertyImages(propertyId, normalized);
      }
      return coverUrl;
    },
    [workspaceMode, firebaseUser]
  );

  // ---- PROPERTIES ----
  const addProperty = useCallback(
    async (
      draft: PropertyDraft,
      actor: AuditActor = 'user',
      galleryImages?: PropertyImageItem[]
    ): Promise<Property> => {
      const now = new Date().toISOString();
      const normalizedImages = galleryImages ? normalizeCoverImages(galleryImages) : undefined;
      const coverUrl =
        normalizedImages && normalizedImages.length > 0
          ? getCoverImageUrl(normalizedImages, draft.imageUrl)
          : draft.imageUrl;
      const imageCount = normalizedImages ? normalizedImages.length : draft.imageUrl ? 1 : 0;
      const paymentStatus = derivePaymentStatus(draft.price, draft.paidAmount);
      const finalDraft: PropertyDraft = {
        ...draft,
        code: draft.code.trim() || String(101 + properties.length),
        imageUrl: coverUrl,
        imageCount,
        paymentStatus,
        soldMonth: draft.status === 'Sold' ? draft.soldMonth || getMonthKey() : '',
      };

      let created: Property;
      if (workspaceMode === 'cloud' && firebaseUser) {
        created = await saveNewProperty(firebaseUser.uid, finalDraft);
      } else {
        created = {
          id: `prop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: organization.ownerId,
          ...finalDraft,
          createdAt: now,
          updatedAt: now,
        };
      }
      if (normalizedImages && normalizedImages.length > 0) {
        await savePropertyImages(created.id, normalizedImages);
      }
      setProperties((prev) => [created, ...prev]);
      await recordAudit({
        actor,
        action: 'property_added',
        entityType: 'property',
        entityId: created.id,
        entityName: created.name,
        summary: `Added ${created.name} (${formatCurrency(created.price, organization.currency)}, ${created.status}).`,
        amount: created.price,
      });
      return created;
    },
    [properties.length, workspaceMode, firebaseUser, organization.ownerId, organization.currency, recordAudit, savePropertyImages]
  );

  const updateProperty = useCallback(
    async (
      id: string,
      patch: Partial<PropertyDraft>,
      actor: AuditActor = 'user',
      auditAction = 'property_updated',
      auditSummary?: string,
      auditAmount = 0,
      galleryImages?: PropertyImageItem[]
    ) => {
      const existing = properties.find((p) => p.id === id);
      if (!existing) throw new Error('Property record not found.');

      const normalizedImages = galleryImages ? normalizeCoverImages(galleryImages) : undefined;
      let coverUrl = patch.imageUrl;
      let imageCount = patch.imageCount;
      if (normalizedImages) {
        coverUrl = await savePropertyImages(id, normalizedImages);
        imageCount = normalizedImages.length;
      }

      const nextPrice = patch.price ?? existing.price;
      const nextPaid = patch.paidAmount ?? existing.paidAmount;
      const nextStatus = patch.status ?? existing.status;

      if (!Number.isFinite(nextPrice) || nextPrice < 0) {
        throw new Error('Property price must be a valid non-negative number.');
      }
      if (!Number.isFinite(nextPaid) || nextPaid < 0) {
        throw new Error('Paid amount must be a valid non-negative number.');
      }
      const transition = validateStatusTransition(existing.status, nextStatus);
      if (!transition.ok && auditAction !== 'payment_recorded') {
        throw new Error(transition.error || 'Invalid property status transition.');
      }

      const computedPaymentStatus = patch.paymentStatus ?? derivePaymentStatus(nextPrice, nextPaid);
      const nextSoldMonth =
        nextStatus === 'Sold' ? patch.soldMonth || existing.soldMonth || getMonthKey() : '';

      const fullPatch: Partial<PropertyDraft> = {
        ...patch,
        ...(coverUrl !== undefined ? { imageUrl: coverUrl } : {}),
        ...(imageCount !== undefined ? { imageCount } : {}),
        paymentStatus: computedPaymentStatus,
        soldMonth: nextSoldMonth,
      };

      if (workspaceMode === 'cloud' && firebaseUser) {
        await patchProperty(firebaseUser.uid, id, fullPatch);
      }

      const now = new Date().toISOString();
      setProperties((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...fullPatch, updatedAt: now } : p))
      );

      await recordAudit({
        actor,
        action: auditAction,
        entityType: auditAction.includes('payment') ? 'payment' : 'property',
        entityId: id,
        entityName: patch.name ?? existing.name,
        summary:
          auditSummary ??
          `Updated ${patch.name ?? existing.name} (${nextStatus}, ${formatCurrency(nextPrice, organization.currency)}).`,
        amount: auditAmount,
      });

      // Keep Sales ledger accurate if a listing transitions to Sold manually:
      // record Completed ONLY for actual collected cash delta, otherwise Pending for contract tracking.
      if (
        existing.status !== 'Sold' &&
        nextStatus === 'Sold' &&
        auditAction === 'property_updated' &&
        !transactions.some((t) => t.propertyId === id && t.type === 'Sale' && t.status !== 'Cancelled')
      ) {
        const collectedDelta = Math.max(0, nextPaid - existing.paidAmount);
        const isPaid = collectedDelta > 0 || (nextPrice > 0 && nextPaid >= nextPrice);
        const ledgerAmount = collectedDelta > 0 ? collectedDelta : Math.max(0, nextPrice - nextPaid);
        if (ledgerAmount > 0) {
          await recordTransaction(
            {
              propertyId: id,
              propertyName: patch.name ?? existing.name,
              type: 'Sale',
              status: collectedDelta > 0 ? 'Completed' : isPaid ? 'Completed' : 'Pending',
              amount: ledgerAmount,
              partyName: patch.clientName ?? existing.clientName ?? 'Buyer',
              paymentMethod: 'Wire',
              referenceCode: '',
              notes:
                collectedDelta > 0
                  ? `Recorded collected sale payment when ${patch.name ?? existing.name} was marked Sold.`
                  : `Sale contract recorded as Pending until payment is collected.`,
              idempotencyKey: `manual_sale_${id}_${nextSoldMonth || getMonthKey()}`,
              occurredAt: new Date().toISOString(),
            },
            actor
          );
        }
      }
    },
    [properties, transactions, workspaceMode, firebaseUser, organization.currency, recordAudit, savePropertyImages, recordTransaction]
  );

  const deleteProperty = useCallback(
    async (id: string, actor: AuditActor = 'user') => {
      const existing = properties.find((p) => p.id === id);
      if (!existing) throw new Error('Property record not found.');

      if (workspaceMode === 'cloud' && firebaseUser) {
        await removeProperty(firebaseUser.uid, id);
      } else {
        await idbDeletePropertyImages(id);
      }
      setProperties((prev) => prev.filter((p) => p.id !== id));
      await recordAudit({
        actor,
        action: 'property_deleted',
        entityType: 'property',
        entityId: id,
        entityName: existing.name,
        summary: `Deleted ${existing.name} (#${existing.code}) from portfolio.`,
        amount: 0,
      });
    },
    [properties, workspaceMode, firebaseUser, recordAudit]
  );

  // ---- LEADS ----
  const addLead = useCallback(
    async (draft: LeadDraft, actor: AuditActor = 'user'): Promise<Lead> => {
      const now = new Date().toISOString();
      let created: Lead;
      if (workspaceMode === 'cloud' && firebaseUser) {
        created = await saveNewLead(firebaseUser.uid, draft);
      } else {
        created = {
          id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerId: organization.ownerId,
          ...draft,
          createdAt: now,
          updatedAt: now,
        };
      }
      setLeads((prev) => [created, ...prev]);
      await recordAudit({
        actor,
        action: 'lead_created',
        entityType: 'lead',
        entityId: created.id,
        entityName: created.name,
        summary: `Added ${created.contactType.toLowerCase()} lead ${created.name}${created.propertyName ? ` for ${created.propertyName}` : ''}.`,
        amount: 0,
      });
      return created;
    },
    [workspaceMode, firebaseUser, organization.ownerId, recordAudit]
  );

  const updateLead = useCallback(
    async (id: string, patch: Partial<LeadDraft>) => {
      const existing = leads.find((l) => l.id === id);
      if (!existing) return;
      if (workspaceMode === 'cloud' && firebaseUser) {
        await patchLead(firebaseUser.uid, id, patch);
      }
      const now = new Date().toISOString();
      setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch, updatedAt: now } : l)));
      await recordAudit({
        actor: 'user',
        action: 'lead_updated',
        entityType: 'lead',
        entityId: id,
        entityName: patch.name ?? existing.name,
        summary: `Updated lead ${patch.name ?? existing.name}${patch.stage ? ` → ${patch.stage}` : ''}.`,
        amount: 0,
      });
    },
    [leads, workspaceMode, firebaseUser, recordAudit]
  );

  const deleteLead = useCallback(
    async (id: string) => {
      const existing = leads.find((l) => l.id === id);
      if (!existing) return;
      if (workspaceMode === 'cloud' && firebaseUser) {
        await removeLeadDoc(firebaseUser.uid, id);
      }
      setLeads((prev) => prev.filter((l) => l.id !== id));
    },
    [leads, workspaceMode, firebaseUser]
  );

  // ---- TEAM MEMBERS ----
  const addMember = useCallback(
    async (payload: { displayName: string; email: string; role: MemberRole }) => {
      const now = new Date().toISOString();
      const member: OrganizationMember = {
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        orgId: organization.id,
        userId: '',
        email: payload.email.trim(),
        displayName: payload.displayName.trim(),
        role: payload.role,
        status: 'invited',
        createdAt: now,
        updatedAt: now,
      };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveMember(firebaseUser.uid, member);
      }
      setMembers((prev) => [...prev, member]);
      await recordAudit({
        actor: 'user',
        action: 'member_invited',
        entityType: 'member',
        entityId: member.id,
        entityName: member.displayName,
        summary: `Invited ${member.displayName} (${member.email}) as ${member.role}.`,
        amount: 0,
      });
      showToast(`Invitation added for ${member.displayName}.`);
    },
    [organization.id, workspaceMode, firebaseUser, recordAudit, showToast]
  );

  const updateMemberRole = useCallback(
    async (memberId: string, role: MemberRole, status?: OrganizationMember['status']) => {
      const patch: Partial<Pick<OrganizationMember, 'role' | 'status'>> = { role };
      if (status) patch.status = status;
      if (workspaceMode === 'cloud' && firebaseUser) {
        await patchMember(firebaseUser.uid, memberId, patch);
      }
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m))
      );
      showToast('Member permissions updated.');
    },
    [workspaceMode, firebaseUser, showToast]
  );

  const removeMember = useCallback(
    async (memberId: string) => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        await removeMemberDoc(firebaseUser.uid, memberId);
      }
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      showToast('Team member removed.');
    },
    [workspaceMode, firebaseUser, showToast]
  );

  // ---- WEBSITE AI BOTS (multi-bot CRUD + live verification + sync) ----
  const selectWebsiteBot = useCallback((botId: string) => {
    setActiveBotId(botId);
  }, []);

  const createWebsiteBot = useCallback(
    async (input: {
      botName: string;
      description?: string;
      welcomeMessage?: string;
      brandColor?: string;
      allowedDomains?: string[];
      personality?: WebsiteBotConfig['personality'];
    }): Promise<WebsiteBotConfig> => {
      const now = new Date().toISOString();
      const base = createDefaultWebsiteBot(organization.ownerId, websiteBots.length);
      const slug = input.botName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 14) || 'bot';
      const rand = Math.random().toString(36).slice(2, 6);
      const widgetId = `est_${slug}_${rand}`;
      const newBot: WebsiteBotConfig = {
        ...base,
        id: `bot_${Date.now()}_${rand}`,
        ownerId: organization.ownerId,
        widgetId,
        botName: input.botName.trim().slice(0, 80),
        description: (input.description ?? base.description ?? '').trim().slice(0, 300),
        welcomeMessage:
          input.welcomeMessage?.trim() ||
          `Hi! I'm ${input.botName.trim()}. Ask me about available listings or schedule a viewing.`,
        brandColor: input.brandColor || '#111318',
        personality: input.personality ?? 'professional',
        allowedDomains:
          input.allowedDomains && input.allowedDomains.length > 0
            ? input.allowedDomains
            : ['localhost'],
        domainVerificationStatus: 'pending',
        verifiedDomain: '',
        verifiedAt: '',
        totalConversations: 0,
        totalMessages: 0,
        totalLeadsCaptured: 0,
        createdAt: now,
        updatedAt: now,
      };

      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveWebsiteBotDoc(firebaseUser.uid, newBot);
      }

      setWebsiteBots((prev) => [...prev, newBot]);
      setActiveBotId(newBot.id);
      await recordAudit({
        actor: 'user',
        action: 'website_bot_created',
        entityType: 'website_bot',
        entityId: newBot.widgetId,
        entityName: newBot.botName,
        summary: `Created client chatbot "${newBot.botName}" (${newBot.widgetId}).`,
        amount: 0,
      });
      showToast(`Created chatbot "${newBot.botName}".`);
      return newBot;
    },
    [organization.ownerId, websiteBots.length, workspaceMode, firebaseUser, recordAudit, showToast]
  );

  const saveWebsiteBot = useCallback(
    async (nextBot: WebsiteBotConfig) => {
      const updated = { ...nextBot, updatedAt: new Date().toISOString() };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveWebsiteBotDoc(firebaseUser.uid, updated);
      }
      setWebsiteBots((prev) => {
        const exists = prev.some((b) => b.id === updated.id);
        return exists ? prev.map((b) => (b.id === updated.id ? updated : b)) : [...prev, updated];
      });
      await recordAudit({
        actor: 'user',
        action: 'website_bot_updated',
        entityType: 'website_bot',
        entityId: updated.widgetId,
        entityName: updated.botName,
        summary: `Updated Website AI Bot "${updated.botName}" (${updated.allowedDomains.length} allowed domains).`,
        amount: 0,
      });
      showToast('Chatbot settings saved and synced.');
    },
    [workspaceMode, firebaseUser, recordAudit, showToast]
  );

  const toggleBotEnabled = useCallback(
    async (botId: string) => {
      const target = websiteBots.find((b) => b.id === botId);
      if (!target) return;
      const updated: WebsiteBotConfig = {
        ...target,
        enabled: !target.enabled,
        updatedAt: new Date().toISOString(),
      };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveWebsiteBotDoc(firebaseUser.uid, updated);
      }
      setWebsiteBots((prev) => prev.map((b) => (b.id === botId ? updated : b)));
      showToast(`${updated.botName} ${updated.enabled ? 'enabled' : 'paused'}.`);
    },
    [websiteBots, workspaceMode, firebaseUser, showToast]
  );

  const deleteWebsiteBot = useCallback(
    async (botId: string) => {
      const target = websiteBots.find((b) => b.id === botId);
      if (!target) return;
      if (websiteBots.length <= 1) {
        showToast('Keep at least one chatbot in your workspace.', 'error');
        return;
      }
      if (workspaceMode === 'cloud' && firebaseUser) {
        await removeWebsiteBotDoc(firebaseUser.uid, botId);
        await optionalAuthFetch(`/api/widget/${encodeURIComponent(target.widgetId)}`, {
          method: 'DELETE',
        }).catch(() => {});
      }

      const remaining = websiteBots.filter((b) => b.id !== botId);
      setWebsiteBots(remaining);
      if (activeBotId === botId && remaining[0]) {
        setActiveBotId(remaining[0].id);
      }
      await recordAudit({
        actor: 'user',
        action: 'website_bot_deleted',
        entityType: 'website_bot',
        entityId: target.widgetId,
        entityName: target.botName,
        summary: `Deleted chatbot "${target.botName}".`,
        amount: 0,
      });
      showToast(`Deleted "${target.botName}".`);
    },
    [websiteBots, activeBotId, workspaceMode, firebaseUser, recordAudit, showToast]
  );

  const verifyBotDomain = useCallback(
    async (widgetId: string, domain: string): Promise<VerifyDomainResult> => {
      const res = await optionalAuthFetch(`/api/widget/${encodeURIComponent(widgetId)}/verify`, {
        method: 'POST',
        body: JSON.stringify({ domain }),
      });
      const data = (await res.json()) as VerifyDomainResult & { error?: string };
      if (!res.ok) {
        return {
          verified: false,
          domain,
          checks: [],
          error: data.error || 'Verification request failed.',
        };
      }

      const target = websiteBots.find((b) => b.widgetId === widgetId);
      if (target) {
        const updated: WebsiteBotConfig = {
          ...target,
          domainVerificationStatus: data.verified ? 'verified' : 'failed',
          verifiedDomain: data.verified ? data.domain : target.verifiedDomain,
          verifiedAt: data.verifiedAt ?? target.verifiedAt,
          updatedAt: new Date().toISOString(),
        };
        setWebsiteBots((prev) => prev.map((b) => (b.id === target.id ? updated : b)));
        if (workspaceMode === 'cloud' && firebaseUser) {
          await saveWebsiteBotDoc(firebaseUser.uid, updated).catch(() => {});
        }
      }
      return data;
    },
    [websiteBots, workspaceMode, firebaseUser]
  );

  const syncWidgetLeads = useCallback(async () => {
    try {
      let addedLeadsCount = 0;
      const incomingConversations: VisitorConversation[] = [];
      const metricDeltas = new Map<string, { convCount: number; msgCount: number }>();

      const isCloudAuthed = workspaceMode === 'cloud' && Boolean(firebaseUser);
      for (const bot of websiteBots) {
        if (!isCloudAuthed && !DEMO_WIDGET_IDS.has(bot.widgetId)) {
          continue;
        }
        const [leadsRes, convsRes] = await Promise.all([
          optionalAuthFetch(`/api/widget/${encodeURIComponent(bot.widgetId)}/leads`).catch(() => null),
          optionalAuthFetch(`/api/widget/${encodeURIComponent(bot.widgetId)}/conversations`).catch(() => null),
        ]);

        if (leadsRes && leadsRes.ok) {
          const data = (await leadsRes.json()) as {
            leads?: Array<{
              id: string;
              name: string;
              email: string;
              phone: string;
              propertyId: string;
              propertyName: string;
              preferredDate: string;
              message: string;
              origin: string;
              createdAt: string;
            }>;
          };
          for (const item of data.leads ?? []) {
            const alreadyExists = leads.some(
              (l) => l.email.toLowerCase() === item.email.toLowerCase() && l.notes.includes(item.id)
            );
            if (!alreadyExists) {
              await addLead(
                {
                  name: item.name,
                  email: item.email,
                  phone: item.phone,
                  contactType: 'Buyer',
                  stage: 'New',
                  source: 'Website Bot',
                  propertyId: item.propertyId,
                  propertyName: item.propertyName,
                  budget: 0,
                  notes: `${item.message || 'Website inquiry'} [ref:${item.id} · ${item.origin}]`,
                  preferredDate: item.preferredDate,
                  assignedTo: 'Unassigned',
                  widgetId: bot.widgetId,
                  botName: bot.botName,
                },
                'website_bot'
              );
              addedLeadsCount += 1;
            }
          }
        }

        if (convsRes && convsRes.ok) {
          const cData = (await convsRes.json()) as { conversations?: VisitorConversation[] };
          const convList = cData.conversations ?? [];
          let totalMsgs = 0;
          for (const conv of convList) {
            totalMsgs += conv.messages?.length ?? 0;
            incomingConversations.push({
              ...conv,
              ownerId: organization.ownerId,
              botName: conv.botName || bot.botName,
            });
            if (workspaceMode === 'cloud' && firebaseUser) {
              await saveVisitorConversationDoc(firebaseUser.uid, {
                ...conv,
                ownerId: firebaseUser.uid,
              }).catch(() => {});
            }
          }
          metricDeltas.set(bot.widgetId, { convCount: convList.length, msgCount: totalMsgs });
        }
      }

      if (incomingConversations.length > 0) {
        setVisitorConversations((prev) => {
          const byId = new Map<string, VisitorConversation>();
          for (const c of prev) byId.set(c.id, c);
          for (const c of incomingConversations) byId.set(c.id, c);
          return Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        });
      }

      if (addedLeadsCount > 0 || metricDeltas.size > 0) {
        setWebsiteBots((prev) =>
          prev.map((bot) => {
            const delta = metricDeltas.get(bot.widgetId);
            return {
              ...bot,
              totalConversations: delta ? Math.max(bot.totalConversations, delta.convCount) : bot.totalConversations,
              totalMessages: delta ? Math.max(bot.totalMessages, delta.msgCount) : bot.totalMessages,
              totalLeadsCaptured: bot.totalLeadsCaptured + (addedLeadsCount > 0 && bot.id === activeBotId ? addedLeadsCount : 0),
              lastActiveAt: new Date().toISOString(),
            };
          })
        );
      }

      if (addedLeadsCount > 0) {
        showToast(`Synced ${addedLeadsCount} new ${addedLeadsCount === 1 ? 'lead' : 'leads'} from website chatbots.`);
      }
      return addedLeadsCount;
    } catch {
      return 0;
    }
  }, [websiteBots, leads, addLead, organization.ownerId, workspaceMode, firebaseUser, activeBotId, showToast]);

  // ---- ORG SETTINGS ----
  const saveOrgSettings = useCallback(
    async (
      patch: Pick<
        Organization,
        | 'businessName'
        | 'ownerName'
        | 'contactEmail'
        | 'contactPhone'
        | 'currency'
        | 'timezone'
        | 'notifySales'
        | 'notifyPayments'
        | 'notifyUsage'
        | 'aiSettings'
        | 'securitySettings'
      >
    ) => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        await updateOrganizationSettings(firebaseUser.uid, patch);
      }
      setOrganization((prev) => ({
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
      }));
      await recordAudit({
        actor: 'user',
        action: 'settings_updated',
        entityType: 'settings',
        entityId: organization.id,
        entityName: patch.businessName,
        summary: 'Updated organization, AI configuration, and security preferences.',
        amount: 0,
      });
      showToast('Settings saved.');
    },
    [workspaceMode, firebaseUser, organization.id, recordAudit, showToast]
  );

  const savePropertyWebsite = useCallback(
    async (cfg: PropertyWebsiteConfig) => {
      const cleaned: PropertyWebsiteConfig = {
        ...cfg,
        slug:
          cfg.slug
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60) || 'agency-site',
        updatedAt: new Date().toISOString(),
      };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await updateOrganizationWebsite(firebaseUser.uid, cleaned);
      }
      setOrganization((prev) => ({
        ...prev,
        propertyWebsite: cleaned,
        updatedAt: new Date().toISOString(),
      }));
      await recordAudit({
        actor: 'user',
        action: 'website_updated',
        entityType: 'website_bot',
        entityId: cleaned.slug,
        entityName: `${organization.businessName} Website`,
        summary: `Updated branded property website (/site/${cleaned.slug}).`,
        amount: 0,
      });
      showToast(
        cleaned.hasUnpublishedDraft
          ? 'Website draft saved.'
          : 'Property website updated and published.'
      );
    },
    [workspaceMode, firebaseUser, organization.businessName, recordAudit, showToast]
  );

  const incrementUsage = useCallback(
    async (source: 'groq' | 'openrouter' | 'local_preview', tokens: number) => {
      const monthKey = getMonthKey();
      const next: UsageMetric = {
        ownerId: organization.ownerId,
        monthKey,
        messagesUsed: (usage.monthKey === monthKey ? usage.messagesUsed : 0) + 1,
        groqCalls: (usage.monthKey === monthKey ? usage.groqCalls : 0) + (source === 'groq' ? 1 : 0),
        openRouterFallbackCalls:
          (usage.monthKey === monthKey ? usage.openRouterFallbackCalls : 0) +
          (source === 'openrouter' ? 1 : 0),
        localPreviewCalls:
          (usage.monthKey === monthKey ? usage.localPreviewCalls : 0) +
          (source === 'local_preview' ? 1 : 0),
        widgetMessagesUsed: usage.monthKey === monthKey ? usage.widgetMessagesUsed ?? 0 : 0,
        tokensEstimated: (usage.monthKey === monthKey ? usage.tokensEstimated : 0) + tokens,
        updatedAt: new Date().toISOString(),
      };
      setUsage(next);
      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveUsageMetric(firebaseUser.uid, next);
      }
    },
    [organization.ownerId, usage, workspaceMode, firebaseUser]
  );

  const createConversation = useCallback(async (initialTitle?: string): Promise<string> => {
    const id = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const title = (initialTitle || 'New conversation').trim().slice(0, 60);
    const thread: ChatConversation = {
      id,
      ownerId: organization.ownerId,
      title,
      createdAt: now,
      updatedAt: now,
    };
    if (workspaceMode === 'cloud' && firebaseUser) {
      await upsertChatThread(firebaseUser.uid, { id, title }).catch(() => {});
    }
    setConversations((prev) => [thread, ...prev]);
    setActiveConversationId(id);
    return id;
  }, [organization.ownerId, workspaceMode, firebaseUser]);

  const selectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
  }, []);

  const deleteConversation = useCallback(async (id: string) => {
    if (workspaceMode === 'cloud' && firebaseUser) {
      await removeChatThread(firebaseUser.uid, id).catch(() => {});
    }
    setMessages((prev) => prev.filter((m) => m.conversationId !== id));
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fallback = createDefaultConversation(organization.ownerId);
        setActiveConversationId(fallback.id);
        return [fallback];
      }
      if (activeConversationId === id) {
        setActiveConversationId(remaining[0].id);
      }
      return remaining;
    });
  }, [workspaceMode, firebaseUser, organization.ownerId, activeConversationId]);

  const appendMessage = useCallback(
    async (msg: Omit<ChatMessage, 'id' | 'ownerId' | 'createdAt'>): Promise<ChatMessage> => {
      const convId = msg.conversationId || activeConversationId || DEFAULT_THREAD_ID;
      const now = new Date().toISOString();

      // Auto-title thread from first user prompt if still generic
      if (msg.role === 'user') {
        const autoTitle = msg.content.trim().slice(0, 42);
        setConversations((prev) => {
          const exists = prev.find((c) => c.id === convId);
          if (!exists) {
            return [{ id: convId, ownerId: organization.ownerId, title: autoTitle, createdAt: now, updatedAt: now }, ...prev];
          }
          const nextTitle =
            exists.title === 'New conversation' || exists.title === 'Main Portfolio Chat'
              ? autoTitle
              : exists.title;
          return prev
            .map((c) => (c.id === convId ? { ...c, title: nextTitle, updatedAt: now } : c))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        });
        if (workspaceMode === 'cloud' && firebaseUser) {
          upsertChatThread(firebaseUser.uid, { id: convId, title: autoTitle }).catch(() => {});
        }
      }

      if (workspaceMode === 'cloud' && firebaseUser) {
        const { proposedOperation, toolName: _t, retryPrompt: _r, ...storable } = msg;
        const saved = await saveChatMessage(firebaseUser.uid, {
          ...storable,
          conversationId: convId,
        });
        const withOp: ChatMessage = {
          ...saved,
          conversationId: convId,
          ...(proposedOperation ? { proposedOperation } : {}),
          ...(msg.toolName ? { toolName: msg.toolName } : {}),
          ...(msg.retryPrompt ? { retryPrompt: msg.retryPrompt } : {}),
        };
        setMessages((prev) => [...prev, withOp]);
        return withOp;
      }
      const local: ChatMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: organization.ownerId,
        ...msg,
        conversationId: convId,
        createdAt: now,
      };
      setMessages((prev) => [...prev, local]);
      return local;
    },
    [workspaceMode, firebaseUser, organization.ownerId, activeConversationId]
  );

  const executeOperation = useCallback(
    async (op: ProposedOperation, source: 'groq' | 'openrouter' | 'local_preview'): Promise<string> => {
      const actor: AuditActor =
        source === 'groq' ? 'ai_groq' : source === 'openrouter' ? 'ai_openrouter' : 'local_preview';
      const idemKey = op.idempotencyKey || `${op.type}_${op.propertyId ?? op.leadName ?? ''}_${Date.now()}`;

      switch (op.type) {
        case 'mark_sold': {
          if (!op.propertyId) throw new Error('Missing target property.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found in portfolio.');
          const transition = validateStatusTransition(prop.status, 'Sold');
          if (!transition.ok) throw new Error(transition.error || 'Property is already Sold.');

          const salePrice = op.price ?? prop.price;
          const additionalPayment =
            op.paymentStatus === 'Fully Paid'
              ? Math.max(0, salePrice - prop.paidAmount)
              : typeof op.paymentAmount === 'number'
                ? Math.max(0, op.paymentAmount)
                : 0;
          const paymentCheck = validatePaymentAmount({
            amount: additionalPayment,
            price: salePrice,
            alreadyPaid: prop.paidAmount,
            allowZero: true,
          });
          if (!paymentCheck.ok) throw new Error(paymentCheck.error || 'Invalid sale payment amount.');

          const soldMonth = getMonthKey();
          if (workspaceMode === 'cloud' && firebaseUser) {
            const res = await recordPropertySaleAtomic({
              uid: firebaseUser.uid,
              propertyId: prop.id,
              salePrice,
              collectedPayment: additionalPayment,
              clientName: op.clientName || prop.clientName || 'Buyer',
              paymentMethod: op.paymentMethod || 'Wire',
              referenceCode: op.referenceCode || '',
              notes: `Marked Sold via assistant (${additionalPayment > 0 ? 'payment collected' : 'awaiting payment'}).`,
              idempotencyKey: idemKey,
              soldMonth,
            });
            const now = new Date().toISOString();
            setProperties((prev) =>
              prev.map((p) => (p.id === prop.id ? { ...p, ...res.propertyPatch, updatedAt: now } : p))
            );
            if (res.transaction) {
              setTransactions((prev) => [res.transaction!, ...prev]);
            }
            await recordAudit({
              actor,
              action: 'sale_completed',
              entityType: 'property',
              entityId: prop.id,
              entityName: prop.name,
              summary: `Marked ${prop.name} as Sold (${formatCurrency(salePrice, organization.currency)}, ${res.propertyPatch.paymentStatus}).`,
              amount: additionalPayment,
            });
            return `${prop.name} has been marked as SOLD. Sale value: ${formatCurrency(salePrice, organization.currency)}. Payment status: ${res.propertyPatch.paymentStatus}.`;
          }

          const nextPaid = prop.paidAmount + additionalPayment;
          const paymentStatus = op.paymentStatus ?? derivePaymentStatus(salePrice, nextPaid);
          await updateProperty(
            prop.id,
            { status: 'Sold', price: salePrice, paidAmount: nextPaid, paymentStatus, soldMonth },
            actor,
            'sale_completed',
            `Marked ${prop.name} as Sold (${formatCurrency(salePrice, organization.currency)}, ${paymentStatus}).`,
            additionalPayment
          );
          const txAmount = additionalPayment > 0 ? additionalPayment : Math.max(0, salePrice - nextPaid);
          if (txAmount > 0) {
            await recordTransaction(
              {
                propertyId: prop.id,
                propertyName: prop.name,
                type: 'Sale',
                status: additionalPayment > 0 ? 'Completed' : 'Pending',
                amount: txAmount,
                partyName: op.clientName || prop.clientName || 'Buyer',
                paymentMethod: op.paymentMethod || 'Wire',
                referenceCode: op.referenceCode || '',
                notes:
                  additionalPayment > 0
                    ? `Collected payment recorded when ${prop.name} was marked Sold.`
                    : `Pending sale contract balance recorded until payment is collected.`,
                idempotencyKey: idemKey,
                occurredAt: new Date().toISOString(),
              },
              actor
            );
          }
          return `${prop.name} has been marked as SOLD. Sale value: ${formatCurrency(salePrice, organization.currency)}. Payment status: ${paymentStatus}.`;
        }
        case 'mark_reserved': {
          if (!op.propertyId) throw new Error('Missing target property.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          const transition = validateStatusTransition(prop.status, 'Reserved');
          if (!transition.ok) throw new Error(transition.error || 'Cannot reserve a Sold property.');
          await updateProperty(prop.id, { status: 'Reserved' }, actor, 'status_changed', `Marked ${prop.name} as Reserved.`);
          return `${prop.name} (#${prop.code}) has been marked as RESERVED.`;
        }
        case 'mark_available': {
          if (!op.propertyId) throw new Error('Missing target property.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          const transition = validateStatusTransition(prop.status, 'Available');
          if (!transition.ok) throw new Error(transition.error || 'Cannot revert a Sold property automatically.');
          await updateProperty(prop.id, { status: 'Available' }, actor, 'status_changed', `Marked ${prop.name} as Available.`);
          return `${prop.name} (#${prop.code}) is now marked as AVAILABLE.`;
        }
        case 'update_price': {
          if (!op.propertyId || typeof op.price !== 'number' || !Number.isFinite(op.price) || op.price < 0) {
            throw new Error('Invalid price update.');
          }
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          await updateProperty(
            prop.id,
            { price: op.price },
            actor,
            'price_updated',
            `Updated ${prop.name} price from ${formatCurrency(prop.price, organization.currency)} to ${formatCurrency(op.price, organization.currency)}.`,
            op.price
          );
          return `Price updated for ${prop.name}. Previous: ${formatCurrency(prop.price, organization.currency)}. New price: ${formatCurrency(op.price, organization.currency)}.`;
        }
        case 'record_payment': {
          if (!op.propertyId || typeof op.paymentAmount !== 'number') throw new Error('Invalid payment.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          const payCheck = validatePaymentAmount({
            amount: op.paymentAmount,
            price: prop.price,
            alreadyPaid: prop.paidAmount,
            allowZero: false,
          });
          if (!payCheck.ok) throw new Error(payCheck.error || 'Invalid payment amount.');

          if (workspaceMode === 'cloud' && firebaseUser) {
            const res = await recordPropertyPaymentAtomic({
              uid: firebaseUser.uid,
              propertyId: prop.id,
              amount: op.paymentAmount,
              transactionType: op.transactionType || 'Installment Payment',
              clientName: op.clientName ?? prop.clientName,
              paymentMethod: op.paymentMethod || 'Bank Transfer',
              referenceCode: op.referenceCode || '',
              notes: 'Payment recorded via AI chat.',
              idempotencyKey: idemKey,
            });
            const now = new Date().toISOString();
            setProperties((prev) =>
              prev.map((p) =>
                p.id === prop.id
                  ? { ...p, paidAmount: res.paidAmount, paymentStatus: res.paymentStatus, clientName: res.clientName, updatedAt: now }
                  : p
              )
            );
            setTransactions((prev) => [res.transaction, ...prev]);
            await recordAudit({
              actor,
              action: 'payment_recorded',
              entityType: 'payment',
              entityId: prop.id,
              entityName: prop.name,
              summary: `Recorded ${formatCurrency(op.paymentAmount, organization.currency)} payment for ${prop.name}${op.clientName ? ` from ${op.clientName}` : ''}.`,
              amount: op.paymentAmount,
            });
            return `Payment recorded: ${formatCurrency(op.paymentAmount, organization.currency)} applied to ${prop.name}. Total collected: ${formatCurrency(res.paidAmount, organization.currency)} (${res.paymentStatus}).`;
          }

          const newPaid = prop.paidAmount + op.paymentAmount;
          const paymentStatus = derivePaymentStatus(prop.price, newPaid);
          await updateProperty(
            prop.id,
            { paidAmount: newPaid, paymentStatus, clientName: op.clientName ?? prop.clientName },
            actor,
            'payment_recorded',
            `Recorded ${formatCurrency(op.paymentAmount, organization.currency)} payment for ${prop.name}${op.clientName ? ` from ${op.clientName}` : ''}.`,
            op.paymentAmount
          );
          await recordTransaction(
            {
              propertyId: prop.id,
              propertyName: prop.name,
              type: op.transactionType || 'Installment Payment',
              status: 'Completed',
              amount: op.paymentAmount,
              partyName: op.clientName || prop.clientName || 'Client',
              paymentMethod: op.paymentMethod || 'Bank Transfer',
              referenceCode: op.referenceCode || '',
              notes: `Payment recorded via AI chat.`,
              idempotencyKey: idemKey,
              occurredAt: new Date().toISOString(),
            },
            actor
          );
          return `Payment recorded: ${formatCurrency(op.paymentAmount, organization.currency)} applied to ${prop.name} and logged in Transactions. Total collected: ${formatCurrency(newPaid, organization.currency)} (${paymentStatus}).`;
        }
        case 'record_transaction': {
          const amount = op.paymentAmount ?? op.price ?? 0;
          if (amount <= 0) throw new Error('Transaction amount must be positive.');
          const prop = op.propertyId ? properties.find((p) => p.id === op.propertyId) : undefined;
          const tx = await recordTransaction(
            {
              propertyId: prop?.id ?? '',
              propertyName: prop?.name ?? op.propertyName ?? 'General',
              type: op.transactionType || 'Installment Payment',
              status: 'Completed',
              amount,
              partyName: op.clientName || prop?.clientName || 'Client',
              paymentMethod: op.paymentMethod || 'Wire',
              referenceCode: op.referenceCode || '',
              notes: op.notes || 'Recorded via AI Business Manager.',
              idempotencyKey: idemKey,
              occurredAt: new Date().toISOString(),
            },
            actor
          );
          return `Transaction ${tx.referenceCode} recorded (${tx.type}, ${formatCurrency(tx.amount, organization.currency)}).`;
        }
        case 'create_lead': {
          if (!op.leadName) throw new Error('Missing lead name.');
          const created = await addLead(
            {
              name: op.leadName,
              email: op.leadEmail || '',
              phone: op.leadPhone || '',
              contactType: op.contactType || 'Buyer',
              stage: 'New',
              source: 'AI Chat',
              propertyId: op.propertyId || '',
              propertyName: op.propertyName || '',
              budget: op.budget || 0,
              notes: op.notes || 'Created via AI Business Manager.',
              preferredDate: op.preferredDate || '',
              assignedTo: organization.ownerName,
            },
            actor
          );
          return `Lead created: ${created.name} (${created.contactType})${created.propertyName ? ` linked to ${created.propertyName}` : ''}.`;
        }
        case 'add_property': {
          if (!op.address || typeof op.price !== 'number') throw new Error('Missing address or price.');
          const created = await addProperty(
            {
              code: op.code || String(101 + properties.length),
              name: op.propertyName || op.address,
              address: op.address,
              propertyType: op.propertyType || 'House',
              moduleType: 'real_estate',
              price: op.price,
              paidAmount: 0,
              status: 'Available',
              paymentStatus: 'Unpaid',
              clientName: op.clientName || '',
              clientEmail: op.clientEmail || '',
              clientPhone: op.clientPhone || '',
              description: op.description || `Property added via AI conversation at ${op.address}.`,
              bedrooms: op.bedrooms,
              bathrooms: op.bathrooms,
              imageUrl: SEED_IMAGES.oakStreet,
              imageCount: 1,
              soldMonth: '',
            },
            actor
          );
          return `Added "${created.name}" (#${created.code}) at ${created.address}. List price: ${formatCurrency(created.price, organization.currency)}. Status: Available. You can upload property photos from My Properties.`;
        }
        case 'delete_property': {
          if (!op.propertyId) throw new Error('Missing property to delete.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          await deleteProperty(prop.id, actor);
          return `"${prop.name}" (#${prop.code}) has been permanently deleted from your portfolio.`;
        }
        default:
          return 'No database change was needed.';
      }
    },
    [properties, updateProperty, addProperty, deleteProperty, addLead, recordTransaction, organization.currency, organization.ownerName]
  );

  const confirmPendingOperation = useCallback(
    async (messageId: string) => {
      const target = messages.find((m) => m.id === messageId);
      if (!target || !target.proposedOperation) return;

      const source: 'groq' | 'openrouter' | 'local_preview' =
        target.provider === 'groq' || target.provider === 'openrouter'
          ? target.provider
          : 'local_preview';

      try {
        const confirmationText = await executeOperation(
          { ...target.proposedOperation, idempotencyKey: `confirm_${messageId}` },
          source
        );
        if (workspaceMode === 'cloud' && firebaseUser) {
          await updateChatMessageStatus(firebaseUser.uid, messageId, 'executed');
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId ? { ...m, status: 'executed', proposedOperation: undefined } : m
          )
        );
        await appendMessage({
          role: 'assistant',
          content: confirmationText,
          provider: source,
          model: target.model,
          intent: target.intent,
          toolName: target.toolName,
          status: 'executed',
        });
        showToast('Database updated.');
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Database update failed.';
        showToast(errMsg, 'error');
        await appendMessage({
          role: 'assistant',
          content: `Operation failed and was not saved: ${errMsg}`,
          provider: 'system',
          model: 'validator',
          intent: 'error',
          status: 'error',
        });
      }
    },
    [messages, executeOperation, workspaceMode, firebaseUser, appendMessage, showToast]
  );

  const cancelPendingOperation = useCallback(
    async (messageId: string) => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        await updateChatMessageStatus(firebaseUser.uid, messageId, 'cancelled');
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, status: 'cancelled', proposedOperation: undefined } : m
        )
      );
      await appendMessage({
        role: 'assistant',
        content: 'Cancelled. No changes were made to your portfolio.',
        provider: 'system',
        model: 'estsetup-core',
        intent: 'cancelled',
        status: 'cancelled',
      });
    },
    [workspaceMode, firebaseUser, appendMessage]
  );

  const sendChatMessage = useCallback(
    async (text: string): Promise<SendChatOutcome> => {
      const trimmed = text.trim();
      if (!trimmed) return { ok: false, error: 'Please type a message.' };
      if (chatInFlightRef.current || chatBusy) {
        return { ok: false, error: 'Previous request still running.' };
      }

      const convId = activeConversationId || DEFAULT_THREAD_ID;
      chatInFlightRef.current = true;
      setChatBusy(true);
      try {
        await appendMessage({
          conversationId: convId,
          role: 'user',
          content: trimmed,
          provider: 'user',
          model: 'human',
          intent: 'user_input',
          status: 'sent',
        });

        if (localPreviewMode) {
          const parsed = parseLocalBusinessCommand(trimmed, properties, organization.currency, leads);
          await incrementUsage('local_preview', Math.round(trimmed.length / 4) + 20);

          if (!parsed.operation) {
            await appendMessage({
              conversationId: convId,
              role: 'assistant',
              content: parsed.reply,
              provider: 'local_preview',
              model: 'local-parser',
              intent: parsed.intent,
              toolName: parsed.toolName,
              status: 'sent',
            });
            return { ok: true };
          }

          if (parsed.operation.requiresConfirmation) {
            await appendMessage({
              conversationId: convId,
              role: 'assistant',
              content: parsed.reply,
              provider: 'local_preview',
              model: 'local-parser',
              intent: parsed.intent,
              toolName: parsed.toolName,
              status: 'awaiting_confirmation',
              proposedOperation: parsed.operation,
            });
          } else {
            const receipt = await executeOperation(parsed.operation, 'local_preview');
            await appendMessage({
              conversationId: convId,
              role: 'assistant',
              content: receipt,
              provider: 'local_preview',
              model: 'local-parser',
              intent: parsed.intent,
              toolName: parsed.toolName,
              status: 'executed',
            });
            showToast('Database updated.');
          }
          return { ok: true };
        }

        const threadHistory = messages
          .filter((m) => (m.conversationId || DEFAULT_THREAD_ID) === convId && m.status !== 'error')
          .slice(-8)
          .map((m) => ({
            role: m.role,
            content: m.content,
          }));

        // Strip large data URLs from properties before sending to AI endpoint
        const lightweightProperties = properties.map((p) => ({
          ...p,
          imageUrl: p.imageUrl.startsWith('data:') ? '' : p.imageUrl,
        }));

        const res = await optionalAuthFetch('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            orgId: organization.id,
            message: trimmed,
            idempotencyKey: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            currency: organization.currency,
            preferredModel: organization.aiSettings?.groqModel,
            temperature: organization.aiSettings?.defaultTemperature,
            history: threadHistory,
            properties: lightweightProperties,
            leads,
            transactions,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (res.status === 401) {
            await appendMessage({
              conversationId: convId,
              role: 'assistant',
              content:
                'Sign in to use the live AI business assistant with your real workspace data, or toggle "Use local preview mode" above to try commands offline.',
              provider: 'system',
              model: 'auth-check',
              intent: 'auth_required',
              status: 'error',
              retryPrompt: trimmed,
            });
            return { ok: false, error: data?.error || 'Authentication required.' };
          }
          if (data?.code === 'MISSING_API_KEYS') {
            await appendMessage({
              conversationId: convId,
              role: 'assistant',
              content:
                'Live AI providers are not configured yet on this server. Add GROQ_API_KEY (primary) and optionally OPENROUTER_API_KEY (fallback) in environment variables to enable live inference—or toggle "Use local preview mode" above to test natural-language database updates right now.',
              provider: 'system',
              model: 'config-check',
              intent: 'missing_api_keys',
              status: 'error',
              retryPrompt: trimmed,
            });
            return { ok: false, missingApiKeys: true, error: data.error };
          }
          await appendMessage({
            conversationId: convId,
            role: 'assistant',
            content: `AI provider request failed: ${data?.error || 'Service unavailable.'} No database changes were made.`,
            provider: 'system',
            model: 'error',
            intent: 'provider_error',
            status: 'error',
            retryPrompt: trimmed,
          });
          return { ok: false, error: data?.error };
        }

        const providerUsed: 'groq' | 'openrouter' = data.provider === 'openrouter' ? 'openrouter' : 'groq';
        await incrementUsage(providerUsed, Number(data.tokensEstimated || 120));

        const op = data.operation as ProposedOperation | undefined;
        if (!op) {
          await appendMessage({
            conversationId: convId,
            role: 'assistant',
            content: String(data.reply),
            provider: providerUsed,
            model: String(data.model || providerUsed),
            intent: String(data.intent || 'response'),
            toolName: data.toolName,
            status: 'sent',
          });
          return { ok: true };
        }

        if (op.requiresConfirmation) {
          await appendMessage({
            conversationId: convId,
            role: 'assistant',
            content: String(data.reply),
            provider: providerUsed,
            model: String(data.model || providerUsed),
            intent: String(data.intent || op.type),
            toolName: data.toolName ?? op.toolName,
            status: 'awaiting_confirmation',
            proposedOperation: op,
          });
        } else {
          const receipt = await executeOperation(op, providerUsed);
          await appendMessage({
            conversationId: convId,
            role: 'assistant',
            content: receipt,
            provider: providerUsed,
            model: String(data.model || providerUsed),
            intent: String(data.intent || op.type),
            toolName: data.toolName ?? op.toolName,
            status: 'executed',
          });
          showToast('Database updated.');
        }

        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected chat error.';
        await appendMessage({
          conversationId: convId,
          role: 'assistant',
          content: `Request could not be completed: ${msg}`,
          provider: 'system',
          model: 'error',
          intent: 'error',
          status: 'error',
          retryPrompt: trimmed,
        });
        return { ok: false, error: msg };
      } finally {
        chatInFlightRef.current = false;
        setChatBusy(false);
      }
    },
    [
      chatBusy,
      activeConversationId,
      appendMessage,
      localPreviewMode,
      properties,
      leads,
      transactions,
      organization.currency,
      organization.aiSettings,
      incrementUsage,
      executeOperation,
      messages,
      showToast,
    ]
  );

  // ---- BUSINESS CARE AI, MONITORING, CONSULTATIONS & SUPPORT CASES ----

  const businessHealthReport = useMemo(
    () =>
      auditBusinessHealth({
        organization,
        properties,
        leads,
        transactions,
        websiteBots,
        errorEvents,
        resolvedRuleKeys,
      }),
    [organization, properties, leads, transactions, websiteBots, errorEvents, resolvedRuleKeys]
  );

  const refreshCareRecords = useCallback(async () => {
    if (!authReady || !firebaseUser) return;
    const orgQuery = encodeURIComponent(organization.id);
    try {
      const [consRes, caseRes] = await Promise.all([
        optionalAuthFetch(`/api/consultations?orgId=${orgQuery}`),
        optionalAuthFetch(`/api/support-cases?orgId=${orgQuery}`),
      ]);
      if (consRes.ok) {
        const d = (await consRes.json()) as { consultations?: ConsultationBooking[] };
        setConsultations(d.consultations ?? []);
      }
      if (caseRes.ok) {
        const d = (await caseRes.json()) as {
          cases?: SupportCase[];
          errorEvents?: AppErrorEvent[];
        };
        setSupportCases(d.cases ?? []);
        setErrorEvents(d.errorEvents ?? []);
      }
    } catch {
      // Offline resilient
    }
  }, [authReady, firebaseUser, organization.id]);

  useEffect(() => {
    if (!authReady || loading || !firebaseUser) return;
    void refreshCareRecords();
  }, [authReady, loading, firebaseUser, refreshCareRecords]);

  // Debounced lightweight health snapshot sync for Customer Success monitoring (respects opt-out)
  useEffect(() => {
    if (!authReady || loading || !firebaseUser) return;
    const carePrefs = organization.carePreferences ?? createDefaultCarePreferences();
    if (!carePrefs.enableHealthMonitoring) return;

    const weekAgo = Date.now() - 7 * 24 * 3_600_000;
    const errorCount7d = errorEvents.filter((e) => Date.parse(e.occurredAt) >= weekAgo).length;
    const unfollowedLeadsCount =
      businessHealthReport.openIssues.find((i) => i.ruleKey === 'unfollowed_buyer_inquiries')?.evidenceCount ?? 0;

    const payload = {
      orgId: organization.id,
      businessName: organization.businessName,
      ownerName: organization.ownerName,
      contactEmail: organization.contactEmail,
      overallStatus: businessHealthReport.overallStatus,
      onboardingCompletionPercent: businessHealthReport.onboardingCompletionPercent,
      openIssuesCount: businessHealthReport.counts.totalOpen,
      criticalCount: businessHealthReport.counts.critical,
      highCount: businessHealthReport.counts.high,
      unfollowedLeadsCount,
      errorCount7d,
      allowSupportDiagnostics: carePrefs.allowSupportDiagnostics,
      monitoringDisclosedAt: carePrefs.monitoringDisclosedAt,
      topSignals: businessHealthReport.openIssues.slice(0, 6).map((i) => ({
        ruleKey: i.ruleKey,
        severity: i.severity,
        title: i.title,
        category: i.category,
        evidenceCount: i.evidenceCount,
        recommendedAction: i.recommendedAction,
      })),
    };

    const digest = JSON.stringify(payload);
    if (digest === lastHealthSyncDigestRef.current) return;

    const timer = window.setTimeout(() => {
      lastHealthSyncDigestRef.current = digest;
      optionalAuthFetch('/api/business-care/health-sync', {
        method: 'POST',
        body: digest,
      }).catch(() => {});
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    loading,
    organization.id,
    organization.businessName,
    organization.ownerName,
    organization.contactEmail,
    organization.carePreferences,
    businessHealthReport,
    errorEvents,
  ]);

  const resolveHealthIssue = useCallback(
    async (ruleKey: string) => {
      setResolvedRuleKeys((prev) => (prev.includes(ruleKey) ? prev : [...prev, ruleKey]));
      await recordAudit({
        actor: 'user',
        action: 'health_issue_resolved',
        entityType: 'business_health',
        entityId: ruleKey,
        entityName: ruleKey.replace(/_/g, ' '),
        summary: `Marked Business Health item "${ruleKey.replace(/_/g, ' ')}" as resolved.`,
        amount: 0,
      });
      showToast('Marked recommendation as resolved.');
    },
    [recordAudit, showToast]
  );

  const reopenHealthIssue = useCallback((ruleKey: string) => {
    setResolvedRuleKeys((prev) => prev.filter((k) => k !== ruleKey));
  }, []);

  const toggleOnboardingStep = useCallback(
    async (stepId: string) => {
      const current = organization.onboardingState ?? createDefaultOnboardingState();
      const exists = current.completedStepIds.includes(stepId);
      const nextState = {
        ...current,
        completedStepIds: exists
          ? current.completedStepIds.filter((s) => s !== stepId)
          : [...current.completedStepIds, stepId],
        lastGuidedAt: new Date().toISOString(),
      };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await updateOrganizationCareState(firebaseUser.uid, { onboardingState: nextState });
      }
      setOrganization((prev) => ({
        ...prev,
        onboardingState: nextState,
        updatedAt: new Date().toISOString(),
      }));
    },
    [organization.onboardingState, workspaceMode, firebaseUser]
  );

  const saveCarePreferences = useCallback(
    async (prefs: CareNotificationPreferences) => {
      if (workspaceMode === 'cloud' && firebaseUser) {
        await updateOrganizationCareState(firebaseUser.uid, { carePreferences: prefs });
      }
      setOrganization((prev) => ({
        ...prev,
        carePreferences: prefs,
        updatedAt: new Date().toISOString(),
      }));
      await recordAudit({
        actor: 'user',
        action: 'care_preferences_updated',
        entityType: 'business_health',
        entityId: organization.id,
        entityName: organization.businessName,
        summary: `Updated Business Care monitoring & digest preferences (${prefs.digestFrequency}).`,
        amount: 0,
      });
      showToast('Monitoring & alert preferences updated.');
    },
    [workspaceMode, firebaseUser, organization.id, organization.businessName, recordAudit, showToast]
  );

  const bookConsultation = useCallback(
    async (input: {
      requesterName: string;
      requesterEmail: string;
      requesterPhone: string;
      category: ConsultationCategory;
      date: string;
      timeSlot: string;
      timezone: string;
      notes: string;
    }): Promise<{ ok: true; booking: ConsultationBooking } | { ok: false; error: string }> => {
      const res = await optionalAuthFetch('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({
          orgId: organization.id,
          businessName: organization.businessName,
          ...input,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        booking?: ConsultationBooking;
        error?: string;
      };
      if (!res.ok || !data.booking) {
        return { ok: false, error: data.error || 'Could not complete consultation booking.' };
      }
      setConsultations((prev) => [data.booking!, ...prev]);
      await recordAudit({
        actor: 'user',
        action: 'consultation_booked',
        entityType: 'consultation',
        entityId: data.booking.id,
        entityName: data.booking.category,
        summary: `Booked consultation (${data.booking.confirmationCode}) for ${data.booking.date} at ${data.booking.timeSlot}.`,
        amount: 0,
      });
      showToast(`Consultation requested (${data.booking.confirmationCode}).`);
      return { ok: true, booking: data.booking };
    },
    [organization.id, organization.businessName, recordAudit, showToast]
  );

  const updateConsultation = useCallback(
    async (
      bookingId: string,
      patch: { date?: string; timeSlot?: string; notes?: string; status?: ConsultationStatus }
    ): Promise<{ ok: true; booking: ConsultationBooking } | { ok: false; error: string }> => {
      const res = await optionalAuthFetch(`/api/consultations/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ orgId: organization.id, ...patch }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        booking?: ConsultationBooking;
        error?: string;
      };
      if (!res.ok || !data.booking) {
        return { ok: false, error: data.error || 'Could not update consultation.' };
      }
      setConsultations((prev) => prev.map((b) => (b.id === bookingId ? data.booking! : b)));
      showToast(
        patch.status === 'cancelled' ? 'Consultation cancelled.' : 'Consultation schedule updated.'
      );
      return { ok: true, booking: data.booking };
    },
    [organization.id, showToast]
  );

  const requestSupportCase = useCallback(
    async (input: {
      category: SupportCaseCategory;
      severity: HealthIssueSeverity;
      title: string;
      supportingEvidence: string[];
      recommendedNextAction: string;
      linkedIssueId?: string;
    }): Promise<{ ok: true; supportCase: SupportCase } | { ok: false; error: string }> => {
      const res = await optionalAuthFetch('/api/support-cases', {
        method: 'POST',
        body: JSON.stringify({
          orgId: organization.id,
          businessName: organization.businessName,
          contactEmail: organization.contactEmail,
          ...input,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        supportCase?: SupportCase;
        error?: string;
      };
      if (!res.ok || !data.supportCase) {
        return { ok: false, error: data.error || 'Could not send support request.' };
      }
      setSupportCases((prev) => {
        const exists = prev.some((c) => c.id === data.supportCase!.id);
        return exists
          ? prev.map((c) => (c.id === data.supportCase!.id ? data.supportCase! : c))
          : [data.supportCase!, ...prev];
      });
      await recordAudit({
        actor: 'user',
        action: 'support_case_requested',
        entityType: 'support_case',
        entityId: data.supportCase.id,
        entityName: data.supportCase.title,
        summary: `Requested customer support assistance: ${data.supportCase.title}.`,
        amount: 0,
      });
      showToast('Support assistance request submitted.');
      return { ok: true, supportCase: data.supportCase };
    },
    [organization.id, organization.businessName, organization.contactEmail, recordAudit, showToast]
  );

  const reportAppError = useCallback(
    async (surface: string, errorCode: string, message: string) => {
      try {
        const res = await optionalAuthFetch('/api/telemetry/error', {
          method: 'POST',
          body: JSON.stringify({
            orgId: organization.id,
            surface,
            errorCode,
            message,
            businessName: organization.businessName,
            contactEmail: organization.contactEmail,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { event?: AppErrorEvent };
          if (data.event) {
            setErrorEvents((prev) => [data.event!, ...prev].slice(0, 40));
          }
        }
      } catch {
        // Never throw inside error telemetry reporter
      }
    },
    [organization.id, organization.businessName, organization.contactEmail]
  );

  const askBusinessCareGuide = useCallback(
    async (
      question: string,
      currentRoute: AppRoute,
      history: Array<{ role: 'user' | 'assistant'; content: string }>
    ): Promise<{
      reply: string;
      steps: string[];
      targetRoute?: AppRoute;
      suggestConsultation: boolean;
    }> => {
      const nextMilestone = businessHealthReport.onboardingMilestones.find((m) => !m.completed) ?? null;
      const res = await optionalAuthFetch('/api/business-care/guide', {
        method: 'POST',
        body: JSON.stringify({
          question,
          currentRoute,
          businessName: organization.businessName,
          overallStatus: businessHealthReport.overallStatus,
          onboardingCompletionPercent: businessHealthReport.onboardingCompletionPercent,
          openIssues: businessHealthReport.openIssues.slice(0, 8).map((i) => ({
            title: i.title,
            severity: i.severity,
            recommendedAction: i.recommendedAction,
            targetRoute: i.targetRoute,
            evidenceCount: i.evidenceCount,
          })),
          nextMilestone: nextMilestone
            ? {
                title: nextMilestone.title,
                plainSummary: nextMilestone.plainSummary,
                targetRoute: nextMilestone.targetRoute,
                actionLabel: nextMilestone.actionLabel,
              }
            : null,
          history,
        }),
      });
      if (!res.ok) {
        return {
          reply:
            'Here is the clearest next step based on your workspace: review your open recommendations in Business Health or schedule a short live walkthrough with our team.',
          steps: ['Open Business Health from the left menu.', 'Click Fix now next to the highest-priority item.'],
          targetRoute: 'health',
          suggestConsultation: true,
        };
      }
      const data = (await res.json()) as {
        reply: string;
        steps: string[];
        targetRoute?: AppRoute;
        suggestConsultation: boolean;
      };
      return {
        reply: data.reply,
        steps: data.steps ?? [],
        targetRoute: data.targetRoute,
        suggestConsultation: Boolean(data.suggestConsultation),
      };
    },
    [businessHealthReport, organization.businessName]
  );

  return {
    firebaseUser,
    authReady,
    workspaceMode,
    loading,
    error,
    toast,
    organization,
    members,
    properties,
    leads,
    transactions,
    websiteBot,
    websiteBots,
    activeBotId,
    visitorConversations,
    conversations,
    activeConversationId,
    messages,
    auditLogs,
    usage,
    aiStatus,
    chatBusy,
    localPreviewMode,
    setLocalPreviewMode,
    businessHealthReport,
    consultations,
    supportCases,
    errorEvents,
    signIn,
    signOut,
    resetDemoWorkspace,
    loadSampleDataIntoCloud,
    addProperty,
    updateProperty,
    deleteProperty,
    loadPropertyImages,
    savePropertyImages,
    addLead,
    updateLead,
    deleteLead,
    recordTransaction,
    addMember,
    updateMemberRole,
    removeMember,
    selectWebsiteBot,
    createWebsiteBot,
    saveWebsiteBot,
    toggleBotEnabled,
    deleteWebsiteBot,
    verifyBotDomain,
    syncWidgetLeads,
    saveOrgSettings,
    savePropertyWebsite,
    createConversation,
    selectConversation,
    deleteConversation,
    sendChatMessage,
    confirmPendingOperation,
    cancelPendingOperation,
    resolveHealthIssue,
    reopenHealthIssue,
    toggleOnboardingStep,
    saveCarePreferences,
    bookConsultation,
    updateConsultation,
    requestSupportCase,
    reportAppError,
    askBusinessCareGuide,
    refreshCareRecords,
    showToast,
  };
}
