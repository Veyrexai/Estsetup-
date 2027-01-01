import { useCallback, useEffect, useRef, useState } from 'react';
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
  fetchWebsiteBot,
  loadOrCreateOrganization,
  patchLead,
  patchMember,
  patchProperty,
  removeChatThread,
  removeLeadDoc,
  removeMemberDoc,
  removeProperty,
  saveChatMessage,
  saveMember,
  saveNewLead,
  saveNewProperty,
  saveNewTransaction,
  saveUsageMetric,
  saveWebsiteBotDoc,
  syncPropertyImages,
  updateChatMessageStatus,
  updateOrganizationSettings,
  upsertChatThread,
} from '../lib/firestoreStore';
import {
  getCoverImageUrl,
  idbDeletePropertyImages,
  idbLoadPropertyImages,
  idbSavePropertyImages,
  normalizeCoverImages,
} from '../lib/imageUtils';
import { derivePaymentStatus, formatCurrency, getMonthKey } from '../lib/businessLogic';
import { parseLocalBusinessCommand } from '../lib/commandEngine';
import {
  createDefaultOrganization,
  createDefaultWebsiteBot,
  createInitialUsage,
  createSeedAuditLogs,
  createSeedLeads,
  createSeedMembers,
  createSeedMessages,
  createSeedProperties,
  createSeedTransactions,
  createSeedVisitorConversations,
  SEED_IMAGES,
} from '../data/seedData';
import type {
  AIStatusResponse,
  AuditActor,
  AuditLog,
  ChatConversation,
  ChatMessage,
  FinancialTransaction,
  Lead,
  LeadDraft,
  MemberRole,
  Organization,
  OrganizationMember,
  Property,
  PropertyDraft,
  PropertyImageItem,
  ProposedOperation,
  PublicPropertyListing,
  TransactionDraft,
  UsageMetric,
  VisitorConversation,
  WebsiteBotConfig,
  WorkspaceMode,
} from '../types/domain';

const DEMO_STORAGE_KEY = 'estsetup_demo_workspace_v2';

const DEFAULT_THREAD_ID = 'default';

interface DemoState {
  organization: Organization;
  members: OrganizationMember[];
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  websiteBot: WebsiteBotConfig;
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
  const bot = createDefaultWebsiteBot(ownerId);
  return {
    organization: org,
    members: createSeedMembers(ownerId, org.ownerName, org.contactEmail),
    properties: createSeedProperties(ownerId),
    leads: createSeedLeads(ownerId),
    transactions: createSeedTransactions(ownerId),
    websiteBot: bot,
    visitorConversations: createSeedVisitorConversations(ownerId, bot.widgetId),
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
    // Support seamless upgrade from v1 demo storage if present
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY) || window.localStorage.getItem('estsetup_demo_workspace_v1');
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
    return {
      organization: parsed.organization,
      members: Array.isArray(parsed.members) && parsed.members.length > 0 ? parsed.members : fresh.members,
      properties: parsed.properties,
      leads: Array.isArray(parsed.leads) ? parsed.leads : fresh.leads,
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : fresh.transactions,
      websiteBot: parsed.websiteBot ?? fresh.websiteBot,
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
  const [websiteBot, setWebsiteBot] = useState<WebsiteBotConfig>(() => initialDemoRef.current!.websiteBot);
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

  const [aiStatus, setAiStatus] = useState<AIStatusResponse | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const chatInFlightRef = useRef(false);
  const [localPreviewMode, setLocalPreviewMode] = useState(false);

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
          groqModel: 'llama-3.3-70b-versatile',
          openRouterModel: 'meta-llama/llama-3.3-70b-instruct',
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
        setWebsiteBot(demo.websiteBot);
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
        const [org, mems, props, leadDocs, txDocs, botDoc, threadDocs, msgs, logs, usageDoc] = await Promise.all([
          loadOrCreateOrganization(user.uid, user.displayName ?? 'Owner', user.email ?? ''),
          fetchMembers(user.uid).catch(() => []),
          fetchProperties(user.uid),
          fetchLeads(user.uid).catch(() => []),
          fetchTransactions(user.uid).catch(() => []),
          fetchWebsiteBot(user.uid).catch(() => null),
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
        setWebsiteBot(botDoc ?? createDefaultWebsiteBot(user.uid));
        setVisitorConversations([]);
        const resolvedThreads =
          threadDocs.length > 0 ? threadDocs : [createDefaultConversation(user.uid)];
        setConversations(resolvedThreads);
        setActiveConversationId(resolvedThreads[0].id);
        setMessages(
          msgs.length > 0
            ? msgs.map((m) => ({ ...m, conversationId: m.conversationId || resolvedThreads[0].id }))
            : createSeedMessages(user.uid).map((m) => ({ ...m, conversationId: resolvedThreads[0].id }))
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
        websiteBot,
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
    websiteBot,
    visitorConversations,
    conversations,
    messages,
    auditLogs,
    usage,
  ]);

  // Keep server's public widget projection synced (strictly public-safe fields only!)
  useEffect(() => {
    if (!authReady || loading) return;
    const publicListings: PublicPropertyListing[] = properties
      .filter((p) => (websiteBot.includeSoldListings ? true : p.status !== 'Sold'))
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        address: p.address,
        propertyType: p.propertyType,
        price: p.price,
        status: p.status,
        description: p.description.slice(0, 600),
        imageUrl: p.imageUrl.length <= 350_000 ? p.imageUrl : '',
      }));

    const timer = window.setTimeout(() => {
      optionalAuthFetch('/api/widget/register', {
        method: 'POST',
        body: JSON.stringify({
          widgetId: websiteBot.widgetId,
          botName: websiteBot.botName,
          welcomeMessage: websiteBot.welcomeMessage,
          brandColor: websiteBot.brandColor,
          businessSummary: websiteBot.businessSummary,
          businessName: organization.businessName,
          currency: organization.currency,
          faqs: websiteBot.faqs,
          allowedDomains: websiteBot.allowedDomains,
          enabled: websiteBot.enabled,
          collectPhone: websiteBot.collectPhone,
          bookingEnabled: websiteBot.bookingEnabled,
          publicListings,
        }),
      }).catch(() => {
        // Non-fatal during offline states
      });
    }, 600);

    return () => window.clearTimeout(timer);
  }, [authReady, loading, websiteBot, properties, organization.businessName, organization.currency]);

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
    setWebsiteBot(fresh.websiteBot);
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
    },
    [properties, workspaceMode, firebaseUser, organization.currency, recordAudit, savePropertyImages]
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

  // ---- WEBSITE AI BOT ----
  const saveWebsiteBot = useCallback(
    async (nextBot: WebsiteBotConfig) => {
      const updated = { ...nextBot, updatedAt: new Date().toISOString() };
      if (workspaceMode === 'cloud' && firebaseUser) {
        await saveWebsiteBotDoc(firebaseUser.uid, updated);
      }
      setWebsiteBot(updated);
      await recordAudit({
        actor: 'user',
        action: 'website_bot_updated',
        entityType: 'website_bot',
        entityId: updated.widgetId,
        entityName: updated.botName,
        summary: `Updated Website AI Bot "${updated.botName}" (${updated.allowedDomains.length} allowed domains).`,
        amount: 0,
      });
      showToast('Website AI Bot saved and synced.');
    },
    [workspaceMode, firebaseUser, recordAudit, showToast]
  );

  const syncWidgetLeads = useCallback(async () => {
    try {
      const res = await optionalAuthFetch(`/api/widget/${encodeURIComponent(websiteBot.widgetId)}/leads`);
      if (!res.ok) return 0;
      const data = (await res.json()) as {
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
      const incoming = data.leads ?? [];
      let addedCount = 0;
      for (const item of incoming) {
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
            },
            'website_bot'
          );
          addedCount += 1;
        }
      }
      if (addedCount > 0) {
        setWebsiteBot((prev) => ({
          ...prev,
          totalLeadsCaptured: prev.totalLeadsCaptured + addedCount,
          lastActiveAt: new Date().toISOString(),
        }));
        showToast(`Synced ${addedCount} new ${addedCount === 1 ? 'lead' : 'leads'} from Website AI Bot.`);
      }
      return addedCount;
    } catch {
      return 0;
    }
  }, [websiteBot.widgetId, leads, addLead, showToast]);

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
        summary: 'Updated business profile and notification preferences.',
        amount: 0,
      });
      showToast('Settings saved.');
    },
    [workspaceMode, firebaseUser, organization.id, recordAudit, showToast]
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
          const salePrice = op.price ?? prop.price;
          const paid = op.paymentStatus === 'Fully Paid' ? salePrice : op.paymentAmount ?? prop.paidAmount;
          const paymentStatus = op.paymentStatus ?? derivePaymentStatus(salePrice, paid);
          await updateProperty(
            prop.id,
            { status: 'Sold', price: salePrice, paidAmount: paid, paymentStatus, soldMonth: getMonthKey() },
            actor,
            'sale_completed',
            `Marked ${prop.name} as Sold (${formatCurrency(salePrice, organization.currency)}, ${paymentStatus}).`,
            salePrice
          );
          await recordTransaction(
            {
              propertyId: prop.id,
              propertyName: prop.name,
              type: 'Sale',
              status: 'Completed',
              amount: salePrice,
              partyName: op.clientName || prop.clientName || 'Buyer',
              paymentMethod: op.paymentMethod || 'Wire',
              referenceCode: op.referenceCode || '',
              notes: `Recorded automatically when ${prop.name} was marked Sold via AI.`,
              idempotencyKey: idemKey,
              occurredAt: new Date().toISOString(),
            },
            actor
          );
          return `${prop.name} has been marked as SOLD and recorded in Transactions. Sale price: ${formatCurrency(salePrice, organization.currency)}. Payment status: ${paymentStatus}.`;
        }
        case 'mark_reserved': {
          if (!op.propertyId) throw new Error('Missing target property.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          await updateProperty(prop.id, { status: 'Reserved' }, actor, 'status_changed', `Marked ${prop.name} as Reserved.`);
          return `${prop.name} (#${prop.code}) has been marked as RESERVED.`;
        }
        case 'mark_available': {
          if (!op.propertyId) throw new Error('Missing target property.');
          const prop = properties.find((p) => p.id === op.propertyId);
          if (!prop) throw new Error('Target property not found.');
          await updateProperty(prop.id, { status: 'Available' }, actor, 'status_changed', `Marked ${prop.name} as Available.`);
          return `${prop.name} (#${prop.code}) is now marked as AVAILABLE.`;
        }
        case 'update_price': {
          if (!op.propertyId || typeof op.price !== 'number') throw new Error('Invalid price update.');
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
          return `Payment recorded: ${formatCurrency(op.paymentAmount, organization.currency)} applied to ${prop.name} and logged in Transactions. Total paid: ${formatCurrency(newPaid, organization.currency)} (${paymentStatus}).`;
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
              imageUrl: SEED_IMAGES.oakStreet,
              soldMonth: '',
            },
            actor
          );
          return `Added "${created.name}" (#${created.code}) at ${created.address}. List price: ${formatCurrency(created.price, organization.currency)}. Status: Available.`;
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
            message: trimmed,
            idempotencyKey: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            currency: organization.currency,
            history: threadHistory,
            properties: lightweightProperties,
            leads,
            transactions,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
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
      incrementUsage,
      executeOperation,
      messages,
      showToast,
    ]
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
    saveWebsiteBot,
    syncWidgetLeads,
    saveOrgSettings,
    createConversation,
    selectConversation,
    deleteConversation,
    sendChatMessage,
    confirmPendingOperation,
    cancelPendingOperation,
    showToast,
  };
}
