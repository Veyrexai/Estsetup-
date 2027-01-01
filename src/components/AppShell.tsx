import React, { useState } from 'react';
import {
  BarChart3,
  Bot,
  Building2,
  Cloud,
  ExternalLink,
  Home,
  Layers,
  LogIn,
  Menu,
  MessageSquare,
  Plus,
  Receipt,
  Shield,
  User,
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

const DESKTOP_PRIMARY_NAV: Array<{ id: AppRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'portfolio', label: 'Portfolio', icon: Building2 },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: User },
];

const SECONDARY_NAV: Array<{ id: AppRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'leads', label: 'Leads', icon: UserPlus },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'bot', label: 'Website AI Bot', icon: Bot },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'admin', label: 'Admin', icon: Shield },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'Dashboard',
  portfolio: 'Portfolio',
  chat: 'AI Chat',
  profile: 'Profile',
  leads: 'Leads',
  transactions: 'Transactions',
  bot: 'Website AI Bot',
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
    <div className="min-h-dvh est-ambient-bg text-[#111318] flex">
      {/* Desktop Frosted Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 glass-nav border-r z-30">
        <div className="h-16 px-6 flex items-center justify-between border-b border-[#111318]/[0.06]">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-display text-lg font-bold tracking-tight text-[#111318] whitespace-nowrap cursor-pointer"
          >
            ESTSETUP
          </button>
          <button
            type="button"
            onClick={onOpenLanding}
            title="View public site (estsetup.com)"
            aria-label="Open public landing page"
            className="p-1.5 text-[#6E7785] hover:text-[#111318] rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-5" aria-label="Main navigation">
          <div className="space-y-1">
            {DESKTOP_PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111318] text-white shadow-sm'
                      : 'text-[#4E5663] hover:bg-white/70 hover:text-[#111318]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] stroke-[1.75] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-1 pt-3 border-t border-[#111318]/[0.06]">
            <div className="px-3 pb-1 text-[11px] font-medium text-[#86909C]">Workspace</div>
            {SECONDARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#111318] text-white shadow-sm'
                      : 'text-[#4E5663] hover:bg-white/70 hover:text-[#111318]'
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[1.75] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Workspace Mode Summary */}
        <div className="p-4 border-t border-[#111318]/[0.06] space-y-3">
          <div className="text-xs text-[#6E7785] space-y-1">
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
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-[#D1D5DB] text-[#111318] bg-white/90 rounded-xl hover:bg-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in with Google</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="w-full text-left px-2 py-1.5 rounded-xl hover:bg-white/70 transition-colors cursor-pointer"
            >
              <div className="text-xs font-medium text-[#111318] truncate">{ownerName}</div>
              <div className="text-[11px] text-[#6E7785] truncate">{userEmail}</div>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-60 min-w-0">
        <header className="sticky top-0 z-20 h-14 lg:h-16 glass-nav border-b px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0">
              ESTSETUP
            </span>
            <span className="lg:hidden text-[#CBD2DB]" aria-hidden="true">
              /
            </span>
            <h1 className="font-display text-sm lg:text-base font-semibold text-[#111318] truncate whitespace-nowrap">
              {ROUTE_TITLES[route]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] lg:min-h-[36px] text-xs font-medium bg-[#111318] text-white rounded-xl hover:bg-[#262B35] shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{primaryActionLabel}</span>
            </button>
          </div>
        </header>

        <main
          className={`flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-5 lg:py-6 ${
            route === 'chat' ? 'pb-24 lg:pb-6 flex flex-col' : 'pb-28 lg:pb-10'
          }`}
        >
          {children}
        </main>
      </div>

      {/* Apple-Inspired Floating Translucent Glass Bottom Action Bar (Mobile) */}
      <div className="lg:hidden fixed inset-x-3 bottom-safe-dock z-30 pointer-events-none flex justify-center">
        <nav
          className="pointer-events-auto w-full max-w-md glass-dock rounded-[26px] px-2 py-1.5 grid grid-cols-5 items-center"
          aria-label="Mobile navigation"
        >
          {/* Home */}
          <button
            type="button"
            onClick={() => navigateAndClose('home')}
            aria-current={route === 'home' ? 'page' : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all cursor-pointer ${
              route === 'home'
                ? 'text-[#111318] bg-[#111318]/[0.06]'
                : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Home
              className={`w-[19px] h-[19px] ${route === 'home' ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
              aria-hidden="true"
            />
            <span className="text-[10px] font-medium tracking-tight">Home</span>
          </button>

          {/* Portfolio */}
          <button
            type="button"
            onClick={() => navigateAndClose('portfolio')}
            aria-current={route === 'portfolio' ? 'page' : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all cursor-pointer ${
              route === 'portfolio'
                ? 'text-[#111318] bg-[#111318]/[0.06]'
                : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Building2
              className={`w-[19px] h-[19px] ${route === 'portfolio' ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
              aria-hidden="true"
            />
            <span className="text-[10px] font-medium tracking-tight">Portfolio</span>
          </button>

          {/* Prominent Center AI Chat Button */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => navigateAndClose('chat')}
              aria-current={route === 'chat' ? 'page' : undefined}
              aria-label="Open AI Chat"
              className={`w-12 h-12 -my-1 rounded-[18px] flex items-center justify-center transition-all shadow-md cursor-pointer ${
                route === 'chat'
                  ? 'bg-[#111318] text-white scale-[1.03] ring-4 ring-[#111318]/10'
                  : 'bg-[#1F242D] text-white hover:bg-[#111318]'
              }`}
            >
              <MessageSquare className="w-5 h-5 stroke-[2]" aria-hidden="true" />
            </button>
          </div>

          {/* Profile */}
          <button
            type="button"
            onClick={() => navigateAndClose('profile')}
            aria-current={route === 'profile' ? 'page' : undefined}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all cursor-pointer ${
              route === 'profile'
                ? 'text-[#111318] bg-[#111318]/[0.06]'
                : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <User
              className={`w-[19px] h-[19px] ${route === 'profile' ? 'stroke-[2.25]' : 'stroke-[1.75]'}`}
              aria-hidden="true"
            />
            <span className="text-[10px] font-medium tracking-tight">Profile</span>
          </button>

          {/* More */}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            aria-label="More workspace sections"
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all cursor-pointer ${
              SECONDARY_NAV.some((s) => s.id === route)
                ? 'text-[#111318] bg-[#111318]/[0.06]'
                : 'text-[#6E7785] hover:text-[#111318]'
            }`}
          >
            <Menu className="w-[19px] h-[19px] stroke-[1.75]" aria-hidden="true" />
            <span className="text-[10px] font-medium tracking-tight">More</span>
          </button>
        </nav>
      </div>

      {/* Mobile Secondary Navigation Sheet */}
      {moreOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#0B0D12]/40 backdrop-blur-xs flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="More sections"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full bg-white/95 backdrop-blur-xl rounded-t-3xl p-5 space-y-4 animate-panel-in pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#111318]">Workspace</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-[#6E7785]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {SECONDARY_NAV.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateAndClose(item.id)}
                    className={`flex items-center gap-2.5 p-3.5 rounded-2xl text-xs font-medium border cursor-pointer transition-all ${
                      active
                        ? 'bg-[#111318] text-white border-[#111318]'
                        : 'bg-[#F5F6F8] text-[#111318] border-[#E4E7EB] hover:bg-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenLanding();
              }}
              className="w-full py-3 text-xs font-medium border border-[#D5DAE2] bg-white rounded-2xl text-[#4E5663]"
            >
              View public landing page (estsetup.com)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
