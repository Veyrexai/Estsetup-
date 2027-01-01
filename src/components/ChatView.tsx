import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  History,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { AIStatusResponse, ChatConversation, ChatMessage } from '../types/domain';
import { formatRelativeDate } from '../lib/businessLogic';
import type { SendChatOutcome } from '../hooks/useWorkspace';
import { Button, PageHeader, StatusTag } from './ui';

interface ChatViewProps {
  conversations: ChatConversation[];
  activeConversationId: string;
  messages: ChatMessage[];
  aiStatus: AIStatusResponse | null;
  chatBusy: boolean;
  localPreviewMode: boolean;
  onToggleLocalPreview: (enabled: boolean) => void;
  onCreateConversation: () => Promise<string>;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => Promise<void>;
  onSendMessage: (text: string) => Promise<SendChatOutcome>;
  onConfirmOperation: (messageId: string) => Promise<void>;
  onCancelOperation: (messageId: string) => Promise<void>;
  pendingPrompt?: string | null;
  onClearPendingPrompt?: () => void;
}

const EXAMPLE_PROMPTS = [
  'Show me all available houses under 30 million.',
  'Add a new three-bedroom house in Kandy for 25 million.',
  'Oak Street house sold. Full payment received.',
  'Change Green Villa price to $350,000.',
  'Show me my business summary.',
  'Create a new lead for John.',
];

const PROVIDER_DISPLAY: Record<ChatMessage['provider'], string> = {
  groq: 'Groq AI',
  openrouter: 'OpenRouter fallback',
  local_preview: 'Local preview',
  system: 'System',
  user: 'You',
};

function formatTimeStamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ChatView: React.FC<ChatViewProps> = ({
  conversations,
  activeConversationId,
  messages,
  aiStatus,
  chatBusy,
  localPreviewMode,
  onToggleLocalPreview,
  onCreateConversation,
  onSelectConversation,
  onDeleteConversation,
  onSendMessage,
  onConfirmOperation,
  onCancelOperation,
  pendingPrompt,
  onClearPendingPrompt,
}) => {
  const [input, setInput] = useState('');
  const [threadsOpen, setThreadsOpen] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasExternalAi = Boolean(aiStatus?.groqConfigured || aiStatus?.openRouterConfigured);

  const threadMessages = useMemo(
    () =>
      messages.filter(
        (m) => (m.conversationId || 'default') === (activeConversationId || 'default')
      ),
    [messages, activeConversationId]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, chatBusy, activeConversationId]);

  useEffect(() => {
    if (pendingPrompt) {
      setInput(pendingPrompt);
      onClearPendingPrompt?.();
    }
  }, [pendingPrompt, onClearPendingPrompt]);

  useEffect(() => {
    if (!threadsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThreadsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [threadsOpen]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || chatBusy) return;
    setInput('');
    await onSendMessage(text);
  }

  async function handleNewChat() {
    await onCreateConversation();
    setThreadsOpen(false);
  }

  const providerLabel = localPreviewMode
    ? 'Local preview parser active'
    : hasExternalAi
      ? aiStatus?.activeProvider === 'groq'
        ? `Groq AI (${aiStatus.groqModel})`
        : `OpenRouter (${aiStatus?.openRouterModel})`
      : 'External AI keys missing';

  return (
    <div className="flex flex-col gap-4 h-[calc(100dvh-10.5rem)] lg:h-[calc(100dvh-6rem)] min-h-[480px] animate-panel-in">
      <PageHeader
        eyebrow="Natural-language operations"
        title="AI Assistant"
        description="Query listings, update pricing, log reservations or sales, and manage leads in plain language."
        className="pb-4"
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<History className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => setThreadsOpen((v) => !v)}
              aria-label="Toggle conversations list"
              className="lg:hidden"
            >
              Chats ({conversations.length})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={handleNewChat}
            >
              New chat
            </Button>
            <Button
              variant={localPreviewMode ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => onToggleLocalPreview(!localPreviewMode)}
            >
              {localPreviewMode ? 'Exit preview' : 'Preview mode'}
            </Button>
          </>
        }
      />

      {/* Provider Status Strip */}
      <div className="glass-surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 text-xs">
          {!hasExternalAi && !localPreviewMode && (
            <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium text-[#111318] truncate">{providerLabel}</span>
          <span className="text-[#D1D5DB] hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-[#6E7785] truncate hidden sm:inline">
            {localPreviewMode
              ? 'Validates against portfolio records and confirms before saving.'
              : aiStatus?.message || 'Ready to manage your real estate portfolio.'}
          </span>
        </div>
        <StatusTag tone={localPreviewMode ? 'accent' : hasExternalAi ? 'success' : 'warning'}>
          {localPreviewMode ? 'Preview' : hasExternalAi ? 'Connected' : 'Demo parser'}
        </StatusTag>
      </div>

      {/* Split Workspace: Conversations Sidebar + Active Thread */}
      <div className="flex-1 flex gap-4 min-h-0">
        <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border border-[#E4E7EB] rounded-xl p-3 shrink-0 min-h-0">
          <div className="flex items-center justify-between px-2 pb-2.5 mb-2 border-b border-[#F0F2F5]">
            <span className="text-[11px] font-medium text-[#6E7785]">Conversations</span>
            <span className="text-[11px] font-mono text-[#86909C] tabular-nums">
              {conversations.length}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1">
            {conversations.map((conv) => {
              const active = conv.id === activeConversationId;
              const count = messages.filter(
                (m) => (m.conversationId || 'default') === conv.id
              ).length;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                    active ? 'bg-[#111318] text-white' : 'text-[#374151] hover:bg-[#F5F6F8]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <p className="text-xs font-medium truncate">{conv.title}</p>
                    <p
                      className={`text-[11px] mt-0.5 tabular-nums ${
                        active ? 'text-white/65' : 'text-[#86909C]'
                      }`}
                    >
                      {count} msg · {formatRelativeDate(conv.updatedAt)}
                    </p>
                  </button>
                  {conversations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className={`p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer ${
                        active
                          ? 'hover:bg-white/15 text-white'
                          : 'hover:bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Active Conversation Pane */}
        <div className="flex-1 bg-white border border-[#E4E7EB] rounded-xl flex flex-col overflow-hidden min-w-0 min-h-0">
          <div className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-5" role="log" aria-live="polite">
            {threadMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4 space-y-3">
                <div className="w-11 h-11 rounded-xl bg-[#111318] text-white flex items-center justify-center shadow-xs">
                  <MessageSquarePlus className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="max-w-sm">
                  <h2 className="font-display text-base font-semibold text-[#111318]">
                    Start a business command
                  </h2>
                  <p className="text-xs text-[#6E7785] mt-1 leading-relaxed">
                    Ask about available listings, update prices, mark properties sold, create leads, or review monthly revenue.
                  </p>
                </div>
              </div>
            ) : (
              threadMessages.map((msg) => {
                const isUser = msg.role === 'user';
                const clock = formatTimeStamp(msg.createdAt);
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] lg:max-w-[78%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        isUser
                          ? 'bg-[#111318] text-white'
                          : msg.status === 'error'
                            ? 'bg-[#FEF2F2] text-[#7F1D1D] border border-[#FECACA]'
                            : 'bg-[#F8F9FA] text-[#111318] border border-[#E4E7EB]'
                      }`}
                    >
                      {msg.content}

                      {msg.status === 'error' && msg.retryPrompt && (
                        <div className="mt-3 pt-2.5 border-t border-[#FECACA]/80">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={chatBusy}
                            leadingIcon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => onSendMessage(msg.retryPrompt!)}
                            className="border-[#FCA5A5] text-[#991B1B] hover:bg-[#FEE2E2]"
                          >
                            Retry request
                          </Button>
                        </div>
                      )}

                      {msg.status === 'awaiting_confirmation' && msg.proposedOperation && (
                        <div className="mt-3 pt-3 border-t border-[#E4E7EB] space-y-3">
                          <div className="text-xs space-y-1">
                            <div className="font-semibold text-[#111318]">Confirmation required</div>
                            <div className="text-[#4E5663] font-medium">
                              {msg.proposedOperation.summary}
                            </div>
                            {msg.proposedOperation.confirmationReason && (
                              <div className="text-[#6E7785]">
                                {msg.proposedOperation.confirmationReason}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="primary"
                              size="sm"
                              leadingIcon={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => onConfirmOperation(msg.id)}
                            >
                              Confirm &amp; update
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              leadingIcon={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => onCancelOperation(msg.id)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-1 px-1 text-[11px] text-[#86909C] tabular-nums">
                      <span>{PROVIDER_DISPLAY[msg.provider]}</span>
                      {clock && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          <span>{clock}</span>
                        </>
                      )}
                      {msg.status === 'executed' && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#0F766E] font-medium">Saved</span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {chatBusy && (
              <div className="flex items-start">
                <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-xl px-4 py-3 text-xs text-[#6E7785] flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce" />
                  </span>
                  <span>Analyzing against your portfolio...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Example Prompts Strip */}
          <div className="px-3 lg:px-4 py-2.5 border-t border-[#ECEEF2] bg-[#FAFAFB] overflow-x-auto lg:overflow-x-visible flex items-center lg:flex-wrap gap-1.5 shrink-0">
            {EXAMPLE_PROMPTS.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setInput(example)}
                className="px-2.5 py-1 text-xs text-[#4E5663] bg-white border border-[#E4E7EB] rounded-lg hover:border-[#111318] hover:text-[#111318] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {example}
              </button>
            ))}
          </div>

          {/* Keyboard-Safe Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 lg:p-4 border-t border-[#E4E7EB] bg-white flex items-center gap-2 shrink-0"
          >
            <label htmlFor="ai-chat-input" className="sr-only">
              Business update message
            </label>
            <input
              id="ai-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tell AI what happened (e.g. Mark Oak Street as sold)..."
              disabled={chatBusy}
              className="flex-1 h-10 px-3.5 text-sm bg-[#F5F6F8] border border-[#D4D9E1] rounded-lg text-[#111318] placeholder:text-[#86909C] focus:outline-none focus:bg-white focus:border-[#111318] disabled:opacity-60"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={chatBusy || !input.trim()}
              aria-label="Send message"
              leadingIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
              className="h-10"
            >
              <span className="hidden sm:inline">Send</span>
            </Button>
          </form>
        </div>
      </div>

      {/* Mobile Conversations Sheet */}
      {threadsOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0B0D12]/40 backdrop-blur-[3px] flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Conversations"
          onClick={() => setThreadsOpen(false)}
        >
          <div
            className="w-full max-h-[75dvh] glass-modal rounded-t-2xl p-5 space-y-4 overflow-y-auto animate-panel-in pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#111318]">
                Conversations
              </span>
              <button
                type="button"
                onClick={() => setThreadsOpen(false)}
                aria-label="Close conversations"
                className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <Button
              variant="primary"
              className="w-full"
              leadingIcon={<MessageSquarePlus className="w-4 h-4" aria-hidden="true" />}
              onClick={handleNewChat}
            >
              Start new conversation
            </Button>
            <div className="space-y-1.5">
              {conversations.map((conv) => {
                const active = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 border ${
                      active
                        ? 'bg-[#111318] text-white border-[#111318]'
                        : 'bg-white text-[#111318] border-[#E4E7EB]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        setThreadsOpen(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="text-xs font-medium truncate">{conv.title}</p>
                      <p className={`text-[11px] ${active ? 'text-white/65' : 'text-[#6E7785]'}`}>
                        {formatRelativeDate(conv.updatedAt)}
                      </p>
                    </button>
                    {conversations.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        aria-label={`Delete ${conv.title}`}
                        className="p-1.5 opacity-80"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
