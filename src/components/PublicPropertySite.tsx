import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import type { PublicPropertyListing, PublicSiteSnapshot } from '../types/domain';
import { formatCurrency } from '../lib/businessLogic';
import { SEED_IMAGES } from '../data/seedData';
import { isSafeMediaUrl } from '../lib/websiteTemplates';
import { PropertyImage } from './PropertyImage';
import { PublicSiteRenderer } from './PublicSiteRenderer';

interface PublicPropertySiteProps {
  slug?: string;
  hostLookup?: string;
  onNavigateLanding?: () => void;
}

interface SiteChatMessage {
  id: string;
  role: 'visitor' | 'assistant';
  content: string;
  matchedIds?: string[];
  suggestLeadCapture?: boolean;
}

interface SavedVisitorThreadRef {
  threadId: string;
  visitorToken: string;
  customerName: string;
  propertyName: string;
}

interface VisitorThreadMessage {
  id: string;
  senderRole: 'visitor' | 'owner' | 'system';
  senderName: string;
  body: string;
  createdAt: string;
}

function getOrCreateSessionId(keySuffix: string): string {
  const key = `estsetup_site_session_${keySuffix}`;
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) return existing;
    const next = `site_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    window.sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `site_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }
}

function loadSavedVisitorThread(slugKey: string): SavedVisitorThreadRef | null {
  try {
    const raw = window.localStorage.getItem(`estsetup_visitor_thread_${slugKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedVisitorThreadRef;
    if (parsed?.threadId && parsed?.visitorToken) return parsed;
    return null;
  } catch {
    return null;
  }
}

function saveVisitorThread(slugKey: string, ref: SavedVisitorThreadRef): void {
  try {
    window.localStorage.setItem(`estsetup_visitor_thread_${slugKey}`, JSON.stringify(ref));
  } catch {
    // Ignore storage errors
  }
}

export const PublicPropertySite: React.FC<PublicPropertySiteProps> = ({
  slug,
  hostLookup,
  onNavigateLanding,
}) => {
  const [site, setSite] = useState<PublicSiteSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Available' | 'Reserved'>('All');
  const [minBedrooms, setMinBedrooms] = useState<number>(0);
  const [maxPrice, setMaxPrice] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'newest' | 'priceAsc' | 'priceDesc'>('newest');

  // Selected listing modal + gallery index + viewing inquiry form
  const [selectedListing, setSelectedListing] = useState<PublicPropertyListing | null>(null);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [leadName, setLeadName] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadDate, setLeadDate] = useState('');
  const [leadMessage, setLeadMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadError, setLeadError] = useState('');
  const [leadSuccess, setLeadSuccess] = useState('');

  // General contact modal
  const [contactOpen, setContactOpen] = useState(false);

  // AI Sales Assistant drawer
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<SiteChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Two-Way Visitor Messages drawer (real replies from property owner!)
  const [threadRef, setThreadRef] = useState<SavedVisitorThreadRef | null>(null);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [threadMessages, setThreadMessages] = useState<VisitorThreadMessage[]>([]);
  const [threadStatus, setThreadStatus] = useState<string>('open');
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadReplyInput, setThreadReplyInput] = useState('');
  const [threadError, setThreadError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    const endpoint = slug
      ? `/api/site/${encodeURIComponent(slug)}`
      : `/api/site-by-host?host=${encodeURIComponent(hostLookup || window.location.hostname)}`;

    fetch(endpoint)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Property website unavailable.');
        return data.site as PublicSiteSnapshot;
      })
      .then((snap) => {
        if (!active) return;
        setSite(snap);

        // Apply SEO title, description & custom favicon
        const title = snap.seoTitle || snap.headline || snap.businessName;
        document.title = title;
        const metaDesc = document.querySelector('meta[name="description"]');
        if (metaDesc && snap.seoDescription) {
          metaDesc.setAttribute('content', snap.seoDescription);
        }
        if (isSafeMediaUrl(snap.faviconUrl)) {
          let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
          if (!link) {
            link = document.createElement('link');
            link.rel = 'icon';
            document.head.appendChild(link);
          }
          link.href = snap.faviconUrl as string;
        }

        const saved = loadSavedVisitorThread(snap.slug);
        if (saved) setThreadRef(saved);

        setChatMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content:
              snap.widget?.welcomeMessage ||
              `Welcome to ${snap.businessName}. Ask me to filter properties by budget or bedrooms, compare listings, or book a private viewing.`,
          },
        ]);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to load property website.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, hostLookup]);

  const refreshVisitorThread = useCallback(async () => {
    if (!site || !threadRef) return;
    try {
      const res = await fetch(
        `/api/site/${encodeURIComponent(site.slug)}/messages/${encodeURIComponent(threadRef.threadId)}`,
        { headers: { 'x-visitor-token': threadRef.visitorToken } }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data?.thread?.messages) {
        setThreadMessages(data.thread.messages);
        setThreadStatus(data.thread.status || 'open');
      }
    } catch {
      // Ignore transient network errors
    }
  }, [site, threadRef]);

  useEffect(() => {
    if (!site || !threadRef) return;
    refreshVisitorThread();
    const id = window.setInterval(refreshVisitorThread, 12_000);
    return () => window.clearInterval(id);
  }, [site, threadRef, refreshVisitorThread]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length, chatOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threadMessages.length, messagesOpen]);

  useEffect(() => {
    if (!selectedListing && !contactOpen && !chatOpen && !messagesOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (contactOpen) setContactOpen(false);
      else if (selectedListing) setSelectedListing(null);
      else if (messagesOpen) setMessagesOpen(false);
      else if (chatOpen) setChatOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedListing, contactOpen, chatOpen, messagesOpen]);

  const sessionId = useMemo(
    () => getOrCreateSessionId(site?.slug || slug || 'default'),
    [site?.slug, slug]
  );

  const filteredListings = useMemo(() => {
    if (!site) return [];
    const q = search.trim().toLowerCase();
    const list = site.publicListings.filter((item) => {
      if (item.published === false || item.status === 'Sold') return false;
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (typeFilter !== 'All' && item.propertyType !== typeFilter) return false;
      if (minBedrooms > 0 && (item.bedrooms ?? 0) < minBedrooms) return false;
      if (maxPrice > 0 && item.price > maxPrice) return false;
      if (!q) return true;
      return [
        item.name,
        item.address,
        item.propertyType,
        item.description,
        ...(item.amenities ?? []),
        ...(item.features ?? []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    if (sortBy === 'priceAsc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'priceDesc') return [...list].sort((a, b) => b.price - a.price);
    return list;
  }, [site, search, typeFilter, statusFilter, minBedrooms, maxPrice, sortBy]);

  const propertyTypes = useMemo(() => {
    if (!site) return [];
    return Array.from(new Set(site.publicListings.map((p) => p.propertyType)));
  }, [site]);

  const ownerReplyCount = useMemo(
    () => threadMessages.filter((m) => m.senderRole === 'owner').length,
    [threadMessages]
  );

  async function submitViewingInquiry(e: React.FormEvent, property: PublicPropertyListing | null) {
    e.preventDefault();
    if (!site) return;
    setLeadSubmitting(true);
    setLeadError('');
    setLeadSuccess('');
    try {
      const res = await fetch(`/api/site/${encodeURIComponent(site.slug)}/lead`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: leadName,
          email: leadEmail,
          phone: leadPhone,
          propertyId: property?.id ?? '',
          propertyName: property?.name ?? '',
          preferredDate: leadDate,
          message: leadMessage,
          website: honeypot,
          sessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not submit viewing request.');

      if (data.threadId && data.visitorToken) {
        const ref: SavedVisitorThreadRef = {
          threadId: String(data.threadId),
          visitorToken: String(data.visitorToken),
          customerName: leadName.trim(),
          propertyName: property?.name ?? 'General Inquiry',
        };
        saveVisitorThread(site.slug, ref);
        setThreadRef(ref);
      }

      setLeadSuccess(
        `Thank you, ${leadName}. Your inquiry has been sent! You can view replies and continue chatting anytime under "Messages".`
      );
      setLeadMessage('');
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Unable to send inquiry.');
    } finally {
      setLeadSubmitting(false);
    }
  }

  async function handleVisitorReply(e: React.FormEvent) {
    e.preventDefault();
    if (!site || !threadRef || !threadReplyInput.trim() || threadBusy) return;
    setThreadBusy(true);
    setThreadError('');
    try {
      const res = await fetch(
        `/api/site/${encodeURIComponent(site.slug)}/messages/${encodeURIComponent(threadRef.threadId)}/reply`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-visitor-token': threadRef.visitorToken,
          },
          body: JSON.stringify({
            body: threadReplyInput.trim(),
            visitorToken: threadRef.visitorToken,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not send message.');
      setThreadMessages(data.thread.messages || []);
      setThreadStatus(data.thread.status || 'open');
      setThreadReplyInput('');
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setThreadBusy(false);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || chatBusy || !site) return;
    const widgetId = site.featuredWidgetId || site.widget?.widgetId;
    if (!widgetId) return;

    setChatInput('');
    const visitorMsg: SiteChatMessage = { id: `v_${Date.now()}`, role: 'visitor', content: text };
    setChatMessages((prev) => [...prev, visitorMsg]);
    setChatBusy(true);

    try {
      const history = chatMessages.slice(-6).map((m) => ({
        role: m.role === 'visitor' ? 'user' : 'assistant',
        content: m.content,
      }));
      const res = await fetch(`/api/widget/${encodeURIComponent(widgetId)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          sessionId,
          visitorDomain: typeof window !== 'undefined' ? window.location.origin : undefined,
          history,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Unable to reply right now.');
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: String(data.reply),
          matchedIds: Array.isArray(data.matchedPropertyIds) ? data.matchedPropertyIds : [],
          suggestLeadCapture: Boolean(data.suggestLeadCapture),
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Service temporarily unavailable.',
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6 text-xs text-[#6E7785]">
        Loading property showcase...
      </div>
    );
  }

  if (loadError || !site) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E4E7EB] rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-display text-lg font-semibold text-[#111318]">
            Property Website Unavailable
          </h1>
          <p className="text-sm text-[#6E7785]">
            {loadError || 'This real estate showcase is unpublished or does not exist.'}
          </p>
          {onNavigateLanding && (
            <button
              type="button"
              onClick={onNavigateLanding}
              className="px-5 py-2.5 text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] cursor-pointer"
            >
              Visit ESTSETUP
            </button>
          )}
        </div>
      </div>
    );
  }

  const brandColor = site.brandColor || '#111318';
  const accentColor = site.accentColor || '#0F766E';
  const listingGallery = selectedListing
    ? (selectedListing.galleryUrls && selectedListing.galleryUrls.length > 0
        ? selectedListing.galleryUrls
        : [selectedListing.imageUrl || SEED_IMAGES.oakStreet])
    : [];

  return (
    <div className="relative">
      <PublicSiteRenderer
        site={site}
        filteredListings={filteredListings}
        filters={{
          search,
          setSearch,
          typeFilter,
          setTypeFilter,
          statusFilter,
          setStatusFilter,
          minBedrooms,
          setMinBedrooms,
          maxPrice,
          setMaxPrice,
          sortBy,
          setSortBy,
          propertyTypes,
        }}
        hasVisitorThread={Boolean(threadRef)}
        unreadRepliesCount={ownerReplyCount}
        onSelectListing={(listing) => {
          setLeadError('');
          setLeadSuccess('');
          setGalleryIdx(0);
          setSelectedListing(listing);
        }}
        onOpenContact={() => {
          setLeadError('');
          setLeadSuccess('');
          setContactOpen(true);
        }}
        onOpenChat={() => {
          setMessagesOpen(false);
          setChatOpen(true);
        }}
        onOpenMessages={() => {
          setChatOpen(false);
          setMessagesOpen(true);
          refreshVisitorThread();
        }}
        onNavigateLanding={onNavigateLanding}
      />

      {/* Floating Bottom-Right Actions */}
      {!chatOpen && !messagesOpen && !selectedListing && !contactOpen && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] sm:bottom-5 sm:right-5 z-40 flex items-center gap-2">
          {threadRef && (
            <button
              type="button"
              onClick={() => {
                setMessagesOpen(true);
                refreshVisitorThread();
              }}
              aria-label="Open My Messages"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-3 text-xs font-medium bg-white text-[#111318] border border-[#D4D9E1] rounded-2xl shadow-lg hover:bg-[#F8F9FA] cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-[#0F766E]" aria-hidden="true" />
              <span>Messages</span>
              {ownerReplyCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-[#0F766E] text-white text-[10px] font-mono">
                  {ownerReplyCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            aria-label="Open AI Sales Assistant"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs font-medium text-white rounded-2xl shadow-xl hover:scale-[1.02] transition-transform cursor-pointer"
            style={{ backgroundColor: brandColor }}
          >
            <Bot className="w-4 h-4" aria-hidden="true" />
            <span className="sm:hidden">Ask AI</span>
            <span className="hidden sm:inline">AI Sales Assistant</span>
          </button>
        </div>
      )}

      {/* Property Detail + Multi-Photo Gallery + Direct Viewing Modal */}
      {selectedListing && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={selectedListing.name}
          onClick={() => setSelectedListing(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[92dvh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-panel-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#E4E7EB] flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-[#111318] truncate">
                  {selectedListing.name}
                </h2>
                <p className="text-xs text-[#6E7785] truncate">{selectedListing.address}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedListing(null)}
                aria-label="Close listing modal"
                className="p-2 text-[#6E7785] hover:text-[#111318] rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-12 gap-6">
              <div className="md:col-span-7 space-y-4">
                <div className="relative aspect-[16/10] rounded-xl overflow-hidden bg-[#ECEEF2]">
                  <PropertyImage
                    src={listingGallery[galleryIdx] || selectedListing.imageUrl || SEED_IMAGES.oakStreet}
                    alt={selectedListing.name}
                    className="w-full h-full"
                  />
                  {listingGallery.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="Previous photo"
                        onClick={() =>
                          setGalleryIdx((i) => (i - 1 + listingGallery.length) % listingGallery.length)
                        }
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-white/90 text-[#111318] shadow-sm hover:bg-white cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next photo"
                        onClick={() => setGalleryIdx((i) => (i + 1) % listingGallery.length)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full bg-white/90 text-[#111318] shadow-sm hover:bg-white cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px] font-mono">
                        {galleryIdx + 1} / {listingGallery.length}
                      </span>
                    </>
                  )}
                </div>

                {listingGallery.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {listingGallery.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setGalleryIdx(idx)}
                        className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                          idx === galleryIdx ? 'border-[#111318]' : 'border-transparent opacity-70'
                        }`}
                      >
                        <PropertyImage src={url} alt="" className="w-full h-full" />
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span className="font-display text-2xl font-semibold text-[#111318] tabular-nums">
                    {formatCurrency(selectedListing.price, site.currency)}
                  </span>
                  <span
                    className={`text-xs font-medium px-2.5 py-1 rounded-md ${
                      selectedListing.status === 'Reserved'
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#ECFDF5] text-[#0F766E]'
                    }`}
                  >
                    {selectedListing.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-[#F8F9FA] rounded-lg px-3 py-2 border border-[#ECEEF1]">
                    <span className="text-[10px] text-[#6E7785] block">Type</span>
                    <span className="font-medium text-[#111318]">{selectedListing.propertyType}</span>
                  </div>
                  {typeof selectedListing.bedrooms === 'number' && selectedListing.bedrooms > 0 && (
                    <div className="bg-[#F8F9FA] rounded-lg px-3 py-2 border border-[#ECEEF1]">
                      <span className="text-[10px] text-[#6E7785] block">Bedrooms</span>
                      <span className="font-medium text-[#111318]">{selectedListing.bedrooms}</span>
                    </div>
                  )}
                  {typeof selectedListing.bathrooms === 'number' && selectedListing.bathrooms > 0 && (
                    <div className="bg-[#F8F9FA] rounded-lg px-3 py-2 border border-[#ECEEF1]">
                      <span className="text-[10px] text-[#6E7785] block">Bathrooms</span>
                      <span className="font-medium text-[#111318]">{selectedListing.bathrooms}</span>
                    </div>
                  )}
                  {selectedListing.floorArea && (
                    <div className="bg-[#F8F9FA] rounded-lg px-3 py-2 border border-[#ECEEF1]">
                      <span className="text-[10px] text-[#6E7785] block">Floor Area</span>
                      <span className="font-medium text-[#111318]">{selectedListing.floorArea}</span>
                    </div>
                  )}
                  {selectedListing.landSize && (
                    <div className="bg-[#F8F9FA] rounded-lg px-3 py-2 border border-[#ECEEF1]">
                      <span className="text-[10px] text-[#6E7785] block">Land Size</span>
                      <span className="font-medium text-[#111318]">{selectedListing.landSize}</span>
                    </div>
                  )}
                </div>

                <p className="text-sm text-[#4E5663] leading-relaxed">
                  {selectedListing.description ||
                    'Contact our advisory team for architectural specifications and viewing times.'}
                </p>

                {selectedListing.amenities && selectedListing.amenities.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-[#111318]">Amenities</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedListing.amenities.map((a) => (
                        <span
                          key={a}
                          className="text-[11px] px-2.5 py-1 rounded-md bg-[#F3F4F6] text-[#374151]"
                        >
                          {a}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedListing.features && selectedListing.features.length > 0 && (
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-[#111318]">Key Features</h3>
                    <ul className="list-disc list-inside text-xs text-[#4E5663] space-y-0.5">
                      {selectedListing.features.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const name = selectedListing.name;
                    setSelectedListing(null);
                    setChatOpen(true);
                    setChatInput(`Tell me more about ${name} and compare similar options.`);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer"
                  style={{ color: accentColor }}
                >
                  <Bot className="w-3.5 h-3.5" />
                  <span>Ask AI Assistant about this property</span>
                </button>
              </div>

              <form
                onSubmit={(e) => submitViewingInquiry(e, selectedListing)}
                className="md:col-span-5 bg-[#F8F9FA] border border-[#E4E7EB] rounded-xl p-4 space-y-3 h-fit"
              >
                <h3 className="text-xs font-semibold text-[#111318]">Request Viewing / Inquiry</h3>

                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  className="sr-only"
                />

                {leadError && <p className="text-xs text-[#B91C1C]">{leadError}</p>}
                {leadSuccess && (
                  <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs rounded-lg p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{leadSuccess}</span>
                    </div>
                    {threadRef && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedListing(null);
                          setMessagesOpen(true);
                          refreshVisitorThread();
                        }}
                        className="text-[11px] font-semibold underline text-[#065F46] cursor-pointer"
                      >
                        Open my message thread →
                      </button>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  required
                  placeholder="Your full name"
                  value={leadName}
                  onChange={(e) => setLeadName(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                />
                <input
                  type="email"
                  required
                  placeholder="Email address"
                  value={leadEmail}
                  onChange={(e) => setLeadEmail(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                />
                <input
                  type="tel"
                  placeholder="Phone (optional)"
                  value={leadPhone}
                  onChange={(e) => setLeadPhone(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                />
                <input
                  type="date"
                  aria-label="Preferred viewing date"
                  value={leadDate}
                  onChange={(e) => setLeadDate(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                />
                <textarea
                  rows={2}
                  placeholder="Preferred time or questions..."
                  value={leadMessage}
                  onChange={(e) => setLeadMessage(e.target.value)}
                  className="w-full p-2.5 text-xs bg-white border border-[#D1D5DB] rounded-lg"
                />
                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="w-full h-9 text-xs font-medium text-white rounded-lg cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: accentColor }}
                >
                  {leadSubmitting ? 'Sending...' : 'Request Viewing'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* General Consultation Inquiry Modal */}
      {contactOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0D12]/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send inquiry"
          onClick={() => setContactOpen(false)}
        >
          <form
            onSubmit={(e) => submitViewingInquiry(e, null)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E4E7EB] rounded-2xl p-6 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#111318]">
                Contact {site.businessName}
              </h2>
              <button
                type="button"
                onClick={() => setContactOpen(false)}
                aria-label="Close contact dialog"
                className="p-1 text-[#6E7785] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {leadError && <p className="text-xs text-[#B91C1C]">{leadError}</p>}
            {leadSuccess && (
              <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs rounded-lg p-3 space-y-1.5">
                <p>{leadSuccess}</p>
                {threadRef && (
                  <button
                    type="button"
                    onClick={() => {
                      setContactOpen(false);
                      setMessagesOpen(true);
                      refreshVisitorThread();
                    }}
                    className="font-semibold underline cursor-pointer"
                  >
                    Open my message thread →
                  </button>
                )}
              </div>
            )}
            <input
              type="text"
              required
              placeholder="Your full name"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
            />
            <input
              type="email"
              required
              placeholder="Email address"
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
            />
            <input
              type="tel"
              placeholder="Phone (optional)"
              value={leadPhone}
              onChange={(e) => setLeadPhone(e.target.value)}
              className="w-full h-9 px-3 text-xs border border-[#D1D5DB] rounded-lg"
            />
            <textarea
              rows={3}
              placeholder="Tell us what kind of property or investment you are looking for..."
              value={leadMessage}
              onChange={(e) => setLeadMessage(e.target.value)}
              className="w-full p-2.5 text-xs border border-[#D1D5DB] rounded-lg"
            />
            <button
              type="submit"
              disabled={leadSubmitting}
              className="w-full h-9 text-xs font-medium text-white rounded-lg cursor-pointer"
              style={{ backgroundColor: brandColor }}
            >
              {leadSubmitting ? 'Sending...' : 'Send Inquiry'}
            </button>
          </form>
        </div>
      )}

      {/* Two-Way Visitor Messages Drawer */}
      {messagesOpen && threadRef && (
        <div
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[60] w-[calc(100vw-2rem)] sm:w-[390px] h-[520px] max-h-[82dvh] bg-white border border-[#E4E7EB] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-panel-in"
          role="dialog"
          aria-modal="true"
          aria-label="My Messages"
        >
          <div
            className="px-4 py-3.5 text-white flex items-center justify-between gap-2 shrink-0"
            style={{ backgroundColor: brandColor }}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">Messages with {site.businessName}</p>
              <p className="text-[11px] text-white/75 truncate">
                {threadRef.propertyName} · Status: {threadStatus}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={refreshVisitorThread}
                aria-label="Refresh messages"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setMessagesOpen(false)}
                aria-label="Close messages"
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FA]">
            {threadMessages.length === 0 ? (
              <p className="text-xs text-[#6E7785] text-center py-8">
                Your inquiry has been received. Any reply from the property team will appear here.
              </p>
            ) : (
              threadMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.senderRole === 'visitor' ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[10px] text-[#6E7785] mb-1 px-1">
                    {msg.senderRole === 'visitor' ? 'You' : `${msg.senderName} (Agency)`}
                  </span>
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.senderRole === 'visitor'
                        ? 'text-white'
                        : 'bg-white text-[#111318] border border-[#E4E7EB] shadow-xs'
                    }`}
                    style={msg.senderRole === 'visitor' ? { backgroundColor: brandColor } : undefined}
                  >
                    {msg.body}
                  </div>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {threadError && (
            <p className="px-3 py-1.5 text-[11px] text-[#B91C1C] bg-[#FEF2F2] border-t border-[#FECACA]">
              {threadError}
            </p>
          )}

          <form onSubmit={handleVisitorReply} className="p-3 border-t border-[#E4E7EB] bg-white flex items-center gap-2 shrink-0">
            <input
              type="text"
              aria-label="Reply to property team"
              value={threadReplyInput}
              onChange={(e) => setThreadReplyInput(e.target.value)}
              placeholder="Write a follow-up message..."
              className="flex-1 h-9 px-3 text-xs bg-[#F8F9FA] border border-[#D1D5DB] rounded-lg focus:outline-none focus:bg-white focus:border-[#111318]"
            />
            <button
              type="submit"
              disabled={threadBusy || !threadReplyInput.trim()}
              aria-label="Send reply"
              className="h-9 w-9 inline-flex items-center justify-center text-white rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* AI Sales Assistant Drawer */}
      {chatOpen && (
        <div
          className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[60] w-[calc(100vw-2rem)] sm:w-[390px] h-[540px] max-h-[82dvh] bg-white border border-[#E4E7EB] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-panel-in"
          role="dialog"
          aria-modal="true"
          aria-label="AI Sales Assistant"
        >
          <div
            className="px-4 py-3.5 text-white flex items-center justify-between gap-2 shrink-0"
            style={{ backgroundColor: brandColor }}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {site.widget?.botName || `${site.businessName} AI Assistant`}
              </p>
              <p className="text-[11px] text-white/75 truncate">
                Live property search, comparisons &amp; viewings
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              aria-label="Minimize AI Sales Assistant"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F8F9FA]">
            {chatMessages.map((msg) => (
              <div key={msg.id} className={`flex flex-col ${msg.role === 'visitor' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'visitor'
                      ? 'text-white'
                      : 'bg-white text-[#111318] border border-[#E4E7EB]'
                  }`}
                  style={msg.role === 'visitor' ? { backgroundColor: brandColor } : undefined}
                >
                  {msg.content}

                  {msg.matchedIds && msg.matchedIds.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 border-t border-black/10 pt-2">
                      {msg.matchedIds.map((pid) => {
                        const listing = site.publicListings.find((p) => p.id === pid);
                        if (!listing) return null;
                        return (
                          <button
                            key={listing.id}
                            type="button"
                            onClick={() => {
                              setChatOpen(false);
                              setGalleryIdx(0);
                              setSelectedListing(listing);
                            }}
                            className="w-full text-left p-2 rounded-lg bg-[#F8F9FA] border border-[#E4E7EB] hover:border-[#111318] flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#111318] truncate">{listing.name}</p>
                              <p className="text-[10px] text-[#6E7785] truncate">{listing.address}</p>
                            </div>
                            <span className="font-mono font-semibold text-[#0F766E] tabular-nums shrink-0">
                              {formatCurrency(listing.price, site.currency)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {msg.suggestLeadCapture && (
                    <button
                      type="button"
                      onClick={() => {
                        setChatOpen(false);
                        setContactOpen(true);
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium border border-[#D1D5DB] bg-white rounded-lg text-[#111318] hover:bg-[#F8F9FA] cursor-pointer"
                    >
                      <Calendar className="w-3 h-3" />
                      <span>Book a viewing</span>
                    </button>
                  )}
                </div>
              </div>
            ))}

            {chatBusy && (
              <div className="text-xs text-[#6E7785] bg-white border border-[#E4E7EB] rounded-xl px-3 py-2 w-fit">
                Searching available listings...
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="p-3 border-t border-[#E4E7EB] bg-white flex items-center gap-2 shrink-0">
            <input
              type="text"
              aria-label="Ask AI Sales Assistant"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about price, bedrooms, or book tour..."
              className="flex-1 h-9 px-3 text-xs bg-[#F8F9FA] border border-[#D1D5DB] rounded-lg focus:outline-none focus:bg-white focus:border-[#111318]"
            />
            <button
              type="submit"
              disabled={chatBusy || !chatInput.trim()}
              aria-label="Send message"
              className="h-9 w-9 inline-flex items-center justify-center text-white rounded-lg disabled:opacity-40 cursor-pointer shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
