import { useEffect, useState } from 'react';
import type { AppRoute, SurfaceMode } from './types/domain';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { ChatbotsListView } from './components/ChatbotsListView';
import { PortfolioView } from './components/PortfolioView';
import { ChatView } from './components/ChatView';
import { ProfileView } from './components/ProfileView';
import { ConversationsView } from './components/ConversationsView';
import { InboxView } from './components/InboxView';
import { LeadsView } from './components/LeadsView';
import { InstallationWizardView } from './components/InstallationWizardView';
import { TransactionsView } from './components/TransactionsView';
import { WebsiteBotView } from './components/WebsiteBotView';
import { AnalyticsView } from './components/AnalyticsView';
import { TeamView } from './components/TeamView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { PropertyWebsiteView } from './components/PropertyWebsiteView';
import { BusinessHealthView } from './components/BusinessHealthView';
import { ConsultationsView } from './components/ConsultationsView';
import { AiConsultationPanel } from './components/AiConsultationPanel';
import { PublicPropertySite } from './components/PublicPropertySite';
import { LandingPage } from './components/LandingPage';
import { PublicWidgetApp } from './components/PublicWidgetApp';
import { useWorkspace } from './hooks/useWorkspace';

interface DetectedLocation {
  surface: SurfaceMode;
  widgetId: string;
  siteSlug: string;
  hostLookup?: string;
  initialRoute: AppRoute;
}

const RESERVED_ESTSETUP_SUBDOMAINS = new Set(['www', 'app', 'widget', 'api']);

function isPlatformHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'estsetup.com' ||
    host === 'www.estsetup.com' ||
    host === 'app.estsetup.com' ||
    host === 'widget.estsetup.com' ||
    host.endsWith('.run.app') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.vercel.app')
  );
}

function detectInitialLocation(): DetectedLocation {
  if (typeof window === 'undefined') {
    return { surface: 'workspace', widgetId: 'est_mercer_demo01', siteSlug: 'mercer-real-estate', initialRoute: 'home' };
  }

  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname;

  // Path-based public branded property website (/site/:slug)
  const siteMatch = path.match(/^\/site\/([a-z0-9-]{3,60})\/?$/i);
  if (siteMatch) {
    return {
      surface: 'site',
      widgetId: 'est_mercer_demo01',
      siteSlug: siteMatch[1].toLowerCase(),
      initialRoute: 'home',
    };
  }

  // Subdomain-based branded property site (<slug>.estsetup.com)
  if (host.endsWith('.estsetup.com')) {
    const sub = host.slice(0, -'.estsetup.com'.length);
    if (sub && !RESERVED_ESTSETUP_SUBDOMAINS.has(sub) && /^[a-z0-9-]{3,60}$/.test(sub)) {
      return {
        surface: 'site',
        widgetId: 'est_mercer_demo01',
        siteSlug: sub,
        initialRoute: 'home',
      };
    }
  }

  // Path-based public widget route (also used by widget.estsetup.com/widget/:id)
  const widgetMatch = path.match(/^\/widget\/([a-zA-Z0-9_-]{6,64})\/?$/);
  if (widgetMatch) {
    return { surface: 'widget', widgetId: widgetMatch[1], siteSlug: 'mercer-real-estate', initialRoute: 'home' };
  }

  if (host === 'widget.estsetup.com') {
    const first = path.replace(/^\/+|\/+$/g, '');
    return {
      surface: 'widget',
      widgetId: /^[a-zA-Z0-9_-]{6,64}$/.test(first) ? first : 'est_mercer_demo01',
      siteSlug: 'mercer-real-estate',
      initialRoute: 'home',
    };
  }

  if (path === '/landing' || host === 'estsetup.com') {
    return { surface: 'landing', widgetId: 'est_mercer_demo01', siteSlug: 'mercer-real-estate', initialRoute: 'home' };
  }

  if (path === '/admin') {
    return { surface: 'workspace', widgetId: 'est_mercer_demo01', siteSlug: 'mercer-real-estate', initialRoute: 'admin' };
  }

  return {
    surface: 'workspace',
    widgetId: 'est_mercer_demo01',
    siteSlug: 'mercer-real-estate',
    hostLookup: !isPlatformHost(host) ? host : undefined,
    initialRoute: 'home',
  };
}

function EstsetupWorkspace({
  initialRoute,
  onOpenLanding,
  onOpenSite,
}: {
  initialRoute: AppRoute;
  onOpenLanding: () => void;
  onOpenSite: (slug: string) => void;
}) {
  const [route, setRoute] = useState<AppRoute>(initialRoute);
  const [addPropertySignal, setAddPropertySignal] = useState(0);
  const [addBotSignal, setAddBotSignal] = useState(0);
  const [addLeadSignal, setAddLeadSignal] = useState(0);
  const [addTxSignal, setAddTxSignal] = useState(0);
  const [inviteMemberSignal, setInviteMemberSignal] = useState(0);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [careGuideOpen, setCareGuideOpen] = useState(false);
  const [careGuidePrompt, setCareGuidePrompt] = useState<string | null>(null);
  const [chatComposerFocused, setChatComposerFocused] = useState(false);

  const ws = useWorkspace();
  const activeSiteSlug = ws.organization.propertyWebsite?.slug || 'mercer-real-estate';

  const openCareGuide = (initialPrompt?: string) => {
    setCareGuidePrompt(initialPrompt || null);
    setCareGuideOpen(true);
  };

  const handlePrimaryAction = () => {
    if (route === 'portfolio' || route === 'home') {
      setRoute('portfolio');
      setAddPropertySignal((n) => n + 1);
    } else if (route === 'health') {
      setRoute('consultations');
    } else if (route === 'consultations') {
      const el = document.getElementById('supp-title');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      } else {
        openCareGuide();
      }
    } else if (route === 'website') {
      onOpenSite(activeSiteSlug);
    } else if (route === 'chatbots') {
      setAddBotSignal((n) => n + 1);
    } else if (route === 'bot') {
      setRoute('install');
    } else if (route === 'install') {
      setRoute('chatbots');
      setAddBotSignal((n) => n + 1);
    } else if (route === 'conversations') {
      void ws.syncWidgetLeads();
    } else if (route === 'leads') {
      setAddLeadSignal((n) => n + 1);
    } else if (route === 'transactions') {
      setAddTxSignal((n) => n + 1);
    } else if (route === 'team') {
      setInviteMemberSignal((n) => n + 1);
    } else if (route === 'chat') {
      setRoute('portfolio');
      setAddPropertySignal((n) => n + 1);
    } else {
      setRoute('portfolio');
      setAddPropertySignal((n) => n + 1);
    }
  };

  const primaryActionLabel =
    route === 'portfolio' || route === 'chat' || route === 'home'
      ? 'Add property'
      : route === 'health'
        ? 'Book call'
        : route === 'consultations'
          ? 'New request'
          : route === 'website'
            ? 'Open live site'
            : route === 'chatbots' || route === 'install'
              ? 'New chatbot'
              : route === 'bot'
                ? 'Embed Script'
                : route === 'conversations'
                  ? 'Sync chats'
                  : route === 'leads'
                    ? 'Add lead'
                    : route === 'transactions'
                      ? 'Record sale'
                      : route === 'team'
                        ? 'Invite member'
                        : 'Add property';

  const handleQuickPrompt = (prompt: string) => {
    setPendingChatPrompt(prompt);
    setRoute('chat');
  };

  return (
    <AppShell
      route={route}
      onNavigate={setRoute}
      onOpenLanding={onOpenLanding}
      onOpenPropertySite={() => onOpenSite(activeSiteSlug)}
      onOpenCareGuide={() => openCareGuide()}
      careBadgeCount={ws.businessHealthReport.counts.totalOpen}
      workspaceMode={ws.workspaceMode}
      businessName={ws.organization.businessName}
      ownerName={ws.organization.ownerName}
      userEmail={ws.firebaseUser?.email ?? null}
      currency={ws.organization.currency}
      properties={ws.properties}
      leads={ws.leads}
      auditLogs={ws.auditLogs}
      onPrimaryAction={handlePrimaryAction}
      primaryActionLabel={primaryActionLabel}
      onSignIn={ws.signIn}
      hideMobileDock={route === 'chat' && chatComposerFocused}
    >
      <ErrorBoundary onReportError={ws.reportAppError}>
      {ws.error && (
        <div
          role="alert"
          className="mb-6 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs rounded-xl px-4 py-3"
        >
          {ws.error}
        </div>
      )}

      {route === 'home' && (
        <HomeView
          organization={ws.organization}
          properties={ws.properties}
          leads={ws.leads}
          transactions={ws.transactions}
          websiteBots={ws.websiteBots}
          visitorConversations={ws.visitorConversations}
          usage={ws.usage}
          auditLogs={ws.auditLogs}
          businessHealthReport={ws.businessHealthReport}
          workspaceMode={ws.workspaceMode}
          loading={ws.loading}
          onNavigate={setRoute}
          onQuickPrompt={handleQuickPrompt}
          onLoadSampleData={ws.loadSampleDataIntoCloud}
          onOpenPropertySite={() => onOpenSite(activeSiteSlug)}
          onOpenCareGuide={openCareGuide}
        />
      )}

      {route === 'health' && (
        <BusinessHealthView
          organization={ws.organization}
          report={ws.businessHealthReport}
          onNavigate={setRoute}
          onResolveIssue={ws.resolveHealthIssue}
          onReopenIssue={ws.reopenHealthIssue}
          onToggleOnboardingStep={ws.toggleOnboardingStep}
          onSaveCarePreferences={ws.saveCarePreferences}
          onOpenAiGuide={openCareGuide}
          onRequestSupportForIssue={async (issue) => {
            await ws.requestSupportCase({
              category:
                issue.category === 'application_errors'
                  ? 'Repeated Technical Failures'
                  : issue.category === 'incomplete_onboarding'
                    ? 'Incomplete Onboarding'
                    : 'Unresolved Portfolio Alert',
              severity: issue.severity,
              title: issue.title,
              supportingEvidence: issue.evidenceItems,
              recommendedNextAction: issue.recommendedAction,
              linkedIssueId: issue.id,
            });
          }}
        />
      )}

      {route === 'consultations' && (
        <ConsultationsView
          organization={ws.organization}
          consultations={ws.consultations}
          supportCases={ws.supportCases}
          onBookConsultation={ws.bookConsultation}
          onUpdateConsultation={ws.updateConsultation}
          onRequestSupportCase={ws.requestSupportCase}
        />
      )}

      {route === 'website' && (
        <PropertyWebsiteView
          organization={ws.organization}
          properties={ws.properties}
          bots={ws.websiteBots}
          onSaveWebsite={ws.savePropertyWebsite}
          onOpenLiveSite={onOpenSite}
          onNavigate={setRoute}
        />
      )}

      {route === 'inbox' && (
        <InboxView
          organization={ws.organization}
          members={ws.members}
          workspaceMode={ws.workspaceMode}
          onShowToast={ws.showToast}
        />
      )}

      {route === 'chatbots' && (
        <ChatbotsListView
          bots={ws.websiteBots}
          activeBotId={ws.activeBotId}
          openCreateSignal={addBotSignal}
          onSelectBot={ws.selectWebsiteBot}
          onCreateBot={ws.createWebsiteBot}
          onToggleEnabled={ws.toggleBotEnabled}
          onDeleteBot={ws.deleteWebsiteBot}
          onEditBuilder={(botId) => {
            ws.selectWebsiteBot(botId);
            setRoute('bot');
          }}
          onOpenInstall={(botId) => {
            ws.selectWebsiteBot(botId);
            setRoute('install');
          }}
          onOpenConversations={(botId) => {
            ws.selectWebsiteBot(botId);
            setRoute('conversations');
          }}
        />
      )}

      {route === 'bot' && (
        <WebsiteBotView
          bot={ws.websiteBot}
          bots={ws.websiteBots}
          properties={ws.properties}
          visitorConversations={ws.visitorConversations}
          onSelectBot={ws.selectWebsiteBot}
          onSaveBot={ws.saveWebsiteBot}
          onSyncWidgetLeads={ws.syncWidgetLeads}
          onOpenInstallWizard={() => setRoute('install')}
        />
      )}

      {route === 'conversations' && (
        <ConversationsView
          conversations={ws.visitorConversations}
          bots={ws.websiteBots}
          onSyncWidgetLeads={ws.syncWidgetLeads}
          onOpenLeads={() => setRoute('leads')}
        />
      )}

      {route === 'install' && (
        <InstallationWizardView
          bots={ws.websiteBots}
          activeBot={ws.websiteBot}
          onSelectBot={ws.selectWebsiteBot}
          onCreateBot={ws.createWebsiteBot}
          onSaveBot={ws.saveWebsiteBot}
          onVerifyDomain={ws.verifyBotDomain}
        />
      )}

      {route === 'portfolio' && (
        <PortfolioView
          organization={ws.organization}
          properties={ws.properties}
          transactions={ws.transactions}
          usage={ws.usage}
          currency={ws.organization.currency}
          workspaceMode={ws.workspaceMode}
          loading={ws.loading}
          openAddModalSignal={addPropertySignal}
          onAddProperty={(draft, images) => ws.addProperty(draft, 'user', images)}
          onUpdateProperty={(id, patch, images) =>
            ws.updateProperty(id, patch, 'user', 'property_updated', undefined, 0, images)
          }
          onDeleteProperty={ws.deleteProperty}
          onLoadPropertyImages={ws.loadPropertyImages}
          onAskAiAboutProperty={handleQuickPrompt}
          onNotifyExport={(msg) => ws.showToast(msg, 'success')}
        />
      )}

      {route === 'leads' && (
        <LeadsView
          organization={ws.organization}
          leads={ws.leads}
          properties={ws.properties}
          bots={ws.websiteBots}
          conversations={ws.visitorConversations}
          currency={ws.organization.currency}
          openAddSignal={addLeadSignal}
          onAddLead={ws.addLead}
          onUpdateLead={ws.updateLead}
          onDeleteLead={ws.deleteLead}
          onSyncWidgetLeads={ws.syncWidgetLeads}
          onNotifyExport={(msg) => ws.showToast(msg, 'success')}
        />
      )}

      {route === 'transactions' && (
        <TransactionsView
          transactions={ws.transactions}
          properties={ws.properties}
          currency={ws.organization.currency}
          openAddSignal={addTxSignal}
          onRecordTransaction={ws.recordTransaction}
        />
      )}

      {route === 'analytics' && (
        <AnalyticsView
          organization={ws.organization}
          properties={ws.properties}
          leads={ws.leads}
          transactions={ws.transactions}
          usage={ws.usage}
          onNavigate={setRoute}
        />
      )}

      {route === 'team' && (
        <TeamView
          organization={ws.organization}
          members={ws.members}
          openAddSignal={inviteMemberSignal}
          onAddMember={ws.addMember}
          onUpdateMemberRole={ws.updateMemberRole}
          onRemoveMember={ws.removeMember}
        />
      )}

      {route === 'admin' && (
        <AdminDashboardView
          currentOrg={ws.organization}
          usage={ws.usage}
          propertyCount={ws.properties.length}
          leadsCount={ws.leads.length}
          userEmail={ws.firebaseUser?.email ?? null}
          onSignIn={ws.signIn}
          onShowToast={ws.showToast}
        />
      )}

      {route === 'chat' && (
        <ChatView
          conversations={ws.conversations}
          activeConversationId={ws.activeConversationId}
          messages={ws.messages}
          aiStatus={ws.aiStatus}
          chatBusy={ws.chatBusy}
          localPreviewMode={ws.localPreviewMode}
          onToggleLocalPreview={ws.setLocalPreviewMode}
          onCreateConversation={ws.createConversation}
          onSelectConversation={ws.selectConversation}
          onDeleteConversation={ws.deleteConversation}
          onSendMessage={ws.sendChatMessage}
          onConfirmOperation={ws.confirmPendingOperation}
          onCancelOperation={ws.cancelPendingOperation}
          pendingPrompt={pendingChatPrompt}
          onClearPendingPrompt={() => setPendingChatPrompt(null)}
          onComposerFocusChange={setChatComposerFocused}
        />
      )}

      {route === 'profile' && (
        <ProfileView
          organization={ws.organization}
          properties={ws.properties}
          transactions={ws.transactions}
          bots={ws.websiteBots}
          usage={ws.usage}
          aiStatus={ws.aiStatus}
          workspaceMode={ws.workspaceMode}
          userEmail={ws.firebaseUser?.email ?? null}
          onSaveSettings={ws.saveOrgSettings}
          onSignIn={ws.signIn}
          onSignOut={ws.signOut}
          onResetDemo={ws.resetDemoWorkspace}
          onNotifyExport={(msg) => ws.showToast(msg, 'success')}
          onNavigateHealth={() => setRoute('health')}
        />
      )}

      </ErrorBoundary>

      <AiConsultationPanel
        open={careGuideOpen}
        currentRoute={route}
        businessName={ws.organization.businessName}
        report={ws.businessHealthReport}
        initialPrompt={careGuidePrompt}
        onClearInitialPrompt={() => setCareGuidePrompt(null)}
        onClose={() => setCareGuideOpen(false)}
        onNavigate={setRoute}
        onToggleOnboardingStep={ws.toggleOnboardingStep}
        onAskCareGuide={ws.askBusinessCareGuide}
      />

      {ws.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 lg:right-8 z-[80] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl text-xs font-medium shadow-lg animate-panel-in ${
            ws.toast.tone === 'error' ? 'bg-[#B91C1C] text-white' : 'bg-[#111318] text-white'
          }`}
        >
          {ws.toast.text}
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  const [loc, setLoc] = useState<DetectedLocation>(() => detectInitialLocation());

  useEffect(() => {
    const onPopState = () => {
      setLoc(detectInitialLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Optional custom-domain resolution if accessed on a custom hostname
  useEffect(() => {
    if (!loc.hostLookup || loc.surface !== 'workspace') return;
    let active = true;
    fetch(`/api/site-by-host?host=${encodeURIComponent(loc.hostLookup)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.site?.website?.slug) {
          setLoc((prev) => ({
            ...prev,
            surface: 'site',
            siteSlug: data.site.website.slug,
          }));
        }
      })
      .catch(() => {
        // Not a mapped custom domain; keep workspace surface
      });
    return () => {
      active = false;
    };
  }, [loc.hostLookup, loc.surface]);

  const navigateToLanding = () => {
    window.history.pushState({}, '', '/landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
    setLoc((prev) => ({ ...prev, surface: 'landing' }));
  };

  const navigateToWorkspace = () => {
    window.history.pushState({}, '', '/');
    window.scrollTo({ top: 0, behavior: 'auto' });
    setLoc((prev) => ({ ...prev, surface: 'workspace' }));
  };

  const navigateToSite = (slug: string) => {
    const clean = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'mercer-real-estate';
    window.history.pushState({}, '', `/site/${clean}`);
    window.scrollTo({ top: 0, behavior: 'auto' });
    setLoc((prev) => ({ ...prev, surface: 'site', siteSlug: clean }));
  };

  if (loc.surface === 'site') {
    return (
      <ErrorBoundary>
        <PublicPropertySite
          slug={loc.siteSlug}
          hostLookup={loc.hostLookup}
          onNavigateLanding={navigateToLanding}
        />
      </ErrorBoundary>
    );
  }

  if (loc.surface === 'widget') {
    const isEmbed =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('embed') === '1';
    return (
      <ErrorBoundary>
        <PublicWidgetApp widgetId={loc.widgetId} embedded={isEmbed} />
      </ErrorBoundary>
    );
  }

  if (loc.surface === 'landing') {
    return (
      <ErrorBoundary>
        <LandingPage
          onLaunchWorkspace={navigateToWorkspace}
          onSignIn={navigateToWorkspace}
          onOpenWidgetDemo={() => {
            window.history.pushState({}, '', '/widget/est_mercer_demo01');
            setLoc((prev) => ({ ...prev, surface: 'widget', widgetId: 'est_mercer_demo01' }));
          }}
          onOpenSiteDemo={() => navigateToSite('mercer-real-estate')}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <EstsetupWorkspace
        initialRoute={loc.initialRoute}
        onOpenLanding={navigateToLanding}
        onOpenSite={navigateToSite}
      />
    </ErrorBoundary>
  );
}
