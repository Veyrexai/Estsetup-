import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getMonthKey } from './businessLogic';
import { createDefaultOrganization, createInitialUsage } from '../data/seedData';
import type {
  AuditLog,
  ChatConversation,
  ChatMessage,
  FinancialTransaction,
  Lead,
  LeadDraft,
  Organization,
  OrganizationMember,
  Property,
  PropertyDraft,
  PropertyImageItem,
  TransactionDraft,
  UsageMetric,
  WebsiteBotConfig,
} from '../types/domain';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `id_${Date.now()}`;
}

export async function loadOrCreateOrganization(
  uid: string,
  displayName: string,
  email: string
): Promise<Organization> {
  const orgPath = `organizations/${uid}`;
  try {
    const ref = doc(db, 'organizations', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        id: snap.id,
        ownerId: String(d.ownerId),
        businessName: String(d.businessName),
        ownerName: String(d.ownerName),
        contactEmail: String(d.contactEmail ?? ''),
        contactPhone: String(d.contactPhone ?? ''),
        currency: d.currency,
        timezone: String(d.timezone ?? 'UTC'),
        assetModule: d.assetModule ?? 'real_estate',
        planName: String(d.planName),
        setupFee: Number(d.setupFee),
        monthlyFee: Number(d.monthlyFee),
        includedMessages: Number(d.includedMessages),
        overagePerMessage: Number(d.overagePerMessage),
        notifySales: Boolean(d.notifySales),
        notifyPayments: Boolean(d.notifyPayments),
        notifyUsage: Boolean(d.notifyUsage),
        createdAt: toIsoString(d.createdAt),
        updatedAt: toIsoString(d.updatedAt),
      };
    }

    const defaults = createDefaultOrganization(uid, displayName || 'Owner', email || '');
    await setDoc(ref, {
      ownerId: uid,
      businessName: defaults.businessName.slice(0, 120),
      ownerName: defaults.ownerName.slice(0, 100),
      contactEmail: defaults.contactEmail.slice(0, 160),
      contactPhone: defaults.contactPhone.slice(0, 40),
      currency: defaults.currency,
      timezone: defaults.timezone.slice(0, 64),
      assetModule: defaults.assetModule,
      planName: defaults.planName.slice(0, 64),
      setupFee: defaults.setupFee,
      monthlyFee: defaults.monthlyFee,
      includedMessages: defaults.includedMessages,
      overagePerMessage: defaults.overagePerMessage,
      notifySales: defaults.notifySales,
      notifyPayments: defaults.notifyPayments,
      notifyUsage: defaults.notifyUsage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, orgPath);
  }
}

export async function updateOrganizationSettings(
  uid: string,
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
): Promise<void> {
  const orgPath = `organizations/${uid}`;
  try {
    await updateDoc(doc(db, 'organizations', uid), {
      businessName: patch.businessName.trim().slice(0, 120),
      ownerName: patch.ownerName.trim().slice(0, 100),
      contactEmail: patch.contactEmail.trim().slice(0, 160),
      contactPhone: patch.contactPhone.trim().slice(0, 40),
      currency: patch.currency,
      timezone: patch.timezone.trim().slice(0, 64),
      notifySales: patch.notifySales,
      notifyPayments: patch.notifyPayments,
      notifyUsage: patch.notifyUsage,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orgPath);
  }
}

export async function fetchProperties(uid: string): Promise<Property[]> {
  const path = `organizations/${uid}/properties`;
  try {
    const q = query(
      collection(db, 'organizations', uid, 'properties'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        code: String(data.code ?? ''),
        name: String(data.name ?? ''),
        address: String(data.address ?? ''),
        propertyType: data.propertyType,
        moduleType: data.moduleType ?? 'real_estate',
        price: Number(data.price ?? 0),
        paidAmount: Number(data.paidAmount ?? 0),
        status: data.status,
        paymentStatus: data.paymentStatus,
        clientName: String(data.clientName ?? ''),
        clientEmail: String(data.clientEmail ?? ''),
        clientPhone: String(data.clientPhone ?? ''),
        sellerName: String(data.sellerName ?? ''),
        sellerEmail: String(data.sellerEmail ?? ''),
        sellerPhone: String(data.sellerPhone ?? ''),
        description: String(data.description ?? ''),
        imageUrl: String(data.imageUrl ?? ''),
        imageCount: typeof data.imageCount === 'number' ? data.imageCount : (data.imageUrl ? 1 : 0),
        soldMonth: String(data.soldMonth ?? ''),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewProperty(uid: string, draft: PropertyDraft, customId?: string): Promise<Property> {
  const id = sanitizeId(customId || `prop_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `organizations/${uid}/properties/${id}`;
  try {
    await setDoc(doc(db, 'organizations', uid, 'properties', id), {
      ownerId: uid,
      code: draft.code.slice(0, 32),
      name: draft.name.trim().slice(0, 120),
      address: draft.address.trim().slice(0, 240),
      propertyType: draft.propertyType,
      moduleType: draft.moduleType,
      price: Math.max(0, Number(draft.price)),
      paidAmount: Math.max(0, Number(draft.paidAmount)),
      status: draft.status,
      paymentStatus: draft.paymentStatus,
      clientName: draft.clientName.slice(0, 120),
      clientEmail: draft.clientEmail.slice(0, 160),
      clientPhone: draft.clientPhone.slice(0, 40),
      sellerName: (draft.sellerName ?? '').slice(0, 120),
      sellerEmail: (draft.sellerEmail ?? '').slice(0, 160),
      sellerPhone: (draft.sellerPhone ?? '').slice(0, 40),
      description: draft.description.slice(0, 1500),
      imageUrl: draft.imageUrl.slice(0, 350000),
      imageCount: Math.min(10, Math.max(0, Number(draft.imageCount ?? (draft.imageUrl ? 1 : 0)))),
      soldMonth: draft.soldMonth.slice(0, 7),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return { id, ownerId: uid, ...draft, createdAt: now, updatedAt: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function patchProperty(
  uid: string,
  propertyId: string,
  patch: Partial<PropertyDraft>
): Promise<void> {
  const safeId = sanitizeId(propertyId);
  const path = `organizations/${uid}/properties/${safeId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.code !== undefined) clean.code = patch.code.slice(0, 32);
    if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 120);
    if (patch.address !== undefined) clean.address = patch.address.trim().slice(0, 240);
    if (patch.propertyType !== undefined) clean.propertyType = patch.propertyType;
    if (patch.price !== undefined) clean.price = Math.max(0, Number(patch.price));
    if (patch.paidAmount !== undefined) clean.paidAmount = Math.max(0, Number(patch.paidAmount));
    if (patch.status !== undefined) clean.status = patch.status;
    if (patch.paymentStatus !== undefined) clean.paymentStatus = patch.paymentStatus;
    if (patch.clientName !== undefined) clean.clientName = patch.clientName.slice(0, 120);
    if (patch.clientEmail !== undefined) clean.clientEmail = patch.clientEmail.slice(0, 160);
    if (patch.clientPhone !== undefined) clean.clientPhone = patch.clientPhone.slice(0, 40);
    if (patch.sellerName !== undefined) clean.sellerName = patch.sellerName.slice(0, 120);
    if (patch.sellerEmail !== undefined) clean.sellerEmail = patch.sellerEmail.slice(0, 160);
    if (patch.sellerPhone !== undefined) clean.sellerPhone = patch.sellerPhone.slice(0, 40);
    if (patch.description !== undefined) clean.description = patch.description.slice(0, 1500);
    if (patch.imageUrl !== undefined) clean.imageUrl = patch.imageUrl.slice(0, 350000);
    if (patch.imageCount !== undefined) clean.imageCount = Math.min(10, Math.max(0, Number(patch.imageCount)));
    if (patch.soldMonth !== undefined) clean.soldMonth = patch.soldMonth.slice(0, 7);

    await updateDoc(doc(db, 'organizations', uid, 'properties', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeProperty(uid: string, propertyId: string): Promise<void> {
  const safeId = sanitizeId(propertyId);
  const path = `organizations/${uid}/properties/${safeId}`;
  try {
    await deleteDoc(doc(db, 'organizations', uid, 'properties', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- PROPERTY GALLERY IMAGES SUBCOLLECTION (max 10 per property) ----
export async function fetchPropertyImages(
  uid: string,
  propertyId: string
): Promise<PropertyImageItem[]> {
  const safePropId = sanitizeId(propertyId);
  const path = `organizations/${uid}/properties/${safePropId}/images`;
  try {
    const q = query(
      collection(db, 'organizations', uid, 'properties', safePropId, 'images'),
      where('ownerId', '==', uid),
      limit(10)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          url: String(data.url ?? ''),
          isCover: Boolean(data.isCover),
          name: String(data.name ?? 'photo'),
          sizeBytes: Number(data.sizeBytes ?? 0),
          contentType: String(data.contentType ?? 'image/webp'),
          storageBackend: data.storageBackend ?? 'firestore',
          createdAt: toIsoString(data.createdAt),
        } as PropertyImageItem;
      })
      .sort((a, b) => Number(b.isCover) - Number(a.isCover) || a.createdAt.localeCompare(b.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncPropertyImages(
  uid: string,
  propertyId: string,
  images: PropertyImageItem[]
): Promise<void> {
  const safePropId = sanitizeId(propertyId);
  const basePath = `organizations/${uid}/properties/${safePropId}/images`;
  try {
    const existing = await fetchPropertyImages(uid, safePropId);
    const keepIds = new Set(images.map((i) => sanitizeId(i.id)));

    // Delete removed images
    for (const oldImg of existing) {
      const oldSafe = sanitizeId(oldImg.id);
      if (!keepIds.has(oldSafe)) {
        await deleteDoc(doc(db, 'organizations', uid, 'properties', safePropId, 'images', oldSafe));
      }
    }

    // Upsert current images (capped at 10)
    for (const img of images.slice(0, 10)) {
      const imgId = sanitizeId(img.id);
      const ref = doc(db, 'organizations', uid, 'properties', safePropId, 'images', imgId);
      const prev = await getDoc(ref);
      const payload = {
        ownerId: uid,
        propertyId: safePropId,
        url: img.url.slice(0, 350000),
        isCover: Boolean(img.isCover),
        name: img.name.slice(0, 160),
        sizeBytes: Math.max(0, Number(img.sizeBytes || 0)),
        contentType: (img.contentType || 'image/webp').slice(0, 64),
        storageBackend: img.storageBackend ?? 'firestore',
      };
      if (prev.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, basePath);
  }
}

export async function fetchChatMessages(uid: string): Promise<ChatMessage[]> {
  const path = `organizations/${uid}/chatMessages`;
  try {
    const q = query(
      collection(db, 'organizations', uid, 'chatMessages'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        conversationId: data.conversationId ? String(data.conversationId) : 'default',
        role: data.role,
        content: String(data.content ?? ''),
        provider: data.provider,
        model: String(data.model ?? ''),
        intent: String(data.intent ?? ''),
        status: data.status,
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveChatMessage(
  uid: string,
  msg: Omit<ChatMessage, 'id' | 'ownerId' | 'createdAt' | 'proposedOperation'>
): Promise<ChatMessage> {
  const id = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `organizations/${uid}/chatMessages/${id}`;
  try {
    await setDoc(doc(db, 'organizations', uid, 'chatMessages', id), {
      ownerId: uid,
      conversationId: sanitizeId(msg.conversationId || 'default'),
      role: msg.role,
      content: msg.content.slice(0, 4000),
      provider: msg.provider,
      model: msg.model.slice(0, 100),
      intent: msg.intent.slice(0, 64),
      status: msg.status,
      createdAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      ...msg,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChatMessageStatus(
  uid: string,
  messageId: string,
  status: ChatMessage['status']
): Promise<void> {
  const safeId = sanitizeId(messageId);
  const path = `organizations/${uid}/chatMessages/${safeId}`;
  try {
    await updateDoc(doc(db, 'organizations', uid, 'chatMessages', safeId), { status });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---- CHAT CONVERSATION THREADS ----
export async function fetchChatThreads(uid: string): Promise<ChatConversation[]> {
  const path = `organizations/${uid}/chatThreads`;
  try {
    const q = query(
      collection(db, 'organizations', uid, 'chatThreads'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title ?? 'Conversation'),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertChatThread(
  uid: string,
  thread: { id: string; title: string }
): Promise<ChatConversation> {
  const safeId = sanitizeId(thread.id);
  const path = `organizations/${uid}/chatThreads/${safeId}`;
  try {
    const ref = doc(db, 'organizations', uid, 'chatThreads', safeId);
    const existing = await getDoc(ref);
    const title = (thread.title || 'New conversation').trim().slice(0, 120);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        title,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, { title, updatedAt: serverTimestamp() });
    }
    const now = new Date().toISOString();
    return { id: safeId, ownerId: uid, title, createdAt: now, updatedAt: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeChatThread(uid: string, threadId: string): Promise<void> {
  const safeId = sanitizeId(threadId);
  const path = `organizations/${uid}/chatThreads/${safeId}`;
  try {
    await deleteDoc(doc(db, 'organizations', uid, 'chatThreads', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAuditLogs(uid: string): Promise<AuditLog[]> {
  const path = `organizations/${uid}/auditLogs`;
  try {
    const q = query(
      collection(db, 'organizations', uid, 'auditLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        actor: data.actor,
        action: String(data.action ?? ''),
        entityType: data.entityType,
        entityId: String(data.entityId ?? ''),
        entityName: String(data.entityName ?? ''),
        summary: String(data.summary ?? ''),
        amount: Number(data.amount ?? 0),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function appendAuditLog(
  uid: string,
  entry: Omit<AuditLog, 'id' | 'ownerId' | 'createdAt'>
): Promise<AuditLog> {
  const id = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `organizations/${uid}/auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'organizations', uid, 'auditLogs', id), {
      ownerId: uid,
      actor: entry.actor,
      action: entry.action.slice(0, 80),
      entityType: entry.entityType,
      entityId: entry.entityId.slice(0, 128),
      entityName: entry.entityName.slice(0, 160),
      summary: entry.summary.slice(0, 500),
      amount: Math.max(0, Number(entry.amount)),
      createdAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      ...entry,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUsageMetric(uid: string): Promise<UsageMetric> {
  const monthKey = getMonthKey();
  const path = `organizations/${uid}/usage/${monthKey}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', uid, 'usage', monthKey));
    if (!snap.exists()) {
      return createInitialUsage(uid);
    }
    const d = snap.data();
    return {
      ownerId: String(d.ownerId),
      monthKey: String(d.monthKey),
      messagesUsed: Number(d.messagesUsed ?? 0),
      groqCalls: Number(d.groqCalls ?? 0),
      openRouterFallbackCalls: Number(d.openRouterFallbackCalls ?? 0),
      localPreviewCalls: Number(d.localPreviewCalls ?? 0),
      tokensEstimated: Number(d.tokensEstimated ?? 0),
      updatedAt: toIsoString(d.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUsageMetric(uid: string, next: UsageMetric): Promise<void> {
  const monthKey = next.monthKey || getMonthKey();
  const path = `organizations/${uid}/usage/${monthKey}`;
  try {
    const ref = doc(db, 'organizations', uid, 'usage', monthKey);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        monthKey,
        messagesUsed: Math.max(0, next.messagesUsed),
        groqCalls: Math.max(0, next.groqCalls),
        openRouterFallbackCalls: Math.max(0, next.openRouterFallbackCalls),
        localPreviewCalls: Math.max(0, next.localPreviewCalls),
        tokensEstimated: Math.max(0, next.tokensEstimated),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        messagesUsed: Math.max(0, next.messagesUsed),
        groqCalls: Math.max(0, next.groqCalls),
        openRouterFallbackCalls: Math.max(0, next.openRouterFallbackCalls),
        localPreviewCalls: Math.max(0, next.localPreviewCalls),
        tokensEstimated: Math.max(0, next.tokensEstimated),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---- ORGANIZATION MEMBERS (RBAC) ----
export async function fetchMembers(orgId: string): Promise<OrganizationMember[]> {
  const path = `organizations/${orgId}/members`;
  try {
    const q = query(
      collection(db, 'organizations', orgId, 'members'),
      where('orgId', '==', orgId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        orgId: String(data.orgId),
        userId: String(data.userId ?? ''),
        email: String(data.email ?? ''),
        displayName: String(data.displayName ?? ''),
        role: data.role,
        status: data.status,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMember(orgId: string, member: OrganizationMember): Promise<OrganizationMember> {
  const safeId = sanitizeId(member.id);
  const path = `organizations/${orgId}/members/${safeId}`;
  try {
    await setDoc(doc(db, 'organizations', orgId, 'members', safeId), {
      orgId,
      userId: member.userId.slice(0, 128),
      email: member.email.trim().slice(0, 160),
      displayName: member.displayName.trim().slice(0, 100),
      role: member.role,
      status: member.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return member;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function patchMember(
  orgId: string,
  memberId: string,
  patch: Partial<Pick<OrganizationMember, 'role' | 'status' | 'displayName'>>
): Promise<void> {
  const safeId = sanitizeId(memberId);
  const path = `organizations/${orgId}/members/${safeId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.role !== undefined) clean.role = patch.role;
    if (patch.status !== undefined) clean.status = patch.status;
    if (patch.displayName !== undefined) clean.displayName = patch.displayName.trim().slice(0, 100);
    await updateDoc(doc(db, 'organizations', orgId, 'members', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMemberDoc(orgId: string, memberId: string): Promise<void> {
  const safeId = sanitizeId(memberId);
  const path = `organizations/${orgId}/members/${safeId}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'members', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- LEADS & INQUIRIES ----
export async function fetchLeads(orgId: string): Promise<Lead[]> {
  const path = `organizations/${orgId}/leads`;
  try {
    const q = query(
      collection(db, 'organizations', orgId, 'leads'),
      where('ownerId', '==', orgId),
      orderBy('updatedAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        name: String(data.name ?? ''),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        contactType: data.contactType ?? 'Buyer',
        stage: data.stage ?? 'New',
        source: data.source ?? 'Direct Inquiry',
        propertyId: String(data.propertyId ?? ''),
        propertyName: String(data.propertyName ?? ''),
        budget: Number(data.budget ?? 0),
        notes: String(data.notes ?? ''),
        preferredDate: String(data.preferredDate ?? ''),
        assignedTo: String(data.assignedTo ?? 'Unassigned'),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewLead(orgId: string, draft: LeadDraft, customId?: string): Promise<Lead> {
  const id = sanitizeId(customId || `lead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `organizations/${orgId}/leads/${id}`;
  try {
    await setDoc(doc(db, 'organizations', orgId, 'leads', id), {
      ownerId: orgId,
      name: draft.name.trim().slice(0, 120),
      email: draft.email.trim().slice(0, 160),
      phone: draft.phone.trim().slice(0, 40),
      contactType: draft.contactType,
      stage: draft.stage,
      source: draft.source,
      propertyId: draft.propertyId.slice(0, 128),
      propertyName: draft.propertyName.slice(0, 120),
      budget: Math.max(0, Number(draft.budget || 0)),
      notes: draft.notes.slice(0, 1500),
      preferredDate: draft.preferredDate.slice(0, 40),
      assignedTo: draft.assignedTo.slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const now = new Date().toISOString();
    return { id, ownerId: orgId, ...draft, createdAt: now, updatedAt: now };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function patchLead(orgId: string, leadId: string, patch: Partial<LeadDraft>): Promise<void> {
  const safeId = sanitizeId(leadId);
  const path = `organizations/${orgId}/leads/${safeId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, 120);
    if (patch.email !== undefined) clean.email = patch.email.trim().slice(0, 160);
    if (patch.phone !== undefined) clean.phone = patch.phone.trim().slice(0, 40);
    if (patch.contactType !== undefined) clean.contactType = patch.contactType;
    if (patch.stage !== undefined) clean.stage = patch.stage;
    if (patch.source !== undefined) clean.source = patch.source;
    if (patch.propertyId !== undefined) clean.propertyId = patch.propertyId.slice(0, 128);
    if (patch.propertyName !== undefined) clean.propertyName = patch.propertyName.slice(0, 120);
    if (patch.budget !== undefined) clean.budget = Math.max(0, Number(patch.budget));
    if (patch.notes !== undefined) clean.notes = patch.notes.slice(0, 1500);
    if (patch.preferredDate !== undefined) clean.preferredDate = patch.preferredDate.slice(0, 40);
    if (patch.assignedTo !== undefined) clean.assignedTo = patch.assignedTo.slice(0, 100);
    await updateDoc(doc(db, 'organizations', orgId, 'leads', safeId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeLeadDoc(orgId: string, leadId: string): Promise<void> {
  const safeId = sanitizeId(leadId);
  const path = `organizations/${orgId}/leads/${safeId}`;
  try {
    await deleteDoc(doc(db, 'organizations', orgId, 'leads', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---- FINANCIAL TRANSACTIONS ----
export async function fetchTransactions(orgId: string): Promise<FinancialTransaction[]> {
  const path = `organizations/${orgId}/transactions`;
  try {
    const q = query(
      collection(db, 'organizations', orgId, 'transactions'),
      where('ownerId', '==', orgId),
      orderBy('occurredAt', 'desc'),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        propertyId: String(data.propertyId ?? ''),
        propertyName: String(data.propertyName ?? ''),
        type: data.type,
        status: data.status,
        amount: Number(data.amount ?? 0),
        partyName: String(data.partyName ?? ''),
        paymentMethod: data.paymentMethod ?? 'Bank Transfer',
        referenceCode: String(data.referenceCode ?? ''),
        notes: String(data.notes ?? ''),
        idempotencyKey: String(data.idempotencyKey ?? ''),
        occurredAt: toIsoString(data.occurredAt),
        createdAt: toIsoString(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveNewTransaction(
  orgId: string,
  draft: TransactionDraft,
  customId?: string
): Promise<FinancialTransaction> {
  const id = sanitizeId(customId || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `organizations/${orgId}/transactions/${id}`;
  try {
    const occurredDate = draft.occurredAt ? new Date(draft.occurredAt) : new Date();
    await setDoc(doc(db, 'organizations', orgId, 'transactions', id), {
      ownerId: orgId,
      propertyId: draft.propertyId.slice(0, 128),
      propertyName: draft.propertyName.slice(0, 120),
      type: draft.type,
      status: draft.status,
      amount: Math.max(0, Number(draft.amount)),
      partyName: draft.partyName.slice(0, 120),
      paymentMethod: draft.paymentMethod,
      referenceCode: draft.referenceCode.slice(0, 64),
      notes: draft.notes.slice(0, 800),
      idempotencyKey: draft.idempotencyKey.slice(0, 128),
      occurredAt: Timestamp.fromDate(Number.isFinite(occurredDate.getTime()) ? occurredDate : new Date()),
      createdAt: serverTimestamp(),
    });
    return { id, ownerId: orgId, ...draft, createdAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---- WEBSITE AI BOT ----
export async function fetchWebsiteBot(orgId: string): Promise<WebsiteBotConfig | null> {
  const path = `organizations/${orgId}/websiteBots`;
  try {
    const q = query(
      collection(db, 'organizations', orgId, 'websiteBots'),
      where('ownerId', '==', orgId),
      limit(5)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    const data = d.data();
    return {
      id: d.id,
      ownerId: String(data.ownerId),
      widgetId: String(data.widgetId),
      botName: String(data.botName),
      welcomeMessage: String(data.welcomeMessage),
      brandColor: String(data.brandColor),
      businessSummary: String(data.businessSummary ?? ''),
      faqs: Array.isArray(data.faqs) ? data.faqs : [],
      allowedDomains: Array.isArray(data.allowedDomains) ? data.allowedDomains : [],
      enabled: Boolean(data.enabled),
      includeSoldListings: Boolean(data.includeSoldListings),
      collectPhone: Boolean(data.collectPhone),
      bookingEnabled: Boolean(data.bookingEnabled),
      totalConversations: Number(data.totalConversations ?? 0),
      totalMessages: Number(data.totalMessages ?? 0),
      totalLeadsCaptured: Number(data.totalLeadsCaptured ?? 0),
      lastActiveAt: toIsoString(data.lastActiveAt),
      createdAt: toIsoString(data.createdAt),
      updatedAt: toIsoString(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveWebsiteBotDoc(orgId: string, bot: WebsiteBotConfig): Promise<void> {
  const safeId = sanitizeId(bot.id);
  const path = `organizations/${orgId}/websiteBots/${safeId}`;
  try {
    const ref = doc(db, 'organizations', orgId, 'websiteBots', safeId);
    const existing = await getDoc(ref);
    const payload = {
      botName: bot.botName.trim().slice(0, 80),
      welcomeMessage: bot.welcomeMessage.trim().slice(0, 500),
      brandColor: /^#[0-9a-fA-F]{6}$/.test(bot.brandColor) ? bot.brandColor : '#111318',
      businessSummary: bot.businessSummary.slice(0, 1200),
      faqs: bot.faqs.slice(0, 20),
      allowedDomains: bot.allowedDomains.slice(0, 15),
      enabled: Boolean(bot.enabled),
      includeSoldListings: Boolean(bot.includeSoldListings),
      collectPhone: Boolean(bot.collectPhone),
      bookingEnabled: Boolean(bot.bookingEnabled),
      totalConversations: Math.max(0, Number(bot.totalConversations || 0)),
      totalMessages: Math.max(0, Number(bot.totalMessages || 0)),
      totalLeadsCaptured: Math.max(0, Number(bot.totalLeadsCaptured || 0)),
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: orgId,
        widgetId: bot.widgetId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
