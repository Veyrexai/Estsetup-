import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  Building2,
  Calendar,
  ChevronDown,
  Cloud,
  Code2,
  Compass,
  ExternalLink,
  Globe,
  HeartPulse,
  Home,
  Inbox,
  Layers,
  LayoutGrid,
  LogIn,
  Menu,
  MessageCircle,
  MessageSquare,
  Plus,
  Receipt,
  Search,
  Settings,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, AuditLog, CurrencyCode, Lead, Property, WorkspaceMode } from '../types/domain';
import { formatCompactCurrency, formatRelativeDate } from '../lib/businessLogic';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenLanding: () => void;
  onOpenPropertySite?: () => void;
  onOpenCareGuide?: () => void;
  careBadgeCount?: number;
  workspaceMode: WorkspaceMode;
  businessName: string;
  ownerName: string;
  userEmail: string | null;
  currency?: CurrencyCode;
  properties?: Property[];
  leads?: Lead[];
  auditLogs?: AuditLog[];
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onSignIn: () => void;
  hideMobileDock?: boolean;
  children: React.ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.FC<{ className?: string }>;
  description?: string;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'home', label: 'Overview', icon: Home },
  { id: 'portfolio', label: 'Properties', icon: Building2 },
  { id: 'consultations', label: 'Appointments', icon: Calendar },
  { id: 'inbox', label: 'Messages', icon: Inbox },
];

const MORE_NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Operations & AI',
    items: [
      { id: 'leads', label: 'Leads', icon: UserPlus, description: 'Buyer pipeline & inquiries' },
      { id: 'transactions', label: 'Sales', icon: Receipt, description: 'Closed deals & deposits' },
      { id: 'chat', label: 'AI Assistant', icon: MessageSquare, description: 'AI workspace commands' },
      { id: 'health', label: 'Business Health', icon: HeartPulse, description: 'Automated portfolio audit' },
    ],
  },
  {
    title: 'Website & Channels',
    items: [
      { id: 'website', label: 'Website Builder', icon: Globe, description: 'Storefront theme editor' },
      { id: 'conversations', label: 'Bot Transcripts', icon: MessageCircle, description: 'Visitor AI chat logs' },
      { id: 'chatbots', label: 'Website Chatbots', icon: LayoutGrid, description: 'Deployed sales bots' },
      { id: 'bot', label: 'Chatbot Builder', icon: Bot, description: 'Prompt, FAQs & tone' },
      { id: 'install', label: 'Embed Script', icon: Code2, description: 'Install on any domain' },
    ],
  },
  {
    title: 'Organization',
    items: [
      { id: 'analytics', label: 'Analytics', icon: BarChart3, description: 'Revenue & conversion stats' },
      { id: 'team', label: 'Team', icon: Users, description: 'Members & permissions' },
      { id: 'profile', label: 'Settings', icon: Settings, description: 'Workspace & exports' },
      { id: 'admin', label: 'Admin', icon: Shield, description: 'Customer success console' },
    ],
  },
];

const ALL_NAV_ITEMS: NavItem[] = [...PRIMARY_NAV, ...MORE_NAV_GROUPS.flatMap((g) => g.items)];

const ALL_SECONDARY_MOBILE: AppRoute[] = [
  'consultations',
  'leads',
  'conversations',
  'transactions',
  'analytics',
  'website',
  'chatbots',
  'bot',
  'install',
  'health',
  'team',
  'profile',
  'admin',
];

const ROUTE_META: Record<AppRoute, { title: string; group: string }> = {
  home: { title: 'Overview', group: 'Workspace' },
  health: { title: 'Business Health', group: 'Operations' },
  consultations: { title: 'Appointments', group: 'Workspace' },
  portfolio: { title: 'Properties', group: 'Workspace' },
  website: { title: 'Website Builder', group: 'Channels' },
  inbox: { title: 'Messages', group: 'Workspace' },
  leads: { title: 'Leads', group: 'Operations' },
  conversations: { title: 'Bot Transcripts', group: 'Channels' },
  transactions: { title: 'Sales', group: 'Operations' },
  chat: { title: 'AI Assistant', group: 'Operations' },
  analytics: { title: 'Analytics', group: 'Organization' },
  profile: { title: 'Settings', group: 'Organization' },
  chatbots: { title: 'Website Chatbots', group: 'Channels' },
  bot: { title: 'Chatbot Builder', group: 'Channels' },
  install: { title: 'Embed Script', group: 'Channels' },
  team: { title: 'Team', group: 'Organization' },
  admin: { title: 'Admin Console', group: 'Organization' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ES';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  onOpenLanding,
  onOpenPropertySite,
  onOpenCareGuide,
  careBadgeCount = 0,
  workspaceMode,
  businessName,
  ownerName,
  userEmail,
  currency = 'USD',
  properties = [],
  leads = [],
  auditLogs = [],
  onPrimaryAction,
  primaryActionLabel,
  onSignIn,
  hideMobileDock = false,
  children,
}) => {
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isMoreRouteActive = !PRIMARY_NAV.some((item) => item.id === route);

  const navigateClean = (next: AppRoute) => {
    setMoreMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setSearchOpen(false);
    setMobileDrawerOpen(false);
    onNavigate(next);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  // Global keyboard shortcuts (Cmd/Ctrl+K for search, Esc to close popovers)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setMoreMenuOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setSearchOpen(false);
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    } else {
      setSearchQuery('');
    }
  }, [searchOpen]);

  // Outside click closes dropdowns
  useEffect(() => {
    if (!moreMenuOpen && !notifOpen && !profileOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreMenuOpen && moreRef.current && !moreRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
      if (notifOpen && notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileOpen && profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [moreMenuOpen, notifOpen, profileOpen]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedRoutes = ALL_NAV_ITEMS.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        (item.description && item.description.toLowerCase().includes(q))
    ).slice(0, q ? 6 : 6);

    const matchedProps = q
      ? properties
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.address.toLowerCase().includes(q) ||
              p.propertyType.toLowerCase().includes(q)
          )
          .slice(0, 5)
      : properties.slice(0, 3);

    const matchedLeads = q
      ? leads
          .filter(
            (l) =>
              l.name.toLowerCase().includes(q) ||
              l.email.toLowerCase().includes(q) ||
              l.propertyName.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];

    return { matchedRoutes, matchedProps, matchedLeads };
  }, [searchQuery, properties, leads]);

  const initials = getInitials(ownerName || businessName);
  const currentMeta = ROUTE_META[route];
  const showHeaderAction =
    !['portfolio', 'leads', 'transactions', 'chatbots', 'team', 'inbox', 'website'].includes(route);

  const isChatRoute = route === 'chat';

  return (
    <div
      className={`${
        isChatRoute
          ? 'h-dvh overflow-hidden flex flex-col'
          : 'min-h-dvh'
      } est-ambient-bg text-[#141413] p-0 sm:p-4 lg:p-6`}
    >
      {/* Spacious Centered Frosted-Glass Master Workspace */}
      <div
        className={`mx-auto w-full max-w-[1440px] ${
          isChatRoute
            ? 'flex-1 min-h-0 overflow-hidden'
            : 'min-h-[calc(100dvh-0rem)] sm:min-h-[calc(100dvh-2rem)] lg:min-h-[calc(100dvh-3rem)]'
        } glass-shell rounded-none sm:rounded-[28px] flex flex-col`}
      >
        {/* Top Horizontal Glass Navigation Bar */}
        <header
          className={`${
            isChatRoute ? 'relative shrink-0' : 'sticky top-0 sm:top-4'
          } z-30 px-3 sm:px-6 lg:px-8 pt-[max(0.625rem,env(safe-area-inset-top))] sm:pt-5 pb-2.5 sm:pb-3`}
        >
          <div className="glass-nav rounded-full px-3 sm:px-4 h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-4">
            {/* Left: ESTSETUP Brand */}
            <div className="flex items-center gap-2.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => navigateClean('home')}
                className="flex items-center gap-2.5 font-display text-[15px] font-bold tracking-tight text-[#141413] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 rounded-full pr-1"
              >
                <span className="w-8 h-8 rounded-full bg-[#141413] text-white inline-flex items-center justify-center text-[11px] font-bold shrink-0 shadow-xs">
                  E
                </span>
                <span className="tracking-[-0.03em]">ESTSETUP</span>
              </button>
              <span className="hidden xl:inline-block h-4 w-px bg-[#141413]/[0.1]" aria-hidden="true" />
              <span className="hidden xl:inline-block text-xs text-[#76746E] truncate max-w-[150px]">
                {businessName}
              </span>
            </div>

            {/* Center: Horizontal Pill Navigation (Desktop) */}
            <nav
              aria-label="Main navigation"
              className="hidden lg:flex items-center gap-1 p-1 rounded-full glass-pill-track"
            >
              {PRIMARY_NAV.map((item) => {
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateClean(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`px-3 xl:px-4 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 ${
                      active
                        ? 'bg-[#141413] text-white shadow-[0_2px_8px_rgba(20,20,19,0.18)]'
                        : 'text-[#52514D] hover:text-[#141413] hover:bg-white/60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              {/* More Workspace Dropdown */}
              <div className="relative" ref={moreRef}>
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen((v) => !v);
                    setNotifOpen(false);
                    setProfileOpen(false);
                  }}
                  aria-expanded={moreMenuOpen}
                  aria-haspopup="menu"
                  className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 ${
                    isMoreRouteActive
                      ? 'bg-[#141413] text-white shadow-[0_2px_8px_rgba(20,20,19,0.18)]'
                      : 'text-[#52514D] hover:text-[#141413] hover:bg-white/60'
                  }`}
                >
                  <span>{isMoreRouteActive ? currentMeta.title : 'More'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      moreMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {moreMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-3 w-[640px] glass-modal rounded-3xl p-5 grid grid-cols-3 gap-4 animate-dropdown-in z-50"
                  >
                    {MORE_NAV_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-1.5">
                        <div className="px-2.5 pb-1 text-[11px] font-medium text-[#8A6D46]">
                          {group.title}
                        </div>
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const active = route === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="menuitem"
                              onClick={() => navigateClean(item.id)}
                              className={`w-full text-left flex items-start gap-2.5 p-2 rounded-2xl transition-colors ${
                                active
                                  ? 'bg-[#141413] text-white'
                                  : 'hover:bg-[#F4F3EF] text-[#141413]'
                              }`}
                            >
                              <Icon
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  active ? 'text-white' : 'text-[#52514D]'
                                }`}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-medium flex items-center gap-1.5">
                                  <span className="truncate">{item.label}</span>
                                  {item.id === 'health' && careBadgeCount > 0 && (
                                    <span
                                      className={`text-[10px] font-mono tabular-nums px-1.5 rounded-full ${
                                        active
                                          ? 'bg-white/20 text-white'
                                          : 'bg-[#FFFBEB] text-[#92400E]'
                                      }`}
                                    >
                                      {careBadgeCount}
                                    </span>
                                  )}
                                </div>
                                {item.description && (
                                  <div
                                    className={`text-[10px] truncate ${
                                      active ? 'text-white/70' : 'text-[#76746E]'
                                    }`}
                                  >
                                    {item.description}
                                  </div>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                    <div className="col-span-3 pt-3 border-t border-[#141413]/[0.07] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          onOpenLanding();
                        }}
                        className="inline-flex items-center gap-1.5 text-xs text-[#52514D] hover:text-[#141413] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>View public ESTSETUP site</span>
                      </button>
                      {onOpenPropertySite && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            onOpenPropertySite();
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] hover:text-[#0F766E] transition-colors"
                        >
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Open live property website</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </nav>

            {/* Right: Search, Notifications, Settings & User Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search workspace"
                title="Search properties, leads, and pages (Cmd+K)"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#52514D] hover:text-[#141413] hover:bg-[#141413]/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
              </button>

              {/* Notifications Popover */}
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((v) => !v);
                    setMoreMenuOpen(false);
                    setProfileOpen(false);
                  }}
                  aria-label="Open notifications"
                  aria-expanded={notifOpen}
                  className="relative w-9 h-9 rounded-full inline-flex items-center justify-center text-[#52514D] hover:text-[#141413] hover:bg-[#141413]/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {careBadgeCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#8A6D46] ring-2 ring-white"
                    />
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-3 w-80 sm:w-96 glass-modal rounded-3xl p-4 space-y-3 animate-dropdown-in z-50">
                    <div className="flex items-center justify-between px-1">
                      <span className="font-display text-sm font-semibold text-[#141413]">
                        Notifications
                      </span>
                      {careBadgeCount > 0 && (
                        <button
                          type="button"
                          onClick={() => navigateClean('health')}
                          className="text-xs font-medium text-[#8A6D46] hover:underline"
                        >
                          {careBadgeCount} open item{careBadgeCount === 1 ? '' : 's'}
                        </button>
                      )}
                    </div>

                    {careBadgeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => navigateClean('health')}
                        className="w-full text-left p-3 rounded-2xl bg-[#FAF8F3] border border-[#E7E1D3] hover:bg-[#F5F1E8] transition-colors flex items-start gap-2.5"
                      >
                        <HeartPulse className="w-4 h-4 text-[#8A6D46] shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#141413]">
                            Business Care audit items waiting
                          </div>
                          <div className="text-[11px] text-[#52514D] mt-0.5">
                            Review {careBadgeCount} actionable listing or follow-up item
                            {careBadgeCount === 1 ? '' : 's'}.
                          </div>
                        </div>
                      </button>
                    )}

                    <div className="divide-y divide-[#141413]/[0.06] max-h-60 overflow-y-auto">
                      {auditLogs.length === 0 ? (
                        <p className="py-5 text-center text-xs text-[#76746E]">
                          No recent activity yet.
                        </p>
                      ) : (
                        auditLogs.slice(0, 5).map((log) => (
                          <div key={log.id} className="py-2.5 px-1 space-y-0.5">
                            <p className="text-xs text-[#141413] leading-snug">{log.summary}</p>
                            <p className="text-[11px] text-[#76746E] tabular-nums">
                              {log.entityName} · {formatRelativeDate(log.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    {onOpenCareGuide && (
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          onOpenCareGuide();
                        }}
                        className="w-full py-2 text-xs font-medium rounded-full bg-[#141413] text-white hover:bg-[#292826] transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Business Care AI Guide</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => navigateClean('profile')}
                aria-label="Open settings"
                title="Settings & Exports"
                className={`hidden xl:inline-flex w-9 h-9 rounded-full items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#141413]/20 ${
                  route === 'profile'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#52514D] hover:text-[#141413] hover:bg-[#141413]/[0.06]'
                }`}
              >
                <Settings className="w-4 h-4" aria-hidden="true" />
              </button>

              {showHeaderAction && (
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 xl:px-3.5 rounded-full bg-[#141413] text-white text-xs font-medium hover:bg-[#292826] transition-all shadow-xs whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden xl:inline">{primaryActionLabel}</span>
                  <span className="xl:hidden">Add</span>
                </button>
              )}

              {/* User Profile Avatar / Menu */}
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((v) => !v);
                    setMoreMenuOpen(false);
                    setNotifOpen(false);
                  }}
                  aria-label="Open profile menu"
                  aria-expanded={profileOpen}
                  className="h-9 w-9 xl:w-auto xl:pl-1 xl:pr-3 rounded-full bg-white border border-[#141413]/[0.1] hover:border-[#141413]/[0.22] inline-flex items-center justify-center xl:gap-2 transition-colors shrink-0"
                >
                  <span className="w-7 h-7 rounded-full bg-[#141413] text-white text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                    {initials}
                  </span>
                  <span className="hidden xl:inline text-xs font-medium text-[#141413] max-w-[96px] truncate">
                    {ownerName.split(' ')[0] || 'Account'}
                  </span>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-3 w-64 glass-modal rounded-3xl p-4 space-y-3 animate-dropdown-in z-50">
                    <div className="space-y-0.5 px-1">
                      <div className="text-sm font-semibold text-[#141413] truncate">{ownerName}</div>
                      <div className="text-xs text-[#76746E] truncate">
                        {userEmail || businessName}
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] text-[#52514D] pt-1">
                        {workspaceMode === 'cloud' ? (
                          <>
                            <Cloud className="w-3.5 h-3.5 text-[#0F766E]" aria-hidden="true" />
                            <span>Cloud workspace · Synced</span>
                          </>
                        ) : (
                          <>
                            <Layers className="w-3.5 h-3.5 text-[#8A6D46]" aria-hidden="true" />
                            <span>Demo workspace · Local</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#141413]/[0.07] space-y-1">
                      <button
                        type="button"
                        onClick={() => navigateClean('profile')}
                        className="w-full text-left px-3 py-2 text-xs font-medium text-[#141413] rounded-xl hover:bg-[#F4F3EF] transition-colors flex items-center gap-2"
                      >
                        <Settings className="w-3.5 h-3.5 text-[#52514D]" aria-hidden="true" />
                        <span>Settings &amp; Financial Reports</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateClean('website')}
                        className="w-full text-left px-3 py-2 text-xs font-medium text-[#141413] rounded-xl hover:bg-[#F4F3EF] transition-colors flex items-center gap-2"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#52514D]" aria-hidden="true" />
                        <span>Website Builder</span>
                      </button>
                      {onOpenPropertySite && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileOpen(false);
                            onOpenPropertySite();
                          }}
                          className="w-full text-left px-3 py-2 text-xs font-medium text-[#141413] rounded-xl hover:bg-[#F4F3EF] transition-colors flex items-center gap-2"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#52514D]" aria-hidden="true" />
                          <span>Live Property Website</span>
                        </button>
                      )}
                    </div>

                    {workspaceMode === 'demo' && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onSignIn();
                        }}
                        className="w-full py-2.5 text-xs font-medium rounded-full bg-[#141413] text-white hover:bg-[#292826] transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sign in with Google</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Main Workspace Body */}
        <main
          className={`flex-1 w-full px-3.5 sm:px-6 lg:px-8 pt-1.5 sm:pt-3 ${
            isChatRoute
              ? 'min-h-0 overflow-hidden pb-2.5 sm:pb-4 lg:pb-6 flex flex-col'
              : 'pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-10'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Global Search Palette (Cmd/Ctrl+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[70] bg-[#141413]/40 backdrop-blur-[4px] flex items-start justify-center pt-[10vh] p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Search workspace"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl glass-modal rounded-3xl overflow-hidden animate-dialog-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-5 h-14 border-b border-[#141413]/[0.08]">
              <Search className="w-4 h-4 text-[#76746E] shrink-0" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search properties, buyers, or jump to a page..."
                className="flex-1 bg-transparent text-sm text-[#141413] placeholder:text-[#9A9891] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="w-7 h-7 rounded-full hover:bg-[#141413]/[0.06] inline-flex items-center justify-center text-[#76746E]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
              {searchResults.matchedProps.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-[11px] font-medium text-[#8A6D46]">Properties</div>
                  {searchResults.matchedProps.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => navigateClean('portfolio')}
                      className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-[#F4F3EF] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#141413] truncate">{p.name}</div>
                        <div className="text-xs text-[#76746E] truncate">{p.address}</div>
                      </div>
                      <span className="font-mono text-xs font-medium text-[#141413] tabular-nums shrink-0">
                        {formatCompactCurrency(p.price, currency)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {searchResults.matchedLeads.length > 0 && (
                <div>
                  <div className="px-3 pb-1.5 text-[11px] font-medium text-[#8A6D46]">Leads</div>
                  {searchResults.matchedLeads.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => navigateClean('leads')}
                      className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-[#F4F3EF] transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#141413] truncate">{l.name}</div>
                        <div className="text-xs text-[#76746E] truncate">
                          {l.propertyName || l.email}
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#76746E] shrink-0" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}

              <div>
                <div className="px-3 pb-1.5 text-[11px] font-medium text-[#8A6D46]">Navigation</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {searchResults.matchedRoutes.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateClean(item.id)}
                        className="w-full text-left px-3 py-2 rounded-2xl hover:bg-[#F4F3EF] transition-colors flex items-center gap-2.5"
                      >
                        <Icon className="w-4 h-4 text-[#52514D] shrink-0" aria-hidden="true" />
                        <span className="text-xs font-medium text-[#141413] truncate">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Frosted Bottom Dock (in-flow on chat route to prevent composer clash; hidden while typing) */}
      {!hideMobileDock && (
        <div
          className={
            isChatRoute
              ? 'lg:hidden shrink-0 px-3 pt-1 pb-[max(0.625rem,env(safe-area-inset-bottom))] flex justify-center bg-transparent z-30'
              : 'lg:hidden fixed inset-x-3 bottom-safe-dock z-30 pointer-events-none flex justify-center'
          }
        >
          <nav
            className="pointer-events-auto w-full max-w-md glass-dock rounded-full px-2 py-1.5 grid grid-cols-5 items-center"
            aria-label="Mobile navigation"
          >
          <button
            type="button"
            onClick={() => navigateClean('home')}
            aria-current={route === 'home' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
              route === 'home' ? 'bg-[#141413] text-white' : 'text-[#52514D] hover:text-[#141413]'
            }`}
          >
            <Home className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => navigateClean('portfolio')}
            aria-current={route === 'portfolio' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
              route === 'portfolio' ? 'bg-[#141413] text-white' : 'text-[#52514D] hover:text-[#141413]'
            }`}
          >
            <Building2 className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Listings</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => navigateClean('chat')}
              aria-current={route === 'chat' ? 'page' : undefined}
              aria-label="Open AI Assistant"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shadow-sm ${
                route === 'chat'
                  ? 'bg-[#8A6D46] text-white ring-4 ring-[#8A6D46]/15'
                  : 'bg-[#141413] text-white hover:bg-[#292826]'
              }`}
            >
              <MessageSquare className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigateClean('inbox')}
            aria-current={route === 'inbox' ? 'page' : undefined}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
              route === 'inbox' ? 'bg-[#141413] text-white' : 'text-[#52514D] hover:text-[#141413]'
            }`}
          >
            <Inbox className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Inbox</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-expanded={mobileDrawerOpen}
            aria-label="More workspace sections"
            className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${
              ALL_SECONDARY_MOBILE.includes(route)
                ? 'bg-[#141413] text-white'
                : 'text-[#52514D] hover:text-[#141413]'
            }`}
          >
            <Menu className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">More</span>
          </button>
        </nav>
      </div>
      )}

      {/* Mobile Secondary Navigation Sheet */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[70] bg-[#141413]/45 backdrop-blur-xs flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="All workspace sections"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="w-full bg-[#FCFBF9] border-t border-[#141413]/[0.08] rounded-t-3xl p-5 space-y-5 animate-panel-in pb-safe max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display text-sm font-semibold text-[#141413]">
                  All Workspace Sections
                </div>
                <div className="text-[11px] text-[#76746E] truncate">{businessName}</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close menu"
                className="w-8 h-8 rounded-full text-[#76746E] hover:text-[#141413] hover:bg-[#141413]/[0.06] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {MORE_NAV_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <div className="text-[11px] font-medium text-[#8A6D46]">{group.title}</div>
                <div className="grid grid-cols-2 gap-2">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = route === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateClean(item.id)}
                        className={`flex items-center justify-between gap-2 p-3 rounded-2xl text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-white text-[#141413] border-[#141413]/[0.08] hover:bg-[#F4F3EF]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="pt-2 border-t border-[#141413]/[0.08] space-y-2">
              <button
                type="button"
                onClick={() => navigateClean('consultations')}
                className="w-full py-2.5 text-xs font-medium rounded-full bg-white border border-[#141413]/[0.12] text-[#141413]"
              >
                Appointments &amp; Consultations
              </button>
              {onOpenPropertySite && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onOpenPropertySite();
                  }}
                  className="w-full py-2.5 text-xs font-medium rounded-full bg-white border border-[#141413]/[0.12] text-[#141413] inline-flex items-center justify-center gap-2"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Live Property Website</span>
                </button>
              )}
              {workspaceMode === 'demo' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    onSignIn();
                  }}
                  className="w-full py-2.5 text-xs font-medium rounded-full bg-[#141413] text-white"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
