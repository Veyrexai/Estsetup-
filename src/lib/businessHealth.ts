import type {
  AppErrorEvent,
  BusinessHealthIssue,
  BusinessHealthReport,
  FinancialTransaction,
  HealthIssueSeverity,
  Lead,
  OnboardingMilestone,
  Organization,
  Property,
  WebsiteBotConfig,
} from '../types/domain';

export interface BusinessAuditInput {
  organization: Organization | null;
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  websiteBots: WebsiteBotConfig[];
  errorEvents?: AppErrorEvent[];
  resolvedRuleKeys?: string[];
  nowMs?: number;
}

const SEVERITY_RANK: Record<HealthIssueSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function parseTimestampMs(iso: string | undefined, fallbackMs: number): number {
  if (!iso) return fallbackMs;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : fallbackMs;
}

export function evaluateOnboardingMilestones(input: {
  organization: Organization | null;
  properties: Property[];
  leads: Lead[];
  transactions: FinancialTransaction[];
  websiteBots: WebsiteBotConfig[];
}): OnboardingMilestone[] {
  const org = input.organization;
  const manualCompleted = new Set(org?.onboardingState?.completedStepIds ?? []);

  const hasContact =
    Boolean(org?.businessName?.trim()) &&
    Boolean(org?.contactEmail?.trim()) &&
    Boolean(org?.contactPhone?.trim());

  const hasCompleteProperty = input.properties.some(
    (p) => Boolean(p.name.trim()) && Boolean(p.address.trim()) && p.price > 0 && Boolean(p.imageUrl.trim())
  );

  const hasPublishedSite = Boolean(org?.propertyWebsite?.published && org.propertyWebsite.slug.trim());
  const hasEnabledBot = input.websiteBots.some((b) => b.enabled);
  const hasOperationsActivity = input.leads.length > 0 || input.transactions.length > 0;

  return [
    {
      id: 'profile_setup',
      stepNumber: 1,
      title: 'Confirm business contact details',
      plainSummary: 'Add your brokerage name, email, and phone number so buyers and alerts always reach you.',
      completed: hasContact || manualCompleted.has('profile_setup'),
      targetRoute: 'profile',
      actionLabel: 'Open Settings',
    },
    {
      id: 'first_listing',
      stepNumber: 2,
      title: 'Publish your first complete property',
      plainSummary: 'Include a photo, street address, asking price, and clear property description.',
      completed: hasCompleteProperty || manualCompleted.has('first_listing'),
      targetRoute: 'portfolio',
      actionLabel: 'Go to Properties',
    },
    {
      id: 'website_ready',
      stepNumber: 3,
      title: 'Launch your branded property website',
      plainSummary: 'Review your public site headline, brand colors, and make your listings visible online.',
      completed: hasPublishedSite || manualCompleted.has('website_ready'),
      targetRoute: 'website',
      actionLabel: 'Configure Website',
    },
    {
      id: 'assistant_active',
      stepNumber: 4,
      title: 'Activate your 24/7 website AI assistant',
      plainSummary: 'Enable an AI sales assistant on your website to answer buyer questions and capture leads.',
      completed: hasEnabledBot || manualCompleted.has('assistant_active'),
      targetRoute: 'chatbots',
      actionLabel: 'Manage Assistants',
    },
    {
      id: 'pipeline_active',
      stepNumber: 5,
      title: 'Track your first buyer inquiry or sale',
      plainSummary: 'Follow up with incoming buyer inquiries or record a deposit/sale in your ledger.',
      completed: hasOperationsActivity || manualCompleted.has('pipeline_active'),
      targetRoute: 'leads',
      actionLabel: 'Open Leads & Buyers',
    },
  ];
}

export function auditBusinessHealth(input: BusinessAuditInput): BusinessHealthReport {
  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const org = input.organization;
  const orgId = org?.id || 'demo-tenant';
  const resolvedKeys = new Set(input.resolvedRuleKeys ?? []);
  const errorEvents = input.errorEvents ?? [];

  const rawIssues: BusinessHealthIssue[] = [];
  const completedImprovements: BusinessHealthReport['completedImprovements'] = [];

  // 1. Missing Business Contact Information
  const missingOrgFields: string[] = [];
  if (!org?.businessName?.trim()) missingOrgFields.push('Business name');
  if (!org?.contactEmail?.trim()) missingOrgFields.push('Primary contact email');
  if (!org?.contactPhone?.trim()) missingOrgFields.push('Primary contact phone');
  if (
    org?.propertyWebsite?.published &&
    (!org.propertyWebsite.contactEmail?.trim() || !org.propertyWebsite.contactPhone?.trim())
  ) {
    missingOrgFields.push('Public website contact email or phone');
  }

  if (missingOrgFields.length > 0) {
    rawIssues.push({
      id: `issue-contact-${orgId}`,
      ruleKey: 'missing_business_contact',
      category: 'missing_business_contact',
      severity: 'high',
      title: 'Missing business contact information',
      description: `${missingOrgFields.join(', ')} missing on your organization or public property site.`,
      businessImpact: 'Interested buyers cannot reach your office directly from listings or automated emails.',
      recommendedAction: 'Add a verified business email and phone number in Business Settings and Property Website.',
      targetRoute: 'profile',
      evidenceCount: missingOrgFields.length,
      evidenceItems: missingOrgFields,
      signalSource: 'ai_audit',
      status: resolvedKeys.has('missing_business_contact') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  } else if (org) {
    completedImprovements.push({
      id: 'imp-contact',
      title: 'Business contact details verified',
      detail: 'Email and phone channels are configured for workspace notifications and public inquiries.',
      completedAt: org.updatedAt || nowIso,
    });
  }

  // 2. Empty Portfolio or Incomplete Listings & Missing Property Info
  if (input.properties.length === 0) {
    rawIssues.push({
      id: `issue-empty-portfolio-${orgId}`,
      ruleKey: 'empty_portfolio',
      category: 'incomplete_onboarding',
      severity: 'high',
      title: 'No property listings added yet',
      description: 'Your portfolio currently contains 0 properties.',
      businessImpact: 'Your public property website and AI assistant have no active inventory to show buyers.',
      recommendedAction: 'Add your first property listing with photos, location, and pricing in My Properties.',
      targetRoute: 'portfolio',
      evidenceCount: 1,
      evidenceItems: ['0 property records in portfolio'],
      signalSource: 'ai_audit',
      status: resolvedKeys.has('empty_portfolio') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  } else {
    const missingPhotos = input.properties.filter((p) => !p.imageUrl.trim());
    if (missingPhotos.length > 0) {
      rawIssues.push({
        id: `issue-missing-photos-${orgId}`,
        ruleKey: 'missing_property_photos',
        category: 'incomplete_listing',
        severity: missingPhotos.some((p) => p.status === 'Available') ? 'high' : 'medium',
        title: `${missingPhotos.length} listing${missingPhotos.length > 1 ? 's' : ''} missing a primary photo`,
        description: `Properties without photography get significantly fewer buyer inquiries on your public website.`,
        businessImpact: 'Blank listing cards reduce buyer trust and conversion on public pages.',
        recommendedAction: 'Upload at least 1 cover photo (up to 10 supported) for each listed property.',
        targetRoute: 'portfolio',
        evidenceCount: missingPhotos.length,
        evidenceItems: missingPhotos.slice(0, 6).map((p) => `${p.name} (#${p.code || p.id.slice(0, 6)})`),
        signalSource: 'ai_audit',
        status: resolvedKeys.has('missing_property_photos') ? 'resolved' : 'open',
        detectedAt: nowIso,
      });
    } else {
      completedImprovements.push({
        id: 'imp-photos',
        title: 'All property listings include photography',
        detail: `${input.properties.length} properties have primary cover imagery ready for public showcase.`,
        completedAt: nowIso,
      });
    }

    const missingDetails = input.properties.filter((p) => {
      const noAddress = !p.address.trim();
      const noPrice = p.price <= 0;
      const shortDesc = p.description.trim().length < 20;
      const isResidential = ['House', 'Villa', 'Apartment', 'Duplex', 'Penthouse'].includes(p.propertyType);
      const missingBedsBaths = isResidential && (p.bedrooms === undefined || p.bathrooms === undefined);
      return noAddress || noPrice || shortDesc || missingBedsBaths;
    });

    if (missingDetails.length > 0) {
      rawIssues.push({
        id: `issue-missing-details-${orgId}`,
        ruleKey: 'missing_property_details',
        category: 'missing_property_info',
        severity: missingDetails.some((p) => p.price <= 0 || !p.address.trim()) ? 'high' : 'medium',
        title: `${missingDetails.length} listing${missingDetails.length > 1 ? 's' : ''} missing key property details`,
        description: 'Some listings are missing an address, price, room counts, or a descriptive summary.',
        businessImpact: 'Website AI assistants rely on bedrooms, price, and descriptions to match buyer searches accurately.',
        recommendedAction: 'Open affected properties in My Properties and fill in address, pricing, rooms, and description.',
        targetRoute: 'portfolio',
        evidenceCount: missingDetails.length,
        evidenceItems: missingDetails.slice(0, 6).map((p) => {
          const gaps: string[] = [];
          if (!p.address.trim()) gaps.push('address');
          if (p.price <= 0) gaps.push('price');
          if (p.description.trim().length < 20) gaps.push('description');
          if (
            ['House', 'Villa', 'Apartment', 'Duplex', 'Penthouse'].includes(p.propertyType) &&
            (p.bedrooms === undefined || p.bathrooms === undefined)
          ) {
            gaps.push('beds/baths');
          }
          return `${p.name} (missing ${gaps.join(', ')})`;
        }),
        signalSource: 'ai_audit',
        status: resolvedKeys.has('missing_property_details') ? 'resolved' : 'open',
        detectedAt: nowIso,
      });
    }
  }

  // 3. Inconsistent Property Statuses & Financial Reconciliation
  const inconsistentItems: string[] = [];
  let hasCriticalStatusMismatch = false;
  const completedSalePropIds = new Set(
    input.transactions
      .filter((t) => t.status === 'Completed' && t.type === 'Sale' && t.propertyId)
      .map((t) => t.propertyId)
  );

  for (const p of input.properties) {
    if (p.price > 0 && p.paidAmount > p.price * 1.001) {
      hasCriticalStatusMismatch = true;
      inconsistentItems.push(`${p.name}: paid amount exceeds asking price`);
    } else if (p.status === 'Sold' && (p.paymentStatus === 'Unpaid' || p.paidAmount <= 0 || !p.clientName.trim())) {
      hasCriticalStatusMismatch = true;
      inconsistentItems.push(`${p.name}: marked Sold without buyer name or collected payment`);
    } else if (p.status === 'Sold' && !completedSalePropIds.has(p.id)) {
      inconsistentItems.push(`${p.name}: marked Sold without a completed Sale entry in Transactions`);
    } else if (p.status === 'Available' && (p.paymentStatus === 'Fully Paid' || Boolean(p.soldMonth))) {
      hasCriticalStatusMismatch = true;
      inconsistentItems.push(`${p.name}: marked Available despite Full Payment or Sold Month (${p.soldMonth || 'set'})`);
    } else if (p.status === 'Reserved' && p.paidAmount <= 0 && !p.clientName.trim()) {
      inconsistentItems.push(`${p.name}: Reserved without buyer or deposit recorded`);
    }
  }

  if (inconsistentItems.length > 0) {
    rawIssues.push({
      id: `issue-status-mismatch-${orgId}`,
      ruleKey: 'inconsistent_property_statuses',
      category: 'inconsistent_status',
      severity: hasCriticalStatusMismatch ? 'critical' : 'high',
      title: `${inconsistentItems.length} property status or payment inconsistenc${inconsistentItems.length > 1 ? 'ies' : 'y'}`,
      description: 'Property status, buyer assignment, or financial ledger records do not match.',
      businessImpact: 'Causes inaccurate monthly revenue analytics and confuses agents about available inventory.',
      recommendedAction: 'Reconcile the property status, buyer details, and payment transaction in My Properties or Transactions.',
      targetRoute: 'portfolio',
      evidenceCount: inconsistentItems.length,
      evidenceItems: inconsistentItems.slice(0, 6),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('inconsistent_property_statuses') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  } else if (input.properties.length > 0) {
    completedImprovements.push({
      id: 'imp-status-sync',
      title: 'Portfolio statuses reconcile with payments',
      detail: 'All Available, Reserved, and Sold listings match client and transaction records.',
      completedAt: nowIso,
    });
  }

  // 4. Unfollowed Buyer Inquiries & Stale Leads
  const unfollowedInquiries = input.leads.filter((lead) => {
    if (lead.stage !== 'New') return false;
    const updatedMs = parseTimestampMs(lead.updatedAt || lead.createdAt, nowMs);
    const ageHours = (nowMs - updatedMs) / 3_600_000;
    const isUnassigned = !lead.assignedTo.trim() || lead.assignedTo === 'Unassigned';
    return ageHours >= 24 || (isUnassigned && ageHours >= 4);
  });

  if (unfollowedInquiries.length > 0) {
    const oldestHours = Math.round(
      Math.max(
        ...unfollowedInquiries.map((l) => (nowMs - parseTimestampMs(l.updatedAt || l.createdAt, nowMs)) / 3_600_000)
      )
    );
    rawIssues.push({
      id: `issue-unfollowed-leads-${orgId}`,
      ruleKey: 'unfollowed_buyer_inquiries',
      category: 'unfollowed_inquiry',
      severity: unfollowedInquiries.length >= 3 || oldestHours >= 48 ? 'high' : 'medium',
      title: `${unfollowedInquiries.length} buyer inquir${unfollowedInquiries.length > 1 ? 'ies' : 'y'} awaiting follow-up`,
      description: `New inquiries remain uncontacted or unassigned (oldest waiting ${oldestHours}h).`,
      businessImpact: 'Slow initial response reduces viewing bookings and loses serious buyers to competing agencies.',
      recommendedAction: 'Assign an agent and move each inquiry to Contacted or Viewing Scheduled in Leads & Buyers.',
      targetRoute: 'leads',
      evidenceCount: unfollowedInquiries.length,
      evidenceItems: unfollowedInquiries.slice(0, 6).map((l) => {
        const hrs = Math.round((nowMs - parseTimestampMs(l.updatedAt || l.createdAt, nowMs)) / 3_600_000);
        return `${l.name} (${l.contactType}, ${l.assignedTo || 'Unassigned'}, ${hrs}h in New)`;
      }),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('unfollowed_buyer_inquiries') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  }

  const staleLeads = input.leads.filter((lead) => {
    if (lead.stage === 'Won' || lead.stage === 'Lost' || lead.stage === 'New') return false;
    const updatedMs = parseTimestampMs(lead.updatedAt || lead.createdAt, nowMs);
    const ageDays = (nowMs - updatedMs) / (24 * 3_600_000);
    const viewingMissingDate = lead.stage === 'Viewing Scheduled' && !lead.preferredDate.trim();
    return ageDays >= 7 || viewingMissingDate;
  });

  if (staleLeads.length > 0) {
    rawIssues.push({
      id: `issue-stale-leads-${orgId}`,
      ruleKey: 'stale_pipeline_leads',
      category: 'stale_lead',
      severity: 'medium',
      title: `${staleLeads.length} stale pipeline lead${staleLeads.length > 1 ? 's' : ''} need an update`,
      description: 'Active leads have had no status movement in over 7 days or lack a scheduled viewing date.',
      businessImpact: 'Deals stall silently when viewings or follow-up dates are not tracked.',
      recommendedAction: 'Update next steps, set a viewing date, or close lost leads to keep your pipeline accurate.',
      targetRoute: 'leads',
      evidenceCount: staleLeads.length,
      evidenceItems: staleLeads.slice(0, 6).map((l) => {
        const days = Math.round((nowMs - parseTimestampMs(l.updatedAt || l.createdAt, nowMs)) / (24 * 3_600_000));
        return l.stage === 'Viewing Scheduled' && !l.preferredDate.trim()
          ? `${l.name} (Viewing Scheduled, missing date)`
          : `${l.name} (${l.stage}, ${days}d inactive)`;
      }),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('stale_pipeline_leads') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  }

  // 5. Branded Website & AI Assistant Setup Gaps
  const site = org?.propertyWebsite;
  const activeBots = input.websiteBots.filter((b) => b.enabled);
  if (!site?.published || activeBots.length === 0) {
    const gaps: string[] = [];
    if (!site?.published) gaps.push('Public property website is currently unpublished');
    if (activeBots.length === 0) gaps.push('No website AI assistant is currently enabled');
    rawIssues.push({
      id: `issue-website-setup-${orgId}`,
      ruleKey: 'website_assistant_setup',
      category: 'website_setup',
      severity: 'medium',
      title: 'Public website or AI sales assistant is inactive',
      description: `${gaps.join(' and ')}.`,
      businessImpact: 'Automated visitor Q&A and 24/7 lead capture are paused for prospective buyers.',
      recommendedAction: 'Publish your Property Website and enable your Website AI Assistant.',
      targetRoute: !site?.published ? 'website' : 'chatbots',
      evidenceCount: gaps.length,
      evidenceItems: gaps,
      signalSource: 'ai_audit',
      status: resolvedKeys.has('website_assistant_setup') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  } else {
    completedImprovements.push({
      id: 'imp-website-bot',
      title: 'Public property site and AI assistant live',
      detail: `${activeBots.length} active assistant${activeBots.length > 1 ? 's' : ''} connected to /site/${site.slug}.`,
      completedAt: site.updatedAt || nowIso,
    });
  }

  // 6. Unusual Sales or Portfolio Signals
  const soldProperties = input.properties.filter((p) => p.status === 'Sold');
  const totalSoldPrice = soldProperties.reduce((sum, p) => sum + p.price, 0);
  const totalSoldPaid = soldProperties.reduce((sum, p) => sum + p.paidAmount, 0);
  const cancelledOrRefundTx = input.transactions.filter(
    (t) => t.status === 'Cancelled' || t.type === 'Refund'
  );

  if (soldProperties.length > 0 && totalSoldPrice > 0 && totalSoldPaid < totalSoldPrice * 0.5) {
    rawIssues.push({
      id: `issue-sales-receivables-${orgId}`,
      ruleKey: 'high_uncollected_sold_balance',
      category: 'sales_anomaly',
      severity: 'high',
      title: 'Large uncollected balance on Sold properties',
      description: `Collected payments on Sold properties represent less than 50% of closed sale value.`,
      businessImpact: 'Reported sales volume diverges significantly from cash collected in the ledger.',
      recommendedAction: 'Verify installment or closing settlements in Transactions & Payments.',
      targetRoute: 'transactions',
      evidenceCount: soldProperties.length,
      evidenceItems: [
        `Closed value: ${totalSoldPrice.toLocaleString('en-US')}`,
        `Collected toward sold listings: ${totalSoldPaid.toLocaleString('en-US')}`,
      ],
      signalSource: 'ai_audit',
      status: resolvedKeys.has('high_uncollected_sold_balance') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  }

  if (input.transactions.length >= 3 && cancelledOrRefundTx.length / input.transactions.length > 0.25) {
    rawIssues.push({
      id: `issue-refund-spike-${orgId}`,
      ruleKey: 'elevated_refund_or_cancellation_rate',
      category: 'sales_anomaly',
      severity: 'high',
      title: 'Elevated transaction refunds or cancellations detected',
      description: `${cancelledOrRefundTx.length} of ${input.transactions.length} transactions are Refunds or Cancelled.`,
      businessImpact: 'May signal escrow friction, buyer qualification issues, or duplicate entries.',
      recommendedAction: 'Review recent refunds and cancellations in Transactions to confirm root causes.',
      targetRoute: 'transactions',
      evidenceCount: cancelledOrRefundTx.length,
      evidenceItems: cancelledOrRefundTx.slice(0, 5).map((t) => `${t.propertyName}: ${t.type} (${t.status})`),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('elevated_refund_or_cancellation_rate') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  }

  // 7. Repeated Application Errors
  const recentErrors = errorEvents.filter((e) => nowMs - parseTimestampMs(e.occurredAt, nowMs) <= 7 * 24 * 3_600_000);
  if (recentErrors.length >= 2) {
    rawIssues.push({
      id: `issue-app-errors-${orgId}`,
      ruleKey: 'repeated_application_errors',
      category: 'application_errors',
      severity: recentErrors.length >= 4 ? 'critical' : 'high',
      title: `${recentErrors.length} application errors recorded in the past 7 days`,
      description: 'Repeated runtime or API errors were captured inside your workspace.',
      businessImpact: 'May block saving listings, publishing website changes, or running AI requests.',
      recommendedAction: 'Request technical assistance or book a consultation so our support team can investigate.',
      targetRoute: 'consultations',
      evidenceCount: recentErrors.length,
      evidenceItems: recentErrors.slice(0, 5).map((e) => `${e.surface}: ${e.errorCode} — ${e.message}`),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('repeated_application_errors') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  }

  // 8. Onboarding Progress & Incomplete Workspace
  const onboardingMilestones = evaluateOnboardingMilestones({
    organization: org,
    properties: input.properties,
    leads: input.leads,
    transactions: input.transactions,
    websiteBots: input.websiteBots,
  });
  const completedMilestoneCount = onboardingMilestones.filter((m) => m.completed).length;
  const onboardingCompletionPercent = Math.round((completedMilestoneCount / onboardingMilestones.length) * 100);
  const incompleteMilestones = onboardingMilestones.filter((m) => !m.completed);

  if (incompleteMilestones.length > 0) {
    rawIssues.push({
      id: `issue-onboarding-${orgId}`,
      ruleKey: 'incomplete_workspace_setup',
      category: 'incomplete_onboarding',
      severity: onboardingCompletionPercent < 40 ? 'high' : 'low',
      title: `Workspace setup is ${onboardingCompletionPercent}% complete (${incompleteMilestones.length} step${incompleteMilestones.length > 1 ? 's' : ''} remaining)`,
      description: `Next setup step: ${incompleteMilestones[0].title}.`,
      businessImpact: 'Completing initial setup activates automated lead capture and keeps portfolio analytics accurate.',
      recommendedAction: 'Open the AI Guide checklist or jump directly to the remaining onboarding steps.',
      targetRoute: incompleteMilestones[0].targetRoute,
      evidenceCount: incompleteMilestones.length,
      evidenceItems: incompleteMilestones.map((m) => `Step ${m.stepNumber}: ${m.title}`),
      signalSource: 'ai_audit',
      status: resolvedKeys.has('incomplete_workspace_setup') ? 'resolved' : 'open',
      detectedAt: nowIso,
    });
  } else {
    completedImprovements.push({
      id: 'imp-onboarding',
      title: 'Initial workspace onboarding completed',
      detail: 'All 5 setup milestones are active across portfolio, website, AI assistant, and buyer tracking.',
      completedAt: nowIso,
    });
  }

  const openIssues = rawIssues
    .filter((i) => i.status === 'open')
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.evidenceCount - a.evidenceCount);

  const resolvedIssues = rawIssues.filter((i) => i.status === 'resolved');
  for (const resIssue of resolvedIssues) {
    completedImprovements.push({
      id: `resolved-${resIssue.ruleKey}`,
      title: `Resolved: ${resIssue.title}`,
      detail: resIssue.recommendedAction,
      completedAt: resIssue.resolvedAt || nowIso,
    });
  }

  const counts = {
    critical: openIssues.filter((i) => i.severity === 'critical').length,
    high: openIssues.filter((i) => i.severity === 'high').length,
    medium: openIssues.filter((i) => i.severity === 'medium').length,
    low: openIssues.filter((i) => i.severity === 'low').length,
    totalOpen: openIssues.length,
    resolvedCount: resolvedIssues.length,
  };

  let overallStatus: BusinessHealthReport['overallStatus'] = 'Strong';
  if (counts.critical > 0 || counts.high >= 3) {
    overallStatus = 'Critical';
  } else if (counts.high > 0 || counts.medium > 0 || counts.low > 0) {
    overallStatus = 'Needs Attention';
  }

  // Proactive customer assistance prompt grounded strictly in actual database findings
  let proactivePrompt: string | null = null;
  if (unfollowedInquiries.length > 0) {
    proactivePrompt = `You have ${unfollowedInquiries.length} buyer inquir${unfollowedInquiries.length > 1 ? 'ies' : 'y'} awaiting follow-up. Would you like help organizing them?`;
  } else if (counts.critical > 0 || counts.high > 0) {
    const topIssue = openIssues[0];
    proactivePrompt = `${topIssue.title}. Would you like step-by-step guidance or support to resolve this?`;
  } else if (incompleteMilestones.length > 0) {
    proactivePrompt = `Your workspace setup is ${onboardingCompletionPercent}% complete. Would you like a guided walkthrough of the next step?`;
  }

  const summaryHeadline =
    overallStatus === 'Strong'
      ? 'All monitored business operations, listings, and inquiries are in good order.'
      : `${counts.totalOpen} active item${counts.totalOpen > 1 ? 's' : ''} detected across ${
          counts.critical > 0 ? `${counts.critical} critical and ` : ''
        }${counts.high} high-priority checks.`;

  return {
    orgId,
    overallStatus,
    summaryHeadline,
    proactivePrompt,
    openIssues,
    completedImprovements,
    onboardingMilestones,
    onboardingCompletionPercent,
    counts,
    auditedAt: nowIso,
  };
}
