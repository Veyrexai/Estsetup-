import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Globe,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { VisitorConversation, WebsiteBotConfig } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import { Button, Card, EmptyState, Input, PageHeader, Select } from './ui';

interface ConversationsViewProps {
  conversations: VisitorConversation[];
  bots: WebsiteBotConfig[];
  initialBotFilter?: string;
  onSyncWidgetLeads: () => Promise<number>;
  onOpenLeads: () => void;
}

export const ConversationsView: React.FC<ConversationsViewProps> = ({
  conversations,
  bots,
  initialBotFilter = 'all',
  onSyncWidgetLeads,
  onOpenLeads,
}) => {
  const [search, setSearch] = useState('');
  const [botFilter, setBotFilter] = useState<string>(initialBotFilter);
  const [leadFilter, setLeadFilter] = useState<'all' | 'lead' | 'browsing'>('all');
  const [selectedId, setSelectedId] = useState<string>(conversations[0]?.id ?? '');
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (botFilter !== 'all' && conv.widgetId !== botFilter) return false;
      if (leadFilter === 'lead' && !conv.leadCaptured) return false;
      if (leadFilter === 'browsing' && conv.leadCaptured) return false;
      if (!q) return true;
      const msgText = conv.messages.map((m) => m.content).join(' ');
      return [
        conv.visitorName,
        conv.visitorEmail,
        conv.visitorDomain,
        conv.botName || '',
        conv.interestedProperty || '',
        msgText,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [conversations, search, botFilter, leadFilter]);

  const activeConversation = filtered.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  async function handleSync() {
    setSyncing(true);
    try {
      await onSyncWidgetLeads();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-5 animate-panel-in">
      <PageHeader
        eyebrow="Website & Channels"
        title="Conversations"
        description="Inspect transcripts from prospective buyers interacting with your property website and embedded AI widgets."
        nextStep="Select any session to read full messages or sync new captured inquiries into Leads."
        actions={
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            }
            onClick={handleSync}
            disabled={syncing}
          >
            Sync visitor chats
          </Button>
        }
      />

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-[#86909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="conv-search" className="sr-only">
            Search visitor conversations
          </label>
          <Input
            id="conv-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search visitors, domains, or message text..."
            className="pl-9"
          />
        </div>

        <Select
          aria-label="Filter by chatbot"
          value={botFilter}
          onChange={(e) => setBotFilter(e.target.value)}
          className="w-auto min-w-[140px] text-xs font-medium"
        >
          <option value="all">All chatbots</option>
          {bots.map((b) => (
            <option key={b.widgetId} value={b.widgetId}>
              {b.botName}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by lead status"
          value={leadFilter}
          onChange={(e) => setLeadFilter(e.target.value as 'all' | 'lead' | 'browsing')}
          className="w-auto min-w-[130px] text-xs font-medium"
        >
          <option value="all">All statuses</option>
          <option value="lead">Lead captured</option>
          <option value="browsing">Browsing only</option>
        </Select>
      </div>

      {/* Master-Detail Panel */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<MessageCircle className="w-5 h-5" aria-hidden="true" />}
          title="No matching visitor conversations"
          description="Visitor transcripts appear automatically as prospects chat with your website AI assistants. Sync visitor chats to pull recent sessions."
          action={
            <Button variant="secondary" size="sm" onClick={handleSync} disabled={syncing}>
              Sync visitor chats
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[520px]">
          {/* Thread List */}
          <Card
            padding="none"
            className={`lg:col-span-5 overflow-hidden flex flex-col max-h-[620px] ${
              mobileShowThread ? 'hidden lg:flex' : 'flex'
            }`}
            aria-label="Conversation threads"
          >
            <div className="px-4 py-3 border-b border-[#F0F2F5] flex items-center justify-between text-xs bg-[#FAFAFB]">
              <span className="font-semibold text-[#111318] tabular-nums">
                Sessions ({filtered.length})
              </span>
              <span className="text-[#6E7785]">Most recent</span>
            </div>
            <div className="divide-y divide-[#F0F2F5] overflow-y-auto flex-1">
              {filtered.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                const lastMsg = conv.messages[conv.messages.length - 1]?.content ?? '';
                const matchedBot = bots.find((b) => b.widgetId === conv.widgetId);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      setMobileShowThread(true);
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                      isActive ? 'bg-[#F1F3F6]' : 'hover:bg-[#FAFAFB]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111318] truncate">
                        {conv.visitorName || 'Website Visitor'}
                      </span>
                      <span className="text-[11px] text-[#86909C] tabular-nums shrink-0">
                        {formatRelativeDate(conv.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#6E7785] truncate">
                        {matchedBot?.botName || conv.botName || conv.widgetId} · {conv.visitorDomain}
                      </span>
                      {conv.leadCaptured && (
                        <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium shrink-0">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span>Lead</span>
                        </span>
                      )}
                    </div>

                    {lastMsg && <p className="text-xs text-[#4E5663] truncate">{lastMsg}</p>}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Selected Transcript */}
          <Card
            padding="none"
            className={`lg:col-span-7 flex-col max-h-[620px] overflow-hidden ${
              mobileShowThread ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {activeConversation && (
              <>
                <div className="px-5 py-4 border-b border-[#E4E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        aria-label="Back to sessions list"
                        className="lg:hidden p-1 -ml-1 rounded-md text-[#6E7785] hover:text-[#111318]"
                      >
                        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <h3 className="font-display text-sm font-semibold text-[#111318] truncate">
                        {activeConversation.visitorName || 'Website Visitor'}
                      </h3>
                      {activeConversation.leadCaptured && (
                        <span className="text-[11px] font-medium text-[#0F766E] shrink-0">
                          · Lead captured
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E7785]">
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3 h-3" aria-hidden="true" />
                        {activeConversation.visitorDomain}
                      </span>
                      {activeConversation.visitorEmail && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3" aria-hidden="true" />
                          {activeConversation.visitorEmail}
                        </span>
                      )}
                      {activeConversation.visitorPhone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" aria-hidden="true" />
                          {activeConversation.visitorPhone}
                        </span>
                      )}
                    </div>
                  </div>

                  {activeConversation.leadCaptured && (
                    <Button
                      variant="secondary"
                      size="sm"
                      trailingIcon={<ArrowRight className="w-3 h-3" aria-hidden="true" />}
                      onClick={onOpenLeads}
                      className="self-start sm:self-auto"
                    >
                      View in Leads
                    </Button>
                  )}
                </div>

                {activeConversation.interestedProperty && (
                  <div className="px-5 py-2 bg-[#F8F9FB] border-b border-[#F0F2F5] text-[11px] text-[#4E5663]">
                    Interested listing:{' '}
                    <span className="font-medium text-[#111318]">
                      {activeConversation.interestedProperty}
                    </span>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#FAFAFB]">
                  {activeConversation.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex flex-col ${m.role === 'visitor' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                          m.role === 'visitor'
                            ? 'bg-[#111318] text-white'
                            : 'bg-white text-[#111318] border border-[#E4E7EB]'
                        }`}
                      >
                        {m.content}
                      </div>
                      <span className="mt-1 text-[10px] text-[#86909C] tabular-nums">
                        {m.role === 'visitor' ? 'Visitor' : 'Chatbot'} ·{' '}
                        {formatRelativeDate(m.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};
