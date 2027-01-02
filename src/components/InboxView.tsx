import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Inbox as InboxIcon,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  InboxAiSuggestion,
  InboxChannel,
  InboxChannelAvailability,
  InboxConversationStatus,
  InboxThread,
  InquiryStatus,
  Organization,
  OrganizationMember,
  WorkspaceMode,
} from '../types/domain';
import { auth } from '../lib/firebase';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  StatusTag,
  Textarea,
} from './ui';

interface InboxViewProps {
  organization: Organization;
  members: OrganizationMember[];
  workspaceMode: WorkspaceMode;
  onShowToast?: (text: string, tone?: 'success' | 'error') => void;
}

const LEAD_STATUS_OPTIONS: InquiryStatus[] = [
  'NEW',
  'CONTACTED',
  'FOLLOW_UP',
  'QUALIFIED',
  'CLOSED',
  'LOST',
];

const CONV_STATUS_OPTIONS: InboxConversationStatus[] = ['open', 'pending', 'replied', 'closed'];

function leadStatusTone(status: InquiryStatus): 'accent' | 'warning' | 'success' | 'danger' | 'neutral' {
  if (status === 'NEW') return 'accent';
  if (status === 'QUALIFIED' || status === 'CLOSED') return 'success';
  if (status === 'FOLLOW_UP') return 'warning';
  if (status === 'LOST') return 'danger';
  return 'neutral';
}

function convStatusTone(status: InboxConversationStatus): 'accent' | 'warning' | 'success' | 'neutral' {
  if (status === 'open') return 'accent';
  if (status === 'pending') return 'warning';
  if (status === 'replied') return 'success';
  return 'neutral';
}

async function authHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(extra ?? {}) };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Demo mode without Firebase user
  }
  return headers;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const InboxView: React.FC<InboxViewProps> = ({
  organization,
  members,
  workspaceMode,
  onShowToast,
}) => {
  const orgId = workspaceMode === 'cloud' ? organization.ownerId : 'demo-tenant';

  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [channels, setChannels] = useState<InboxChannelAvailability>({
    website: { configured: true, label: 'Website Messaging', detail: 'Real-time two-way website thread.' },
    email: { configured: false, label: 'Email', detail: 'Not configured on server.' },
    whatsapp: { configured: false, label: 'WhatsApp', detail: 'Not configured on server.' },
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InboxConversationStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Composer state
  const [replyChannel, setReplyChannel] = useState<InboxChannel>('website');
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');
  const [aiUsedForDraft, setAiUsedForDraft] = useState(false);

  // Internal note state
  const [noteInput, setNoteInput] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // AI Reply Assistant state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<InboxAiSuggestion | null>(null);
  const [aiError, setAiError] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadInbox = useCallback(async () => {
    if (!auth.currentUser) {
      setThreads([]);
      setError('Sign in to access your private Customer Inbox.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/inbox?orgId=${encodeURIComponent(orgId)}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load Customer Inbox.');
      const list = Array.isArray(data.threads) ? (data.threads as InboxThread[]) : [];
      setThreads(list);
      if (data.channels) setChannels(data.channels);
      setSelectedId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load inbox conversations.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    loadInbox();
    if (!auth.currentUser) return;
    const timer = window.setInterval(loadInbox, 15_000);
    return () => window.clearInterval(timer);
  }, [loadInbox]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return [t.customerName, t.customerEmail, t.propertyName, t.lastMessagePreview, t.assignedTo]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [threads, search, statusFilter]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedId) ?? null,
    [threads, selectedId]
  );

  const totalUnread = useMemo(
    () => threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0),
    [threads]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, activeThread?.id]);

  async function selectThread(thread: InboxThread) {
    setSelectedId(thread.id);
    setReplyError('');
    setAiSuggestion(null);
    setAiError('');
    setAiUsedForDraft(false);
    if (thread.unreadCount > 0) {
      try {
        const headers = await authHeaders();
        const res = await fetch(`/api/inbox/${encodeURIComponent(thread.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ orgId, markRead: true }),
        });
        if (res.ok) {
          const data = await res.json();
          setThreads((prev) => prev.map((t) => (t.id === thread.id ? data.thread : t)));
        }
      } catch {
        // Non-fatal
      }
    }
  }

  async function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyBody.trim() || sending) return;
    setSending(true);
    setReplyError('');
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/inbox/${encodeURIComponent(activeThread.id)}/reply`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orgId,
          body: replyBody.trim(),
          channel: replyChannel,
          senderName: organization.ownerName || organization.businessName,
          aiAssisted: aiUsedForDraft,
          approvedByOwner: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to send reply.');
      setThreads((prev) => prev.map((t) => (t.id === activeThread.id ? data.thread : t)));
      setReplyBody('');
      setAiUsedForDraft(false);
      setAiSuggestion(null);
      onShowToast?.('Reply sent to visitor.', 'success');
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSending(false);
    }
  }

  async function handleMetaUpdate(patch: {
    status?: InboxConversationStatus;
    leadStatus?: InquiryStatus;
    assignedTo?: string;
    followUpAt?: string;
    internalNote?: string;
  }) {
    if (!activeThread) return;
    setSavingMeta(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/inbox/${encodeURIComponent(activeThread.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          orgId,
          ...patch,
          authorName: organization.ownerName || 'Owner',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not update conversation.');
      setThreads((prev) => prev.map((t) => (t.id === activeThread.id ? data.thread : t)));
      if (patch.internalNote) {
        setNoteInput('');
        onShowToast?.('Private internal note saved.', 'success');
      }
    } catch (err) {
      onShowToast?.(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleRequestAiSuggestion() {
    if (!activeThread || aiLoading) return;
    setAiLoading(true);
    setAiError('');
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/inbox/${encodeURIComponent(activeThread.id)}/ai-suggest`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ orgId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not generate reply suggestion.');
      setAiSuggestion(data.suggestion as InboxAiSuggestion);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI draft.');
    } finally {
      setAiLoading(false);
    }
  }

  const teamNames = useMemo(() => {
    const names = new Set<string>();
    if (organization.ownerName) names.add(organization.ownerName);
    for (const m of members) {
      if (m.displayName) names.add(m.displayName);
    }
    return Array.from(names);
  }, [organization.ownerName, members]);

  return (
    <div className="space-y-5 animate-panel-in">
      <PageHeader
        eyebrow="Customer Management"
        title="Customer Inbox"
        description="Read inquiries from your property website, collaborate with internal notes, draft grounded AI replies, and respond directly in real time."
        actions={
          <div className="flex items-center gap-2">
            {totalUnread > 0 && <StatusTag tone="accent">{totalUnread} unread</StatusTag>}
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={loadInbox}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <Card padding="lg" className="text-center text-xs text-[#6E7785]">
          Loading customer conversations...
        </Card>
      ) : threads.length === 0 ? (
        <EmptyState
          icon={<InboxIcon className="w-6 h-6" />}
          title="No customer inquiries yet"
          description="When a visitor submits an inquiry on your property website or chatbot, it appears here ready for two-way messaging."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Conversation List */}
          <Card padding="none" className="lg:col-span-4 overflow-hidden flex flex-col max-h-[760px]">
            <div className="p-3 border-b border-[#F0F2F5] space-y-2.5 bg-[#FAFAFB]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  aria-label="Search inbox"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search buyer, email, property..."
                  className="pl-8 h-9 text-xs"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {(['all', 'open', 'pending', 'replied', 'closed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize whitespace-nowrap transition-colors ${
                      statusFilter === st
                        ? 'bg-[#111318] text-white'
                        : 'bg-white border border-[#E4E7EB] text-[#5A6270] hover:text-[#111318]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#F0F2F5] overflow-y-auto flex-1">
              {filteredThreads.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#6E7785]">
                  No conversations match this filter.
                </p>
              ) : (
                filteredThreads.map((t) => {
                  const active = t.id === selectedId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectThread(t)}
                      className={`w-full text-left p-3.5 transition-colors space-y-1.5 ${
                        active ? 'bg-[#F1F5F9]' : 'bg-white hover:bg-[#F8F9FB]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#111318] truncate flex items-center gap-1.5">
                          {t.unreadCount > 0 && (
                            <span
                              aria-label="Unread message"
                              className="w-2 h-2 rounded-full bg-[#0F766E] shrink-0"
                            />
                          )}
                          <span className="truncate">{t.customerName}</span>
                        </span>
                        <span className="text-[10px] text-[#86909C] shrink-0">
                          {formatShortTime(t.lastMessageAt)}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-[#0F766E] truncate">
                        {t.propertyName || 'General Inquiry'}
                      </p>
                      <p className="text-[11px] text-[#6E7785] line-clamp-2">{t.lastMessagePreview}</p>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5">
                          <StatusTag tone={leadStatusTone(t.leadStatus)}>{t.leadStatus}</StatusTag>
                          <StatusTag tone={convStatusTone(t.status)}>
                            <span className="capitalize">{t.status}</span>
                          </StatusTag>
                        </div>
                        {t.unreadCount > 0 && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#0F766E] text-white">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </Card>

          {/* Center: Thread & Composer */}
          <Card padding="none" className="lg:col-span-5 flex flex-col overflow-hidden min-h-[540px] max-h-[760px]">
            {!activeThread ? (
              <div className="flex-1 flex items-center justify-center p-8 text-xs text-[#6E7785]">
                Select a conversation to view messages and reply.
              </div>
            ) : (
              <>
                <div className="px-4 py-3.5 border-b border-[#E4E7EB] bg-white flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-[#111318] truncate">
                      {activeThread.customerName}
                    </h2>
                    <p className="text-[11px] text-[#6E7785] truncate">
                      {activeThread.propertyName || 'General Inquiry'} · via {activeThread.inquirySource}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusTag tone={convStatusTone(activeThread.status)}>
                      {activeThread.status}
                    </StatusTag>
                  </div>
                </div>

                {/* Message History */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F7F9]">
                  {activeThread.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.senderRole === 'owner' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <span className="text-[10px] text-[#6E7785] mb-1 px-1 flex items-center gap-1.5">
                        <span>{msg.senderRole === 'owner' ? `${msg.senderName} (You)` : msg.senderName}</span>
                        <span>· {formatShortTime(msg.createdAt)}</span>
                        {msg.aiAssisted && (
                          <span className="text-[#0F766E] font-medium">· AI-drafted</span>
                        )}
                      </span>
                      <div
                        className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          msg.senderRole === 'owner'
                            ? 'bg-[#111318] text-white'
                            : 'bg-white text-[#111318] border border-[#E4E7EB] shadow-xs'
                        }`}
                      >
                        {msg.body}
                        {msg.senderRole === 'owner' && (
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-white/70">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span className="capitalize">{msg.channel} · Delivered</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                {/* AI Reply Assistant Banner */}
                <div className="border-t border-[#E4E7EB] bg-[#F8FAFC] px-4 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111318]">
                      <Sparkles className="w-3.5 h-3.5 text-[#0F766E]" />
                      AI Reply Assistant
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={aiLoading}
                      onClick={handleRequestAiSuggestion}
                    >
                      {aiLoading ? 'Drafting...' : 'Suggest Reply & Summarize'}
                    </Button>
                  </div>

                  {aiError && (
                    <p className="text-[11px] text-[#B91C1C] flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> {aiError}
                    </p>
                  )}

                  {aiSuggestion && (
                    <div className="rounded-xl border border-[#CBD5E1] bg-white p-3 space-y-2 text-[11px]">
                      <p className="text-[#334155]">
                        <strong>Summary:</strong> {aiSuggestion.conversationSummary}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {aiSuggestion.buyerRequirements.map((req, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#334155] text-[10px]"
                          >
                            {req}
                          </span>
                        ))}
                      </div>
                      <p className="text-[#0F766E]">
                        <strong>Next Step:</strong> {aiSuggestion.suggestedFollowUp}
                      </p>
                      <p className="text-[#475569] italic line-clamp-3 border-l-2 border-[#0F766E] pl-2">
                        {aiSuggestion.suggestedReply}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] text-[#64748B]">
                          Review &amp; edit before sending ({aiSuggestion.provider})
                        </span>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            setReplyBody(aiSuggestion.suggestedReply);
                            setAiUsedForDraft(true);
                          }}
                        >
                          Use Draft in Composer
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Reply Composer */}
                <form onSubmit={handleSendReply} className="p-3.5 border-t border-[#E4E7EB] bg-white space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['website', 'email', 'whatsapp'] as const).map((ch) => {
                      const info = channels[ch];
                      const selected = replyChannel === ch;
                      return (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => {
                            setReplyChannel(ch);
                            setReplyError('');
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                            selected
                              ? 'bg-[#111318] text-white border-[#111318]'
                              : 'bg-white text-[#4E5663] border-[#E4E7EB] hover:border-[#BFC6D1]'
                          }`}
                        >
                          {ch === 'website' && <MessageCircle className="w-3 h-3" />}
                          {ch === 'email' && <Mail className="w-3 h-3" />}
                          {ch === 'whatsapp' && <Send className="w-3 h-3" />}
                          <span className="capitalize">{ch}</span>
                          {!info.configured && (
                            <span className="text-[9px] opacity-75">(Setup required)</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {!channels[replyChannel].configured && (
                    <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-1.5">
                      {channels[replyChannel].detail}
                    </p>
                  )}

                  {replyError && <p className="text-[11px] text-[#B91C1C]">{replyError}</p>}

                  <div className="flex gap-2 items-end">
                    <Textarea
                      rows={3}
                      aria-label="Reply to customer"
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder={
                        channels[replyChannel].configured
                          ? 'Write your reply to the visitor...'
                          : `Configure ${replyChannel} credentials to send via this channel`
                      }
                      className="text-xs resize-none"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#6E7785]">
                      {aiUsedForDraft
                        ? 'AI-suggested draft — review before sending'
                        : 'Messages sent via Website appear immediately for the visitor.'}
                    </span>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={sending || !replyBody.trim() || !channels[replyChannel].configured}
                      leadingIcon={<Send className="w-3.5 h-3.5" />}
                    >
                      {sending ? 'Sending...' : 'Send Reply'}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>

          {/* Right: Customer Details, Assignment & Internal Notes */}
          <div className="lg:col-span-3 space-y-4">
            {activeThread && (
              <>
                <Card padding="md" className="space-y-3">
                  <h3 className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#6E7785]" />
                    Customer Details
                  </h3>
                  <div className="space-y-1.5 text-xs">
                    <p className="font-medium text-[#111318]">{activeThread.customerName}</p>
                    <p className="text-[#4E5663] truncate">{activeThread.customerEmail}</p>
                    {activeThread.customerPhone && (
                      <p className="text-[#4E5663] font-mono">{activeThread.customerPhone}</p>
                    )}
                    {activeThread.preferredDate && (
                      <p className="text-[#0F766E] flex items-center gap-1.5 pt-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Tour date: {activeThread.preferredDate}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-[#F0F2F5] pt-3 space-y-3">
                    <div>
                      <FieldLabel htmlFor="inb-lead-status">Lead Status</FieldLabel>
                      <Select
                        id="inb-lead-status"
                        disabled={savingMeta}
                        value={activeThread.leadStatus}
                        onChange={(e) =>
                          handleMetaUpdate({ leadStatus: e.target.value as InquiryStatus })
                        }
                      >
                        {LEAD_STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <FieldLabel htmlFor="inb-conv-status">Conversation Status</FieldLabel>
                      <Select
                        id="inb-conv-status"
                        disabled={savingMeta}
                        value={activeThread.status}
                        onChange={(e) =>
                          handleMetaUpdate({ status: e.target.value as InboxConversationStatus })
                        }
                      >
                        {CONV_STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s} className="capitalize">
                            {s}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <FieldLabel htmlFor="inb-assign">Assigned Advisor</FieldLabel>
                      <Select
                        id="inb-assign"
                        disabled={savingMeta}
                        value={activeThread.assignedTo}
                        onChange={(e) => handleMetaUpdate({ assignedTo: e.target.value })}
                      >
                        <option value="">Unassigned</option>
                        {teamNames.map((n) => (
                          <option key={n} value={n}>{n}</option>
                        ))}
                      </Select>
                    </div>

                    <div>
                      <FieldLabel htmlFor="inb-followup">Follow-up Reminder</FieldLabel>
                      <div className="relative">
                        <Clock className="w-3.5 h-3.5 text-[#86909C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                          id="inb-followup"
                          type="date"
                          value={activeThread.followUpAt}
                          onChange={(e) => handleMetaUpdate({ followUpAt: e.target.value })}
                          className="pl-8 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </Card>

                <Card padding="md" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#6E7785]" />
                      Internal Notes
                    </h3>
                    <span className="text-[10px] text-[#6E7785]">Private</span>
                  </div>

                  <div className="space-y-2">
                    <Textarea
                      rows={2}
                      aria-label="Add internal note"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Team-only note (never visible to visitor)..."
                      className="text-xs"
                    />
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={savingMeta || !noteInput.trim()}
                      onClick={() => handleMetaUpdate({ internalNote: noteInput })}
                      className="w-full"
                    >
                      Save Internal Note
                    </Button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto pt-1">
                    {activeThread.internalNotes.length === 0 ? (
                      <p className="text-[11px] text-[#86909C]">No internal notes yet.</p>
                    ) : (
                      activeThread.internalNotes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-lg bg-[#FFFBEB] border border-[#FDE68A] p-2.5 space-y-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between text-[10px] text-[#92400E]">
                            <span className="font-semibold">{note.authorName}</span>
                            <span>{formatShortTime(note.createdAt)}</span>
                          </div>
                          <p className="text-[#78350F]">{note.body}</p>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
