import { useState } from 'react';
import type { AppRoute, SurfaceMode } from './types/domain';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { PortfolioView } from './components/PortfolioView';
import { ChatView } from './components/ChatView';
import { ProfileView } from './components/ProfileView';
import { LeadsView } from './components/LeadsView';
import { TransactionsView } from './components/TransactionsView';
import { WebsiteBotView } from './components/WebsiteBotView';
import { AnalyticsView } from './components/AnalyticsView';
import { TeamView } from './components/TeamView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { LandingPage } from './components/LandingPage';
import { PublicWidgetApp } from './components/PublicWidgetApp';
import { useWorkspace } from './hooks/useWorkspace';

function detectInitialLocation(): { surface: SurfaceMode; widgetId: string; initialRoute: AppRoute } {
  if (typeof window === 'undefined') {
    return { surface: 'workspace', widgetId: 'est_mercer_demo01', initialRoute: 'home' };
  }

  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname;

  // Path-based public widget route (also used by widget.estsetup.com/widget/:id)
  const widgetMatch = path.match(/^\/widget\/([a-zA-Z0-9_-]{6,64})\/?$/);
  if (widgetMatch) {
    return { surface: 'widget', widgetId: widgetMatch[1], initialRoute: 'home' };
  }

  if (host === 'widget.estsetup.com') {
    const first = path.replace(/^\/+|\/+$/g, '');
    return {
      surface: 'widget',
      widgetId: /^[a-zA-Z0-9_-]{6,64}$/.test(first) ? first : 'est_mercer_demo01',
      initialRoute: 'home',
    };
  }

  if (path === '/landing' || host === 'estsetup.com') {
    return { surface: 'landing', widgetId: 'est_mercer_demo01', initialRoute: 'home' };
  }

  if (path === '/admin') {
    return { surface: 'workspace', widgetId: 'est_mercer_demo01', initialRoute: 'admin' };
  }

  return { surface: 'workspace', widgetId: 'est_mercer_demo01', initialRoute: 'home' };
}

function EstsetupWorkspace({
  initialRoute,
  onOpenLanding,
}: {
  initialRoute: AppRoute;
  onOpenLanding: () => void;
}) {
  const [route, setRoute] = useState<AppRoute>(initialRoute);
  const [addPropertySignal, setAddPropertySignal] = useState(0);
  const [addLeadSignal, setAddLeadSignal] = useState(0);
  const [addTxSignal, setAddTxSignal] = useState(0);
  const [inviteMemberSignal, setInviteMemberSignal] = useState(0);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);

  const ws = useWorkspace();

  const handlePrimaryAction = () => {
    if (route === 'portfolio') {
      setAddPropertySignal((n) => n + 1);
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
      setRoute('chat');
    }
  };

  const primaryActionLabel =
    route === 'portfolio' || route === 'chat'
      ? 'Add property'
      : route === 'leads'
        ? 'Add lead'
        : route === 'transactions'
          ? 'Record payment'
          : route === 'team'
            ? 'Invite member'
            : 'New update';

  const handleQuickPrompt = (prompt: string) => {
    setPendingChatPrompt(prompt);
    setRoute('chat');
  };

  return (
    <AppShell
      route={route}
      onNavigate={setRoute}
      onOpenLanding={onOpenLanding}
      workspaceMode={ws.workspaceMode}
      businessName={ws.organization.businessName}
      ownerName={ws.organization.ownerName}
      userEmail={ws.firebaseUser?.email ?? null}
      onPrimaryAction={handlePrimaryAction}
      primaryActionLabel={primaryActionLabel}
      onSignIn={ws.signIn}
    >
      {ws.error && (
        <div
          role="alert"
          className="mb-6 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg p-3.5"
        >
          {ws.error}
        </div>
      )}

      {route === 'home' && (
        <HomeView
          organization={ws.organization}
          properties={ws.properties}
          auditLogs={ws.auditLogs}
          workspaceMode={ws.workspaceMode}
          loading={ws.loading}
          onNavigate={setRoute}
          onQuickPrompt={handleQuickPrompt}
          onLoadSampleData={ws.loadSampleDataIntoCloud}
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
          leads={ws.leads}
          properties={ws.properties}
          currency={ws.organization.currency}
          openAddSignal={addLeadSignal}
          onAddLead={ws.addLead}
          onUpdateLead={ws.updateLead}
          onDeleteLead={ws.deleteLead}
          onSyncWidgetLeads={ws.syncWidgetLeads}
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

      {route === 'bot' && (
        <WebsiteBotView
          bot={ws.websiteBot}
          properties={ws.properties}
          visitorConversations={ws.visitorConversations}
          onSaveBot={ws.saveWebsiteBot}
          onSyncWidgetLeads={ws.syncWidgetLeads}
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
        />
      )}

      {route === 'profile' && (
        <ProfileView
          organization={ws.organization}
          properties={ws.properties}
          transactions={ws.transactions}
          usage={ws.usage}
          aiStatus={ws.aiStatus}
          workspaceMode={ws.workspaceMode}
          userEmail={ws.firebaseUser?.email ?? null}
          onSaveSettings={ws.saveOrgSettings}
          onSignIn={ws.signIn}
          onSignOut={ws.signOut}
          onResetDemo={ws.resetDemoWorkspace}
          onNotifyExport={(msg) => ws.showToast(msg, 'success')}
        />
      )}

      {ws.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-16 lg:top-20 right-4 lg:right-8 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg animate-panel-in ${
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
  const initial = detectInitialLocation();
  const [surface, setSurface] = useState<SurfaceMode>(initial.surface);

  if (surface === 'widget') {
    const isEmbed =
      typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('embed') === '1';
    return (
      <ErrorBoundary>
        <PublicWidgetApp widgetId={initial.widgetId} embedded={isEmbed} />
      </ErrorBoundary>
    );
  }

  if (surface === 'landing') {
    return (
      <ErrorBoundary>
        <LandingPage
          onLaunchWorkspace={() => {
            window.history.pushState({}, '', '/');
            window.scrollTo({ top: 0, behavior: 'auto' });
            setSurface('workspace');
          }}
          onSignIn={() => {
            window.history.pushState({}, '', '/');
            window.scrollTo({ top: 0, behavior: 'auto' });
            setSurface('workspace');
          }}
          onOpenWidgetDemo={() => {
            window.history.pushState({}, '', '/widget/est_mercer_demo01');
            window.location.reload();
          }}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <EstsetupWorkspace
        initialRoute={initial.initialRoute}
        onOpenLanding={() => {
          window.history.pushState({}, '', '/landing');
          window.scrollTo({ top: 0, behavior: 'auto' });
          setSurface('landing');
        }}
      />
    </ErrorBoundary>
  );
}
