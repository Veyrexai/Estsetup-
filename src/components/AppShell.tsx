import React, { useState } from 'react';
import {
  BarChart3,
  Bot,
  Building2,
  Cloud,
  Code2,
  ExternalLink,
  Home,
  Layers,
  LayoutGrid,
  LogIn,
  Menu,
  MessageCircle,
  MessageSquare,
  Plus,
  Receipt,
  Settings,
  Shield,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, WorkspaceMode } from '../types/domain';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenLanding: () => void;
  workspaceMode: WorkspaceMode;
  businessName: string;
  ownerName: string;
  userEmail: string | null;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
  onSignIn: () => void;
  children: React.ReactNode;
}

const PLATFORM_NAV: Array<{ id: AppRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'home', label: 'Overview', icon: Home },
  { id: 'chatbots', label: 'My Chatbots', icon: LayoutGrid },
  { id: 'bot', label: 'Chatbot Builder', icon: Bot },
  { id: 'conversations', label: 'Conversations', icon: MessageCircle },
  { id: 'leads', label: 'Leads', icon: UserPlus },
  { id: 'install', label: 'Installation', icon: Code2 },
  { id: 'profile', label: 'Settings', icon: Settings },
];

const OPERATIONS_NAV: Array<{ id: AppRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'portfolio', label: 'Portfolio', icon: Building2 },
  { id: 'chat', label: 'AI Manager', icon: MessageSquare },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'admin', label: 'Admin', icon: Shield },
];

const ALL_SECONDARY_MOBILE: Array<{ id: AppRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'bot', label: 'Chatbot Builder', icon: Bot },
  { id: 'conversations', label: 'Conversations', icon: MessageCircle },
  { id: 'leads', label: 'Leads', icon: UserPlus },
  { id: 'install', label: 'Installation', icon: Code2 },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'profile', label: 'Settings', icon: Settings },
  { id: 'admin', label: 'Admin', icon: Shield },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'Overview',
  chatbots: 'My Chatbots',
  bot: 'Chatbot Builder',
  conversations: 'Conversations',
  leads: 'Leads',
  install: 'Installation',
  profile: 'Settings',
  portfolio: 'Portfolio',
  chat: 'AI Manager',
  transactions: 'Transactions',
  analytics: 'Analytics',
  team: 'Team',
  admin: 'Admin Console',
};

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  onOpenLanding,
  workspaceMode,
  businessName,
  ownerName,
  userEmail,
  onPrimaryAction,
  primaryActionLabel,
  onSignIn,
  children,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const navigateAndClose = (next: AppRoute) => {
    setMoreOpen(false);
    onNavigate(next);
  };

  return (
    <div className="min-h-dvh bg-[#F8F9FA] text-[#111318] flex">
      {/* Desktop Linear/Stripe-Inspired Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#E4E7EB] z-30">
        <div className="h-14 px-5 flex items-center justify-between border-b border-[#E4E7EB]">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2 font-display text-[15px] font-bold tracking-tight text-[#111318] whitespace-nowrap cursor-pointer"
          >
            <span className="w-5 h-5 rounded-md bg-[#111318] text-white inline-flex items-center justify-center text-[11px] font-bold">
              E
            </span>
            <span>ESTSETUP</span>
          </button>
          <button
            type="button"
            onClick={onOpenLanding}
            title="View public site (estsetup.com)"
            aria-label="Open public landing page"
            className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-md hover:bg-[#F3F4F6] transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-5" aria-label="Main navigation">
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#86909C]">
              Platform
            </div>
            {PLATFORM_NAV.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111318] text-white'
                      : 'text-[#4E5663] hover:bg-[#F3F4F6] hover:text-[#111318]'
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[1.75] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-0.5 pt-3 border-t border-[#F1F3F5]">
            <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#86909C]">
              Real Estate
            </div>
            {OPERATIONS_NAV.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111318] text-white'
                      : 'text-[#4E5663] hover:bg-[#F3F4F6] hover:text-[#111318]'
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[1.75] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Workspace Mode & Account Footer */}
        <div className="p-3.5 border-t border-[#E4E7EB] space-y-2.5 bg-[#FAFAFB]">
          <div className="text-xs text-[#6E7785] space-y-0.5 px-1">
            <div className="flex items-center gap-1.5 text-[#111318] font-medium truncate">
              {workspaceMode === 'cloud' ? (
                <Cloud className="w-3.5 h-3.5 text-[#0F766E] shrink-0" aria-hidden="true" />
              ) : (
                <Layers className="w-3.5 h-3.5 text-[#6E7785] shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{businessName}</span>
            </div>
            <p className="text-[11px] text-[#6E7785] pl-5">
              {workspaceMode === 'cloud' ? 'Cloud workspace · Synced' : 'Demo workspace · Local'}
            </p>
          </div>

          {workspaceMode === 'demo' ? (
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] bg-white rounded-lg hover:bg-[#F3F4F6] transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[#F3F4F6] transition-colors cursor-pointer"
            >
              <div className="text-xs font-medium text-[#111318] truncate">{ownerName}</div>
              <div className="text-[11px] text-[#6E7785] truncate">{userEmail}</div>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-md border-b border-[#E4E7EB] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden font-display text-sm font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0">
              ESTSETUP
            </span>
            <span className="lg:hidden text-[#CBD2DB]" aria-hidden="true">
              /
            </span>
            <h1 className="font-display text-sm lg:text-[15px] font-semibold text-[#111318] truncate whitespace-nowrap">
              {ROUTE_TITLES[route]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 min-h-[34px] text-xs font-medium bg-[#111318] text-white rounded-lg hover:bg-[#262B35] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-5 lg:py-7 ${
            route === 'chat' ? 'pb-24 lg:pb-6 flex flex-col' : 'pb-28 lg:pb-12'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Responsive Mobile Floating Bottom Action Bar */}
      <div className="lg:hidden fixed inset-x-3 bottom-safe-dock z-30 pointer-events-none flex justify-center">
        <nav
          className="pointer-events-auto w-full max-w-md glass-dock rounded-2xl px-2 py-1.5 grid grid-cols-5 items-center"
          aria-label="Mobile navigation"
        >
          <button
            type="button"
            onClick={() => navigateAndClose('home')}
            aria-current={route === 'home' ? 'page' : undefined}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              route === 'home' ? 'text-[#111318] bg-[#111318]/[0.06]' : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Home className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Overview</span>
          </button>

          <button
            type="button"
            onClick={() => navigateAndClose('chatbots')}
            aria-current={route === 'chatbots' ? 'page' : undefined}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              route === 'chatbots' ? 'text-[#111318] bg-[#111318]/[0.06]' : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <LayoutGrid className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Chatbots</span>
          </button>

          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => navigateAndClose('chat')}
              aria-current={route === 'chat' ? 'page' : undefined}
              aria-label="Open AI Manager"
              className={`w-11 h-11 -my-1 rounded-xl flex items-center justify-center transition-all shadow-sm cursor-pointer ${
                route === 'chat'
                  ? 'bg-[#111318] text-white ring-4 ring-[#111318]/10'
                  : 'bg-[#1F242D] text-white hover:bg-[#111318]'
              }`}
            >
              <MessageSquare className="w-5 h-5 stroke-[1.9]" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigateAndClose('portfolio')}
            aria-current={route === 'portfolio' ? 'page' : undefined}
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              route === 'portfolio' ? 'text-[#111318] bg-[#111318]/[0.06]' : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Building2 className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">Portfolio</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            aria-label="More workspace sections"
            className={`min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
              ALL_SECONDARY_MOBILE.some((s) => s.id === route)
                ? 'text-[#111318] bg-[#111318]/[0.06]'
                : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Menu className="w-[18px] h-[18px] stroke-[1.9]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">More</span>
          </button>
        </nav>
      </div>

      {/* Mobile Secondary Navigation Sheet (Solid high-contrast background) */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0B0D12]/45 backdrop-blur-xs flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="More sections"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full bg-white border-t border-[#E4E7EB] rounded-t-2xl p-5 space-y-4 animate-panel-in pb-safe max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#111318]">All sections</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-[#6E7785] hover:text-[#111318]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {ALL_SECONDARY_MOBILE.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateAndClose(item.id)}
                    className={`flex items-center gap-2.5 p-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#111318] text-white border-[#111318]'
                        : 'bg-[#F8F9FA] text-[#111318] border-[#E4E7EB] hover:bg-[#F1F3F5]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
            {workspaceMode === 'demo' && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSignIn();
                }}
                className="w-full py-2.5 text-xs font-medium bg-[#111318] text-white rounded-xl"
              >
                Sign in with Google
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenLanding();
              }}
              className="w-full py-2.5 text-xs font-medium border border-[#D5DAE2] bg-white rounded-xl text-[#4E5663]"
            >
              View public site (estsetup.com)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
