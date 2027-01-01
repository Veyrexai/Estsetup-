import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, CheckCircle2, Send, X } from 'lucide-react';
import type { PublicWidgetSnapshot, WidgetTheme } from '../types/domain';
import { formatCurrency } from '../lib/businessLogic';

interface PublicWidgetAppProps {
  widgetId: string;
  embedded?: boolean;
}

interface WidgetMessage {
  id: string;
  role: 'visitor' | 'assistant';
  content: string;
  suggestLeadCapture?: boolean;
  matchedIds?: string[];
}

function getSafeHostOrigin(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    return null;
  }
  return null;
}

function getOrCreateSessionId(widgetId: string): string {
  const key = `estsetup_widget_session_${widgetId}`;
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) return existing;
    const next = `vs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `vs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }
}

export const PublicWidgetApp: React.FC<PublicWidgetAppProps> = ({ widgetId, embedded = false }) => {
  const [widget, setWidget] = useState<PublicWidgetSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [messages, setMessages] = useState<WidgetMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  const [showInquiry, setShowInquiry] = useState(false);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadPropertyId, setLeadPropertyId] = useState('');
  const [leadDate, setLeadDate] = useState('');
  const [leadMsg, setLeadMsg] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadDone, setLeadDone] = useState(false);
  const [leadError, setLeadError] = useState('');

  const endRef = useRef<HTMLDivElement | null>(null);

  const urlParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return { themeOverride: null as WidgetTheme | null, hostOrigin: null as string | null };
    }
    const qs = new URLSearchParams(window.location.search);
    const t = qs.get('theme');
    return {
      themeOverride: t === 'dark' ? ('dark' as const) : t === 'light' ? ('light' as const) : null,
      hostOrigin: getSafeHostOrigin(qs.get('hostOrigin')),
    };
  }, []);

  const sessionId = useMemo(() => getOrCreateSessionId(widgetId), [widgetId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/widget/${encodeURIComponent(widgetId)}/config`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Widget unavailable.');
        return data.widget as PublicWidgetSnapshot;
      })
      .then((snap) => {
        if (!active) return;
        setWidget(snap);
        setMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content: snap.welcomeMessage,
          },
        ]);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load assistant.');
      });
    return () => {
      active = false;
    };
  }, [widgetId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, showInquiry]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy || !widget) return;
    setInput('');
    const visitorMsg: WidgetMessage = { id: `v_${Date.now()}`, role: 'visitor', content: text };
    setMessages((prev) => [...prev, visitorMsg]);
    setBusy(true);
    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role === 'visitor' ? 'user' : 'assistant',
        content: m.content,
      }));
      const res = await fetch(`/api/widget/${encodeURIComponent(widgetId)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          sessionId,
          visitorDomain: urlParams.hostOrigin ?? undefined,
          history,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Unable to reply right now.');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: String(data.reply),
          suggestLeadCapture: Boolean(data.suggestLeadCapture),
          matchedIds: Array.isArray(data.matchedPropertyIds) ? data.matchedPropertyIds : [],
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Service temporarily unavailable.',
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitLead(e: React.FormEvent) {
    e.preventDefault();
    if (!widget) return;
    setLeadSubmitting(true);
    setLeadError('');
    try {
      const prop = widget.publicListings.find((p) => p.id === leadPropertyId);
      const res = await fetch(`/api/widget/${encodeURIComponent(widgetId)}/lead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: leadName,
          email: leadEmail,
          phone: leadPhone,
          propertyId: prop?.id ?? '',
          propertyName: prop?.name ?? '',
          preferredDate: leadDate,
          message: leadMsg,
          website: honeypotWebsite,
          sessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not submit inquiry.');
      setLeadDone(true);
      setShowInquiry(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `lead_ok_${Date.now()}`,
          role: 'assistant',
          content: `Thank you, ${leadName}. Your inquiry${prop ? ` for ${prop.name}` : ''} has been submitted to ${widget.businessName}. An agent will reach out shortly.`,
        },
      ]);
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setLeadSubmitting(false);
    }
  }

  function handleRequestClose() {
    if (typeof window !== 'undefined' && window.parent !== window) {
      const targetOrigin = urlParams.hostOrigin ?? window.location.origin;
      window.parent.postMessage({ type: 'ESTSETUP_WIDGET_CLOSE' }, targetOrigin);
    }
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="max-w-sm bg-white border border-[#E4E7EB] rounded-xl p-6 text-center space-y-2">
          <h1 className="font-display text-base font-semibold text-[#111318]">Assistant unavailable</h1>
          <p className="text-xs text-[#6E7785]">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!widget) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-6 text-xs text-[#6E7785]">
        Loading property assistant...
      </div>
    );
  }

  const effectiveTheme: WidgetTheme = urlParams.themeOverride ?? widget.theme ?? 'light';
  const isDark = effectiveTheme === 'dark';

  return (
    <div
      className={`flex flex-col ${
        isDark ? 'bg-[#111318] text-[#F9FAFB]' : 'bg-white text-[#111318]'
      } ${embedded ? 'h-screen' : 'min-h-screen max-w-md mx-auto border-x border-[#E4E7EB] shadow-sm'}`}
    >
      {/* Header */}
      <header
        className="px-4 py-3.5 text-white flex items-center justify-between gap-3 shrink-0"
        style={{ backgroundColor: widget.brandColor || '#111318' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {widget.avatarUrl && (
            <img
              src={widget.avatarUrl}
              alt=""
              className="w-8 h-8 rounded-lg object-cover border border-white/20 shrink-0"
            />
          )}
          <div className="min-w-0">
            <h1 className="font-display text-sm font-semibold truncate">{widget.botName}</h1>
            <p className="text-[11px] text-white/80 truncate">{widget.businessName}</p>
          </div>
        </div>
        {embedded && (
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="Close assistant"
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Messages */}
      <div
        className={`flex-1 overflow-y-auto p-4 space-y-3 ${
          isDark ? 'bg-[#161920]' : 'bg-[#F8F9FA]'
        }`}
      >
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'visitor' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'visitor'
                  ? 'text-white'
                  : isDark
                    ? 'bg-[#1F242D] text-[#F3F4F6] border border-[#2E3440]'
                    : 'bg-white text-[#111318] border border-[#E4E7EB]'
              }`}
              style={m.role === 'visitor' ? { backgroundColor: widget.brandColor || '#111318' } : undefined}
            >
              {m.content}

              {m.matchedIds && m.matchedIds.length > 0 && (
                <div className="mt-2.5 space-y-2 border-t border-black/10 pt-2">
                  {m.matchedIds.map((pid) => {
                    const listing = widget.publicListings.find((p) => p.id === pid);
                    if (!listing) return null;
                    return (
                      <div
                        key={listing.id}
                        className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                          isDark ? 'bg-[#111318] border-[#2E3440]' : 'bg-[#F8F9FA] border-[#ECEEF1]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{listing.name}</div>
                          <div className="text-[11px] opacity-75 truncate">{listing.address}</div>
                        </div>
                        <span className="font-mono font-semibold tabular-nums shrink-0">
                          {formatCurrency(listing.price, widget.currency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {m.suggestLeadCapture && widget.bookingEnabled && !leadDone && (
                <button
                  type="button"
                  onClick={() => setShowInquiry(true)}
                  className={`mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border rounded-lg cursor-pointer ${
                    isDark
                      ? 'border-[#3B4252] text-[#F3F4F6] hover:bg-[#2E3440]'
                      : 'border-[#D1D5DB] text-[#111318] hover:bg-[#F8F9FA]'
                  }`}
                >
                  <Calendar className="w-3 h-3" aria-hidden="true" />
                  <span>Request viewing / inquiry</span>
                </button>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div
            className={`text-xs rounded-xl px-3.5 py-2.5 w-fit border ${
              isDark
                ? 'bg-[#1F242D] border-[#2E3440] text-[#9CA3AF]'
                : 'bg-white border-[#E4E7EB] text-[#6E7785]'
            }`}
          >
            Checking available listings...
          </div>
        )}

        {showInquiry && (
          <form
            onSubmit={handleSubmitLead}
            className={`rounded-xl p-4 space-y-2.5 border ${
              isDark ? 'bg-[#1F242D] border-[#2E3440] text-white' : 'bg-white border-[#E4E7EB] text-[#111318]'
            }`}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold">Request a viewing or callback</h2>
              <button
                type="button"
                onClick={() => setShowInquiry(false)}
                aria-label="Close inquiry form"
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {leadError && <p className="text-[11px] text-[#EF4444]">{leadError}</p>}

            {/* Invisible honeypot trap for automated spam bots */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={honeypotWebsite}
              onChange={(e) => setHoneypotWebsite(e.target.value)}
              className="sr-only"
            />

            <input
              type="text"
              required
              placeholder="Your full name"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              className={`w-full h-9 px-3 text-xs border rounded-lg ${
                isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
              }`}
            />
            <input
              type="email"
              required
              placeholder="Your email address"
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
              className={`w-full h-9 px-3 text-xs border rounded-lg ${
                isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
              }`}
            />
            {widget.collectPhone && (
              <input
                type="text"
                placeholder="Phone (optional)"
                value={leadPhone}
                onChange={(e) => setLeadPhone(e.target.value)}
                className={`w-full h-9 px-3 text-xs border rounded-lg ${
                  isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
                }`}
              />
            )}
            <select
              aria-label="Select property of interest"
              value={leadPropertyId}
              onChange={(e) => setLeadPropertyId(e.target.value)}
              className={`w-full h-9 px-2 text-xs border rounded-lg ${
                isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
              }`}
            >
              <option value="">General inquiry</option>
              {widget.publicListings.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatCurrency(p.price, widget.currency)}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Preferred viewing date"
              value={leadDate}
              onChange={(e) => setLeadDate(e.target.value)}
              className={`w-full h-9 px-3 text-xs border rounded-lg ${
                isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
              }`}
            />
            <textarea
              rows={2}
              placeholder="Questions or preferred time..."
              value={leadMsg}
              onChange={(e) => setLeadMsg(e.target.value)}
              className={`w-full p-2.5 text-xs border rounded-lg ${
                isDark ? 'bg-[#111318] border-[#3B4252] text-white' : 'bg-white border-[#D1D5DB] text-[#111318]'
              }`}
            />
            <button
              type="submit"
              disabled={leadSubmitting}
              className="w-full h-9 text-xs font-medium text-white rounded-lg cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: widget.brandColor || '#111318' }}
            >
              {leadSubmitting ? 'Submitting...' : 'Submit inquiry'}
            </button>
          </form>
        )}

        {leadDone && (
          <div className="flex items-center gap-1.5 text-[11px] text-[#0F766E] px-1">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Inquiry recorded</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Quick Chips */}
      <div
        className={`px-3 py-2 border-t flex items-center gap-1.5 overflow-x-auto shrink-0 ${
          isDark ? 'bg-[#111318] border-[#2E3440]' : 'bg-white border-[#E4E7EB]'
        }`}
      >
        {['What properties are available?', 'Schedule a viewing', 'Financing options'].map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => setInput(prompt)}
            className={`px-2.5 py-1 text-[11px] border rounded-md whitespace-nowrap cursor-pointer ${
              isDark
                ? 'text-[#D1D5DB] border-[#2E3440] hover:border-[#9CA3AF]'
                : 'text-[#4E5663] border-[#E4E7EB] hover:border-[#111318]'
            }`}
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSend}
        className={`p-3 border-t flex items-center gap-2 shrink-0 ${
          isDark ? 'bg-[#111318] border-[#2E3440]' : 'bg-white border-[#E4E7EB]'
        }`}
      >
        <label htmlFor="widget-chat-input" className="sr-only">
          Ask about available properties
        </label>
        <input
          id="widget-chat-input"
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about listings or book a tour..."
          disabled={busy}
          className={`flex-1 h-10 px-3 text-xs border rounded-lg focus:outline-none ${
            isDark
              ? 'bg-[#1F242D] border-[#2E3440] text-white placeholder:text-[#9CA3AF]'
              : 'bg-[#F8F9FA] border-[#D1D5DB] text-[#111318] focus:bg-white focus:border-[#111318]'
          }`}
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send inquiry message"
          className="h-10 w-10 inline-flex items-center justify-center text-white rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
          style={{ backgroundColor: widget.brandColor || '#111318' }}
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
      <div
        className={`py-1.5 text-center text-[10px] border-t shrink-0 ${
          isDark ? 'text-[#9CA3AF] bg-[#111318] border-[#2E3440]' : 'text-[#86909C] bg-white border-[#F1F3F5]'
        }`}
      >
        Powered by ESTSETUP
      </div>
    </div>
  );
};
