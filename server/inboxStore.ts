import crypto from 'node:crypto';
import type {
  InboxChannel,
  InboxChannelAvailability,
  InboxConversationStatus,
  InboxMessage,
  InboxThread,
  InquiryStatus,
} from '../src/types/domain.ts';
import {
  flushPersistentStore,
  getPersistentStore,
  type StoredInboxThread,
} from './persistentStore.ts';

export function getChannelAvailability(): InboxChannelAvailability {
  const emailConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_FROM
  ) || Boolean(process.env.RESEND_API_KEY);
  const whatsappConfigured = Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID
  );

  return {
    website: {
      configured: true,
      label: 'Website Messaging',
      detail: 'Two-way live thread delivered directly to the visitor on your property website.',
    },
    email: {
      configured: emailConfigured,
      label: 'Email',
      detail: emailConfigured
        ? 'Connected via configured email provider.'
        : 'Not configured — add SMTP or Resend credentials on the server to enable real email delivery.',
    },
    whatsapp: {
      configured: whatsappConfigured,
      label: 'WhatsApp',
      detail: whatsappConfigured
        ? 'Connected via WhatsApp Business Cloud API.'
        : 'Not configured — add WhatsApp Business API credentials on the server to enable WhatsApp replies.',
    },
  };
}

function generateVisitorToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function stripOwnerFields(thread: StoredInboxThread): InboxThread {
  const { visitorToken: _tok, ...rest } = thread;
  return rest;
}

export interface VisitorThreadView {
  id: string;
  siteSlug: string;
  customerName: string;
  propertyId: string;
  propertyName: string;
  status: InboxConversationStatus;
  messages: Array<{
    id: string;
    senderRole: 'visitor' | 'owner' | 'system';
    senderName: string;
    body: string;
    createdAt: string;
  }>;
  updatedAt: string;
}

function toVisitorThreadView(thread: StoredInboxThread): VisitorThreadView {
  return {
    id: thread.id,
    siteSlug: thread.siteSlug,
    customerName: thread.customerName,
    propertyId: thread.propertyId,
    propertyName: thread.propertyName,
    status: thread.status,
    // Strictly omit internalNotes, assignedTo, customerEmail/Phone, and owner private data
    messages: thread.messages.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      senderName: m.senderRole === 'owner' ? (m.senderName || 'Property Advisor') : m.senderName,
      body: m.body,
      createdAt: m.createdAt,
    })),
    updatedAt: thread.updatedAt,
  };
}

export function ensureDemoInboxInitialized(): void {
  const store = getPersistentStore();
  if (store.inboxThreads['demo-tenant'] && store.inboxThreads['demo-tenant'].length > 0) {
    return;
  }

  const now = Date.now();
  const h = (hrs: number) => new Date(now - hrs * 3600_000).toISOString();

  store.inboxThreads['demo-tenant'] = [
    {
      id: 'inb_demo_oak01',
      orgId: 'demo-tenant',
      siteSlug: 'mercer-real-estate',
      widgetId: 'est_mercer_demo01',
      visitorToken: 'demo_tok_oak_public_preview_01',
      customerName: 'Rachel Kim',
      customerEmail: 'rachel.kim@example.com',
      customerPhone: '+1 (415) 555-0188',
      propertyId: 'prop-oak-street',
      propertyName: 'Oak Street House',
      preferredDate: new Date(now + 2 * 86400_000).toISOString().slice(0, 10),
      inquirySource: 'Property Website',
      status: 'open',
      leadStatus: 'NEW',
      assignedTo: 'Alex Mercer',
      followUpAt: new Date(now + 86400_000).toISOString().slice(0, 10),
      unreadCount: 1,
      lastMessagePreview: 'Hi, is Oak Street House still available for a private tour this Saturday morning?',
      lastMessageAt: h(2),
      messages: [
        {
          id: 'im_demo_1',
          senderRole: 'visitor',
          senderName: 'Rachel Kim',
          channel: 'website',
          body: 'Hi, is Oak Street House still available for a private tour this Saturday morning? We are pre-approved and looking for a 4-bedroom home with outdoor space.',
          deliveryStatus: 'delivered',
          createdAt: h(2),
        },
      ],
      internalNotes: [
        {
          id: 'in_demo_1',
          authorName: 'Sarah Chen',
          body: 'Pre-approved buyer. Mention the landscaped garden and two-car garage.',
          createdAt: h(1.5),
        },
      ],
      createdAt: h(2),
      updatedAt: h(2),
    },
    {
      id: 'inb_demo_harbor02',
      orgId: 'demo-tenant',
      siteSlug: 'mercer-real-estate',
      widgetId: 'est_mercer_demo01',
      visitorToken: 'demo_tok_harbor_public_preview_02',
      customerName: 'David Morales',
      customerEmail: 'david.m@example.com',
      customerPhone: '+1 (206) 555-0164',
      propertyId: 'prop-harbor-loft',
      propertyName: 'Harbor Loft 102',
      inquirySource: 'Property Website',
      status: 'replied',
      leadStatus: 'CONTACTED',
      assignedTo: 'Sarah Chen',
      followUpAt: new Date(now + 3 * 86400_000).toISOString().slice(0, 10),
      unreadCount: 0,
      lastMessagePreview: 'Thank you for reaching out about Harbor Loft 102. It is currently available at $620,000.',
      lastMessageAt: h(14),
      messages: [
        {
          id: 'im_demo_2',
          senderRole: 'visitor',
          senderName: 'David Morales',
          channel: 'website',
          body: 'Does Harbor Loft 102 include EV charging and a private balcony?',
          deliveryStatus: 'delivered',
          createdAt: h(16),
        },
        {
          id: 'im_demo_3',
          senderRole: 'owner',
          senderName: 'Sarah Chen',
          channel: 'website',
          body: 'Thank you for reaching out about Harbor Loft 102. It is currently available at $620,000 and includes both EV charging and a private balcony with waterfront access. Let me know what day works for a viewing!',
          deliveryStatus: 'delivered',
          approvedByOwner: true,
          createdAt: h(14),
        },
      ],
      internalNotes: [],
      createdAt: h(16),
      updatedAt: h(14),
    },
  ];
  flushPersistentStore();
}

ensureDemoInboxInitialized();

export function createOrAppendInquiryThread(params: {
  orgId: string;
  siteSlug: string;
  widgetId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  propertyId: string;
  propertyName: string;
  preferredDate?: string;
  inquirySource: string;
  message: string;
  sessionId?: string;
}): { thread: InboxThread; visitorToken: string } {
  ensureDemoInboxInitialized();
  const store = getPersistentStore();
  const orgId = params.orgId || 'demo-tenant';
  const list = store.inboxThreads[orgId] ?? [];
  const normEmail = params.customerEmail.trim().toLowerCase();
  const now = new Date().toISOString();
  const body = (params.message || '').trim() ||
    (params.propertyName
      ? `Interested in ${params.propertyName}${params.preferredDate ? ` (preferred viewing: ${params.preferredDate})` : ''}.`
      : 'Submitted an inquiry through your website.');

  // Reuse recent thread from same email + property (within 24h) to keep history unified
  const existing = list.find((t) => {
    if (t.customerEmail.toLowerCase() !== normEmail) return false;
    if ((t.propertyId || '') !== (params.propertyId || '')) return false;
    return Date.now() - Date.parse(t.updatedAt) < 24 * 3600_000;
  });

  if (existing) {
    const msg: InboxMessage = {
      id: `im_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderRole: 'visitor',
      senderName: params.customerName.trim().slice(0, 120),
      channel: 'website',
      body: body.slice(0, 2000),
      deliveryStatus: 'delivered',
      createdAt: now,
    };
    existing.messages.push(msg);
    if (existing.messages.length > 100) existing.messages = existing.messages.slice(-100);
    existing.status = 'open';
    existing.unreadCount += 1;
    existing.lastMessagePreview = msg.body.slice(0, 140);
    existing.lastMessageAt = now;
    existing.updatedAt = now;
    if (params.preferredDate) existing.preferredDate = params.preferredDate;
    if (params.customerPhone && !existing.customerPhone) existing.customerPhone = params.customerPhone;
    store.inboxThreads[orgId] = list;
    flushPersistentStore();
    return { thread: stripOwnerFields(existing), visitorToken: existing.visitorToken };
  }

  const threadId = `inb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const visitorToken = generateVisitorToken();
  const initialMsg: InboxMessage = {
    id: `im_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderRole: 'visitor',
    senderName: params.customerName.trim().slice(0, 120),
    channel: 'website',
    body: body.slice(0, 2000),
    deliveryStatus: 'delivered',
    createdAt: now,
  };

  const created: StoredInboxThread = {
    id: threadId,
    orgId,
    siteSlug: params.siteSlug.slice(0, 60),
    widgetId: params.widgetId.slice(0, 64),
    visitorToken,
    customerName: params.customerName.trim().slice(0, 120),
    customerEmail: normEmail.slice(0, 160),
    customerPhone: params.customerPhone.trim().slice(0, 40),
    propertyId: params.propertyId.slice(0, 128),
    propertyName: params.propertyName.slice(0, 120),
    preferredDate: params.preferredDate?.slice(0, 40) || undefined,
    inquirySource: params.inquirySource.slice(0, 60),
    status: 'open',
    leadStatus: 'NEW',
    assignedTo: '',
    followUpAt: '',
    unreadCount: 1,
    lastMessagePreview: initialMsg.body.slice(0, 140),
    lastMessageAt: now,
    messages: [initialMsg],
    internalNotes: [],
    createdAt: now,
    updatedAt: now,
  };

  list.unshift(created);
  if (list.length > 300) list.length = 300;
  store.inboxThreads[orgId] = list;
  flushPersistentStore();
  return { thread: stripOwnerFields(created), visitorToken };
}

export function listInboxThreadsForOrg(orgId: string): InboxThread[] {
  ensureDemoInboxInitialized();
  const store = getPersistentStore();
  const list = store.inboxThreads[orgId] ?? [];
  return [...list]
    .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt))
    .map(stripOwnerFields);
}

export function getInboxThreadForOrg(orgId: string, threadId: string): InboxThread | null {
  ensureDemoInboxInitialized();
  const store = getPersistentStore();
  const list = store.inboxThreads[orgId] ?? [];
  const found = list.find((t) => t.id === threadId);
  return found ? stripOwnerFields(found) : null;
}

export function appendOwnerReply(params: {
  orgId: string;
  threadId: string;
  body: string;
  channel: InboxChannel;
  senderName: string;
  aiAssisted?: boolean;
  approvedByOwner?: boolean;
}):
  | { ok: true; thread: InboxThread; message: InboxMessage }
  | { ok: false; status: 400 | 404 | 503; code: string; error: string } {
  ensureDemoInboxInitialized();
  const trimmed = params.body.trim();
  if (!trimmed) {
    return { ok: false, status: 400, code: 'EMPTY_MESSAGE', error: 'Reply message cannot be empty.' };
  }

  // Strictly refuse to fake email/WhatsApp delivery unless provider credentials are configured
  const availability = getChannelAvailability();
  if (params.channel === 'email' && !availability.email.configured) {
    return {
      ok: false,
      status: 503,
      code: 'CHANNEL_NOT_CONFIGURED',
      error: 'Email delivery is not configured yet. Switch to Website Messaging to reply immediately.',
    };
  }
  if (params.channel === 'whatsapp' && !availability.whatsapp.configured) {
    return {
      ok: false,
      status: 503,
      code: 'CHANNEL_NOT_CONFIGURED',
      error: 'WhatsApp integration is not configured yet. Switch to Website Messaging to reply immediately.',
    };
  }

  const store = getPersistentStore();
  const list = store.inboxThreads[params.orgId] ?? [];
  const target = list.find((t) => t.id === params.threadId);
  if (!target) {
    return { ok: false, status: 404, code: 'NOT_FOUND', error: 'Conversation not found in your workspace.' };
  }

  const now = new Date().toISOString();
  const msg: InboxMessage = {
    id: `im_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderRole: 'owner',
    senderName: (params.senderName || 'Property Advisor').slice(0, 80),
    channel: params.channel,
    body: trimmed.slice(0, 2000),
    deliveryStatus: 'delivered',
    aiAssisted: Boolean(params.aiAssisted),
    approvedByOwner: params.approvedByOwner !== false,
    createdAt: now,
  };

  target.messages.push(msg);
  if (target.messages.length > 100) target.messages = target.messages.slice(-100);
  target.status = 'replied';
  if (target.leadStatus === 'NEW') {
    target.leadStatus = 'CONTACTED';
  }
  target.unreadCount = 0;
  target.lastMessagePreview = msg.body.slice(0, 140);
  target.lastMessageAt = now;
  target.updatedAt = now;

  flushPersistentStore();
  return { ok: true, thread: stripOwnerFields(target), message: msg };
}

export function updateInboxThreadMeta(params: {
  orgId: string;
  threadId: string;
  status?: InboxConversationStatus;
  leadStatus?: InquiryStatus;
  assignedTo?: string;
  followUpAt?: string;
  markRead?: boolean;
  newInternalNote?: { authorName: string; body: string };
}): { ok: true; thread: InboxThread } | { ok: false; status: 404; error: string } {
  ensureDemoInboxInitialized();
  const store = getPersistentStore();
  const list = store.inboxThreads[params.orgId] ?? [];
  const target = list.find((t) => t.id === params.threadId);
  if (!target) {
    return { ok: false, status: 404, error: 'Conversation not found.' };
  }

  if (params.status) target.status = params.status;
  if (params.leadStatus) target.leadStatus = params.leadStatus;
  if (params.assignedTo !== undefined) target.assignedTo = params.assignedTo.trim().slice(0, 80);
  if (params.followUpAt !== undefined) target.followUpAt = params.followUpAt.trim().slice(0, 40);
  if (params.markRead) target.unreadCount = 0;
  if (params.newInternalNote && params.newInternalNote.body.trim()) {
    target.internalNotes.unshift({
      id: `in_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      authorName: (params.newInternalNote.authorName || 'Team Member').slice(0, 80),
      body: params.newInternalNote.body.trim().slice(0, 1000),
      createdAt: new Date().toISOString(),
    });
    if (target.internalNotes.length > 50) target.internalNotes.length = 50;
  }
  target.updatedAt = new Date().toISOString();
  flushPersistentStore();
  return { ok: true, thread: stripOwnerFields(target) };
}

function findThreadByVisitorToken(
  siteSlug: string,
  threadId: string,
  visitorToken: string
): StoredInboxThread | null {
  if (!visitorToken || visitorToken.length < 12) return null;
  ensureDemoInboxInitialized();
  const store = getPersistentStore();
  for (const list of Object.values(store.inboxThreads)) {
    const match = list.find((t) => t.id === threadId && t.siteSlug === siteSlug);
    if (match) {
      const expected = Buffer.from(match.visitorToken);
      const provided = Buffer.from(visitorToken);
      if (expected.length === provided.length && crypto.timingSafeEqual(expected, provided)) {
        return match;
      }
      return null;
    }
  }
  return null;
}

export function getVisitorThreadByToken(
  siteSlug: string,
  threadId: string,
  visitorToken: string
): VisitorThreadView | null {
  const match = findThreadByVisitorToken(siteSlug, threadId, visitorToken);
  return match ? toVisitorThreadView(match) : null;
}

export function appendVisitorReply(params: {
  siteSlug: string;
  threadId: string;
  visitorToken: string;
  body: string;
}): { ok: true; thread: VisitorThreadView } | { ok: false; status: 400 | 403; error: string } {
  const trimmed = params.body.trim();
  if (!trimmed) {
    return { ok: false, status: 400, error: 'Message cannot be empty.' };
  }
  const match = findThreadByVisitorToken(params.siteSlug, params.threadId, params.visitorToken);
  if (!match) {
    return { ok: false, status: 403, error: 'Invalid or expired conversation link.' };
  }

  const now = new Date().toISOString();
  const msg: InboxMessage = {
    id: `im_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    senderRole: 'visitor',
    senderName: match.customerName,
    channel: 'website',
    body: trimmed.slice(0, 2000),
    deliveryStatus: 'delivered',
    createdAt: now,
  };
  match.messages.push(msg);
  if (match.messages.length > 100) match.messages = match.messages.slice(-100);
  match.status = 'open';
  match.unreadCount += 1;
  match.lastMessagePreview = msg.body.slice(0, 140);
  match.lastMessageAt = now;
  match.updatedAt = now;
  flushPersistentStore();
  return { ok: true, thread: toVisitorThreadView(match) };
}
