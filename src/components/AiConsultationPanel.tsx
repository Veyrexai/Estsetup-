import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  Send,
} from 'lucide-react';
import type { AppRoute, BusinessHealthReport } from '../types/domain';
import { Button, Input, SlideOverDrawer } from './ui';

interface GuideExchange {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  steps?: string[];
  targetRoute?: AppRoute;
  suggestConsultation?: boolean;
}

interface AiConsultationPanelProps {
  open: boolean;
  currentRoute: AppRoute;
  businessName: string;
  report: BusinessHealthReport;
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
  onToggleOnboardingStep: (stepId: string) => Promise<void>;
  onAskCareGuide: (
    question: string,
    currentRoute: AppRoute,
    history: Array<{ role: 'user' | 'assistant'; content: string }>
  ) => Promise<{
    reply: string;
    steps: string[];
    targetRoute?: AppRoute;
    suggestConsultation: boolean;
  }>;
}

const ROUTE_CONTEXT_HINT: Partial<Record<AppRoute, { label: string; tip: string }>> = {
  home: {
    label: 'Overview',
    tip: 'Review your portfolio health alert, monthly revenue growth, and open buyer leads.',
  },
  portfolio: {
    label: 'My Properties',
    tip: 'Add up to 10 photos per listing, pick a cover photo, and verify price & room details.',
  },
  website: {
    label: 'Property Website',
    tip: 'Customize your public headline, brand colors, and publish listings to /site/<your-slug>.',
  },
  leads: {
    label: 'Leads & Buyers',
    tip: 'Assign new buyer inquiries and move them from New to Contacted or Viewing Scheduled.',
  },
  transactions: {
    label: 'Sales & Payments',
    tip: 'Record reservation deposits, installments, and completed property sales in one ledger.',
  },
  health: {
    label: 'Business Health',
    tip: 'Fix high-priority operational items or request support on tricky account issues.',
  },
  consultations: {
    label: 'Consultations & Support',
    tip: 'Schedule a live 45-minute setup session or submit a written support request.',
  },
};

const QUICK_TOPICS = [
  'How do I upload property photos?',
  'How do I launch my branded property website?',
  'Help me organize unfollowed buyer inquiries',
  'How do I record a sale or reservation deposit?',
];

export const AiConsultationPanel: React.FC<AiConsultationPanelProps> = ({
  open,
  currentRoute,
  businessName,
  report,
  initialPrompt,
  onClearInitialPrompt,
  onClose,
  onNavigate,
  onToggleOnboardingStep,
  onAskCareGuide,
}) => {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [exchanges, setExchanges] = useState<GuideExchange[]>([]);

  const submitQuestion = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || busy) return;

    const userMsg: GuideExchange = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };

    const history = exchanges.slice(-6).map((ex) => ({
      role: ex.role,
      content: ex.text,
    }));

    setExchanges((prev) => [...prev, userMsg]);
    setQuestion('');
    setBusy(true);
    try {
      const answer = await onAskCareGuide(clean, currentRoute, history);
      setExchanges((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: answer.reply,
          steps: answer.steps,
          targetRoute: answer.targetRoute,
          suggestConsultation: answer.suggestConsultation,
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (open && initialPrompt) {
      void submitQuestion(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [open, initialPrompt]);

  const ctxHint = ROUTE_CONTEXT_HINT[currentRoute] ?? {
    label: 'Workspace Guide',
    tip: 'Ask any question about using ESTSETUP or setting up your real estate business.',
  };

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Business Care AI Guide"
      subtitle={`${businessName} · Health: ${report.overallStatus}`}
      maxWidthClass="max-w-md"
      footer={
        <div className="w-full space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(question);
            }}
            className="flex items-center gap-2"
          >
            <label htmlFor="care-guide-input" className="sr-only">
              Ask Business Care AI Guide
            </label>
            <Input
              id="care-guide-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything in plain language..."
              className="flex-1 text-xs"
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={busy || !question.trim()}
              aria-label="Send guide question"
              className="h-9.5 px-3"
              leadingIcon={<Send className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Ask
            </Button>
          </form>

          <button
            type="button"
            onClick={() => {
              onNavigate('consultations');
              onClose();
            }}
            className="w-full py-1.5 text-xs font-medium text-[#0F766E] hover:underline flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Prefer a live walkthrough? Book a human consultation</span>
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Context-Aware Screen Tip */}
        <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#E4E7EB] space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#0F766E]">
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Help for {ctxHint.label}</span>
          </div>
          <p className="text-xs text-[#4E5663] leading-relaxed">{ctxHint.tip}</p>
        </div>

        {/* Guided Setup Checklist */}
        <div className="border border-[#E4E7EB] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#111318]">
              Guided setup checklist
            </span>
            <span className="text-xs font-semibold text-[#0F766E] tabular-nums">
              {report.onboardingCompletionPercent}% complete
            </span>
          </div>

          <div className="space-y-2">
            {report.onboardingMilestones.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-2 text-xs">
                <label className="flex items-start gap-2 cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={m.completed}
                    onChange={() => void onToggleOnboardingStep(m.id)}
                    className="mt-0.5 w-3.5 h-3.5 accent-[#0F766E]"
                  />
                  <span className={m.completed ? 'line-through text-[#6E7785]' : 'text-[#111318]'}>
                    {m.stepNumber}. {m.title}
                  </span>
                </label>
                {!m.completed && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(m.targetRoute);
                      onClose();
                    }}
                    className="text-[11px] font-medium text-[#0F766E] hover:underline shrink-0 cursor-pointer"
                  >
                    Go
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* One-Click Common Questions */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6E7785]">
            Popular guides
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TOPICS.map((topic) => (
              <button
                key={topic}
                type="button"
                disabled={busy}
                onClick={() => void submitQuestion(topic)}
                className="text-left text-xs px-2.5 py-1.5 rounded-lg border border-[#E4E7EB] bg-white hover:border-[#111318] text-[#111318] transition-colors cursor-pointer"
              >
                {topic}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation History */}
        {exchanges.length > 0 && (
          <div className="space-y-3 pt-1">
            {exchanges.map((ex) => (
              <div
                key={ex.id}
                className={`p-3.5 rounded-xl text-xs space-y-2 ${
                  ex.role === 'user'
                    ? 'bg-[#111318] text-white ml-6'
                    : 'bg-[#F8F9FA] border border-[#E4E7EB] text-[#111318] mr-2'
                }`}
              >
                <p className="leading-relaxed">{ex.text}</p>
                {ex.steps && ex.steps.length > 0 && (
                  <ol className="space-y-1.5 pt-1 border-t border-[#E4E7EB]">
                    {ex.steps.map((st, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-[#4E5663]">
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{st}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {(ex.targetRoute || ex.suggestConsultation) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {ex.targetRoute && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(ex.targetRoute!);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#111318] text-white rounded-md cursor-pointer"
                      >
                        <span>Open section</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                    {ex.suggestConsultation && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate('consultations');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[#D4D9E1] bg-white text-[#111318] rounded-md cursor-pointer"
                      >
                        <Calendar className="w-3 h-3 text-[#0F766E]" aria-hidden="true" />
                        <span>Book consultation</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#E4E7EB] text-xs text-[#6E7785]">
                Writing clear step-by-step guidance...
              </div>
            )}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
};
