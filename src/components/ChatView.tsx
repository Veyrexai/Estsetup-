import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
import { formatAiProviderLabel, isAiProviderReady } from '../lib/aiStatus';
import { formatRelativeDate } from '../lib/businessLogic';
import type { SendChatOutcome } from '../hooks/useWorkspace';
import { Button, StatusTag } from './ui';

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
  onComposerFocusChange?: (focused: boolean) => void;
}

const EXAMPLE_PROMPTS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Properties under 30M',
    prompt: 'Show me all available houses under 30 million.',
  },
  {
    label: 'Add 3BR house',
    prompt: 'Add a new three-bedroom house in Kandy for 25 million.',
  },
  {
    label: 'Mark property sold',
    prompt: 'Oak Street house sold. Full payment received.',
  },
  {
    label: 'Update listing price',
    prompt: 'Change Green Villa price to $350,000.',
  },
  {
    label: 'Business summary',
    prompt: 'Show me my business summary.',
  },
  {
    label: 'Create buyer lead',
    prompt: 'Create a new lead for John.',
  },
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
  onComposerFocusChange,
}) => {
  const [input, setInput] = useState('');
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [promptsExpanded, setPromptsExpanded] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasExternalAi = isAiProviderReady(aiStatus);
  const hasIncompleteConfig = Boolean(
    aiStatus &&
      (aiStatus.groqConfigured || aiStatus.openRouterConfigured) &&
      !isAiProviderReady(aiStatus)
  );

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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThreadsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [threadsOpen]);

  useEffect(() => {
    return () => {
      onComposerFocusChange?.(false);
    };
  }, [onComposerFocusChange]);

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

  const providerLabel = formatAiProviderLabel(aiStatus, localPreviewMode);
  const statusTone = localPreviewMode
    ? 'accent'
    : hasExternalAi
      ? 'success'
      : hasIncompleteConfig
        ? 'danger'
        : 'warning';
  const statusText = localPreviewMode
    ? 'Preview'
    : hasExternalAi
      ? 'Connected'
      : hasIncompleteConfig
        ? 'Config issue'
        : 'Demo parser';

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2.5 sm:gap-3.5 animate-panel-in">
      {/* Compact, Non-Overlapping Header */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 pb-2.5 sm:pb-3.5 border-b border-[#141413]/[0.08]">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#8A6D46] tracking-tight leading-none mb-1">
            Natural-language operations
          </div>
          <h1 className="font-display text-xl sm:text-[26px] font-semibold tracking-tight text-[#141413] leading-tight">
            AI Assistant
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[#52514D] mt-0.5 leading-relaxed">
            Query verified listings, update pricing, log sales, and manage leads in plain language.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<History className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setThreadsOpen(true)}
            aria-label="Toggle conversations list"
            className="lg:hidden min-h-[34px] px-3"
          >
            Chats ({conversations.length})
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={handleNewChat}
            className="min-h-[34px] px-3"
          >
            New chat
          </Button>
          <Button
            variant={localPreviewMode ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onToggleLocalPreview(!localPreviewMode)}
            className="min-h-[34px] px-3"
          >
            {localPreviewMode ? 'Exit preview' : 'Preview mode'}
          </Button>
        </div>
      </div>

      {/* Provider Status Strip */}
      <div className="glass-surface rounded-xl px-3.5 py-2 flex items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          {!hasExternalAi && !localPreviewMode && (
            <AlertCircle
              className={`w-4 h-4 shrink-0 ${
                hasIncompleteConfig ? 'text-[#B91C1C]' : 'text-[#B45309]'
              }`}
              aria-hidden="true"
            />
          )}
          <span className="font-medium text-[#111318] truncate">{providerLabel}</span>
          <span className="text-[#D1D5DB] hidden md:inline" aria-hidden="true">
            ·
          </span>
          <span className="text-[#6E7785] truncate hidden md:inline">
            {localPreviewMode
              ? 'Validates against current workspace records and confirms before saving.'
              : aiStatus?.configError || aiStatus?.message || 'Ready to manage your real estate portfolio.'}
          </span>
        </div>
        <StatusTag tone={statusTone}>{statusText}</StatusTag>
      </div>

      {/* Split Workspace: Conversations Sidebar + Active Thread */}
      <div className="flex-1 flex gap-4 min-h-0 overflow-hidden">
        <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border border-[#E4E7EB] rounded-2xl p-3 shrink-0 min-h-0">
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
                  className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                    active ? 'bg-[#141413] text-white' : 'text-[#374151] hover:bg-[#F5F6F8]'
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
        <div className="flex-1 bg-white border border-[#E4E7EB] rounded-2xl flex flex-col overflow-hidden min-w-0 min-h-0">
          <div
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-5 space-y-4"
            role="log"
            aria-live="polite"
          >
            {threadMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 space-y-3">
                <div className="w-11 h-11 rounded-2xl bg-[#141413] text-white flex items-center justify-center shadow-xs">
                  <MessageSquarePlus className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="max-w-sm">
                  <h2 className="font-display text-base font-semibold text-[#141413]">
                    Start a business command
                  </h2>
                  <p className="text-xs text-[#6E7785] mt-1 leading-relaxed">
                    Ask about verified listings, update prices, mark properties sold, create leads, or review revenue and collected payments.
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
                      className={`max-w-[92%] lg:max-w-[78%] rounded-2xl px-3.5 sm:px-4 py-2.5 sm:py-3 text-[13px] sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        isUser
                          ? 'bg-[#141413] text-white'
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
                <div className="bg-[#F8F9FA] border border-[#E4E7EB] rounded-2xl px-4 py-3 text-xs text-[#6E7785] flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce [animation-delay:-0.2s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce [animation-delay:-0.1s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111318]/40 animate-bounce" />
                  </span>
                  <span>Checking your verified portfolio records...</span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Readable, Non-Clipped Quick Prompt Chips */}
          <div className="px-3 sm:px-4 py-2 border-t border-[#ECEEF2] bg-[#FAFAFB] shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {(promptsExpanded ? EXAMPLE_PROMPTS : EXAMPLE_PROMPTS.slice(0, 3)).map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setInput(item.prompt)}
                  title={item.prompt}
                  className="sm:hidden px-2.5 py-1.5 text-[11px] font-medium text-[#4E5663] bg-white border border-[#E4E7EB] rounded-full hover:border-[#141413] hover:text-[#141413] transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
              {EXAMPLE_PROMPTS.length > 3 && (
                <button
                  type="button"
                  onClick={() => setPromptsExpanded((v) => !v)}
                  className="sm:hidden px-2 py-1.5 text-[11px] font-medium text-[#8A6D46] hover:underline cursor-pointer"
                >
                  {promptsExpanded ? 'Less' : `+${EXAMPLE_PROMPTS.length - 3} more`}
                </button>
              )}

              {EXAMPLE_PROMPTS.map((item) => (
                <button
                  key={`desk-${item.label}`}
                  type="button"
                  onClick={() => setInput(item.prompt)}
                  title={item.prompt}
                  className="hidden sm:inline-flex px-2.5 py-1 text-xs text-[#4E5663] bg-white border border-[#E4E7EB] rounded-full hover:border-[#141413] hover:text-[#141413] transition-colors cursor-pointer"
                >
                  {item.prompt}
                </button>
              ))}
            </div>
          </div>

          {/* Keyboard-Safe Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 sm:p-3.5 border-t border-[#E4E7EB] bg-white flex items-center gap-2 shrink-0"
          >
            <label htmlFor="ai-chat-input" className="sr-only">
              Business update message
            </label>
            <input
              id="ai-chat-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => onComposerFocusChange?.(true)}
              onBlur={() => {
                // Short delay avoids flickering when tapping the Send button
                window.setTimeout(() => onComposerFocusChange?.(false), 120);
              }}
              placeholder="Ask about listings or log an update..."
              disabled={chatBusy}
              className="flex-1 min-w-0 h-10 px-3.5 text-sm bg-[#F5F6F8] border border-[#D4D9E1] rounded-full text-[#111318] placeholder:text-[#86909C] focus:outline-none focus:bg-white focus:border-[#141413] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={chatBusy || !input.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-4 rounded-full bg-[#141413] text-white text-xs font-medium shadow-[0_2px_8px_rgba(20,20,19,0.14)] hover:bg-[#292826] active:scale-[0.985] transition-all duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>

      {/* Mobile Conversations Sheet (Portaled above dock/header) */}
      {threadsOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="lg:hidden fixed inset-0 z-[70] bg-[#0B0D12]/45 backdrop-blur-[3px] flex items-end"
            role="dialog"
            aria-modal="true"
            aria-label="Conversations"
            onClick={() => setThreadsOpen(false)}
          >
            <div
              className="w-full max-h-[80dvh] glass-modal rounded-t-3xl p-5 space-y-4 overflow-y-auto overscroll-contain animate-panel-in pb-[max(1.25rem,env(safe-area-inset-bottom))]"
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
                  className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-full"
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
                          ? 'bg-[#141413] text-white border-[#141413]'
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
          </div>,
          document.body
        )}
    </div>
  );
};
