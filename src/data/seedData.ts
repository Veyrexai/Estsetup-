import type {
  AuditLog,
  CareNotificationPreferences,
  ChatMessage,
  FinancialTransaction,
  Lead,
  OnboardingProgressState,
  Organization,
  OrganizationMember,
  Property,
  PropertyWebsiteConfig,
  UsageMetric,
  VisitorConversation,
  WebsiteBotConfig,
} from '../types/domain';
import { getMonthKey } from '../lib/businessLogic';
import { DEFAULT_PRICING_CONFIG } from '../lib/pricing';

export const SEED_IMAGES = {
  oakStreet: '/src/assets/images/prop_oak_street_1798735348128.jpg',
  greenVilla: '/src/assets/images/prop_green_villa_1798735349491.jpg',
  harborLoft: '/src/assets/images/prop_harbor_loft_1798735348112.jpg',
  cedarDuplex: '/src/assets/images/prop_cedar_duplex_1798735349249.jpg',
  skylinePenthouse: '/src/assets/images/prop_skyline_penthouse_1798735347056.jpg',
  mapleRetail: '/src/assets/images/prop_maple_retail_1798735348846.jpg',
};

function offsetMonthKey(monthsAgo: number): string {
  const d = new Date();
  const target = new Date(d.getFullYear(), d.getMonth() - monthsAgo, 1);
  return getMonthKey(target);
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

export function createDefaultPropertyWebsite(
  ownerId: string,
  businessName = 'Mercer Real Estate Group',
  contactEmail = 'alex@mercerestates.example',
  contactPhone = '+1 (415) 555-0194',
  featuredWidgetId = 'est_mercer_demo01'
): PropertyWebsiteConfig {
  const slugBase =
    ownerId === 'demo-tenant'
      ? 'mercer-real-estate'
      : `${businessName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || 'agency'}-${ownerId.slice(0, 6).toLowerCase().replace(/[^a-z0-9]/g, '')}`;

  return {
    slug: slugBase,
    headline: 'Curated Homes & Private Residences',
    tagline:
      'Representing distinctive residences and investment properties with instant digital guidance and private tours.',
    aboutText:
      `${businessName} connects discerning buyers and investors with thoughtfully represented residential homes, architectural villas, and boutique commercial spaces.`,
    logoUrl: '',
    brandColor: '#111318',
    accentColor: '#0F766E',
    contactEmail,
    contactPhone,
    officeAddress: '840 Congress Ave, Suite 400, Austin, TX',
    customDomain: '',
    seoTitle: `${businessName} — Exclusive Properties`,
    seoDescription:
      'Explore available residential and investment listings and schedule a private viewing with our advisory team.',
    published: true,
    featuredWidgetId,
    templateId: 'luxury',
    fontPairing: 'editorial',
    businessDisplayName: businessName,
    faviconUrl: '',
    heroImageUrl: '',
    heroCtaText: 'Browse Properties',
    featuredHeading: 'Signature Residences',
    footerText: 'Independent real estate representation & private property advisory.',
    navLinks: [
      { id: 'nav-featured', label: 'Featured', target: '#featured', visible: true },
      { id: 'nav-listings', label: 'Listings', target: '#listings', visible: true },
      { id: 'nav-about', label: 'About', target: '#about', visible: true },
      { id: 'nav-contact', label: 'Contact', target: '#contact', visible: true },
    ],
    sections: [
      { id: 'sec-hero', type: 'hero', label: 'Hero Banner', visible: true },
      { id: 'sec-featured', type: 'featured', label: 'Featured Properties', visible: true },
      { id: 'sec-listings', type: 'listings', label: 'Property Listings', visible: true },
      { id: 'sec-about', type: 'about', label: 'About Section', visible: true },
      { id: 'sec-contact', type: 'contact', label: 'Contact & Inquiry', visible: true },
      { id: 'sec-footer', type: 'footer', label: 'Footer', visible: true },
    ],
    socialLinks: {
      instagram: '',
      facebook: '',
      linkedin: '',
      youtube: '',
      twitter: '',
      whatsapp: '',
    },
    hasUnpublishedDraft: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultCarePreferences(): CareNotificationPreferences {
  return {
    enableHealthMonitoring: true,
    enableProactiveAlerts: true,
    digestFrequency: 'daily',
    allowSupportDiagnostics: true,
    monitoringDisclosedAt: new Date().toISOString(),
  };
}

export function createDefaultOnboardingState(): OnboardingProgressState {
  return {
    completedStepIds: [],
    dismissedGuide: false,
  };
}

export function createDefaultOrganization(
  ownerId: string,
  ownerName = 'Alex Mercer',
  email = 'alex@mercerestates.example'
): Organization {
  const now = new Date().toISOString();
  const businessName = 'Mercer Real Estate Group';
  const contactPhone = '+1 (415) 555-0194';
  const defaultWidgetId =
    ownerId === 'demo-tenant'
      ? 'est_mercer_demo01'
      : `est_${ownerId.slice(0, 8).replace(/[^a-zA-Z0-9]/g, '')}_bot`;
  return {
    id: ownerId,
    ownerId,
    businessName,
    ownerName,
    contactEmail: email,
    contactPhone,
    currency: 'USD',
    timezone: 'America/Los_Angeles',
    assetModule: 'real_estate',
    planName: DEFAULT_PRICING_CONFIG.planName,
    subscriptionStatus: 'active',
    setupFee: DEFAULT_PRICING_CONFIG.setupFee,
    monthlyFee: DEFAULT_PRICING_CONFIG.monthlyFee,
    includedMessages: DEFAULT_PRICING_CONFIG.includedMessages,
    overagePerMessage: DEFAULT_PRICING_CONFIG.overagePerMessage,
    notifySales: true,
    notifyPayments: true,
    notifyUsage: true,
    aiSettings: {
      defaultProvider: 'groq',
      groqModel: 'openai/gpt-oss-20b',
      openRouterModel: 'openrouter/free',
      defaultTemperature: 0.2,
      monthlyMessageLimit: DEFAULT_PRICING_CONFIG.includedMessages,
    },
    securitySettings: {
      enforceDomainAllowlist: true,
      requireOriginHeader: true,
      spamProtectionEnabled: true,
    },
    propertyWebsite: createDefaultPropertyWebsite(
      ownerId,
      businessName,
      email,
      contactPhone,
      defaultWidgetId
    ),
    carePreferences: createDefaultCarePreferences(),
    onboardingState: createDefaultOnboardingState(),
    createdAt: now,
    updatedAt: now,
  };
}

export function createSeedMembers(
  orgId: string,
  ownerName = 'Alex Mercer',
  ownerEmail = 'alex@mercerestates.example'
): OrganizationMember[] {
  return [
    {
      id: `mem-${orgId}-owner`,
      orgId,
      userId: orgId,
      email: ownerEmail,
      displayName: ownerName,
      role: 'owner',
      status: 'active',
      createdAt: isoHoursAgo(720),
      updatedAt: isoHoursAgo(720),
    },
    {
      id: `mem-${orgId}-admin`,
      orgId,
      userId: '',
      email: 'sarah.chen@mercerestates.example',
      displayName: 'Sarah Chen',
      role: 'admin',
      status: 'active',
      createdAt: isoHoursAgo(480),
      updatedAt: isoHoursAgo(120),
    },
    {
      id: `mem-${orgId}-agent`,
      orgId,
      userId: '',
      email: 'marcus.lee@mercerestates.example',
      displayName: 'Marcus Lee',
      role: 'agent',
      status: 'invited',
      createdAt: isoHoursAgo(96),
      updatedAt: isoHoursAgo(96),
    },
  ];
}

export function createSeedProperties(ownerId: string): Property[] {
  const thisMonth = offsetMonthKey(0);
  const lastMonth = offsetMonthKey(1);
  const twoMonthsAgo = offsetMonthKey(2);

  return [
    {
      id: 'prop-oak-street',
      ownerId,
      code: '101',
      name: 'Oak Street House',
      address: '418 Oak Street, Palo Alto, CA',
      propertyType: 'House',
      moduleType: 'real_estate',
      price: 450000,
      paidAmount: 0,
      status: 'Available',
      paymentStatus: 'Unpaid',
      clientName: 'John Carter',
      clientEmail: 'john.carter@example.com',
      clientPhone: '+1 (650) 555-0142',
      description:
        'Modern two-story family residence with white stucco facade, warm oak cladding, black-framed glazing, and landscaped front walkway.',
      bedrooms: 4,
      bathrooms: 3,
      landSize: '6,800 sq ft',
      floorArea: '3,150 sq ft',
      amenities: ['Landscaped Garden', 'Two-Car Garage', 'Smart Climate', 'Outdoor Patio'],
      features: ['White stucco facade', 'Warm oak cladding', 'Floor-to-ceiling glazing'],
      featured: true,
      published: true,
      imageUrl: SEED_IMAGES.oakStreet,
      soldMonth: '',
      createdAt: isoHoursAgo(720),
      updatedAt: isoHoursAgo(3),
    },
    {
      id: 'prop-harbor-loft',
      ownerId,
      code: '102',
      name: 'Harbor Loft 102',
      address: '102 Pier Promenade, Seattle, WA',
      propertyType: 'Apartment',
      moduleType: 'real_estate',
      price: 620000,
      paidAmount: 0,
      status: 'Available',
      paymentStatus: 'Unpaid',
      clientName: '',
      clientEmail: '',
      clientPhone: '',
      description:
        'Sunlit waterfront residential loft with double-height industrial windows, exposed steel beams, and direct harbor promenade access.',
      bedrooms: 2,
      bathrooms: 2,
      landSize: 'Condo Unit',
      floorArea: '1,840 sq ft',
      amenities: ['Waterfront Access', 'Concierge Desk', 'Private Balcony', 'EV Charging'],
      features: ['Double-height ceilings', 'Exposed steel beams', 'Hardwood flooring'],
      featured: true,
      published: true,
      imageUrl: SEED_IMAGES.harborLoft,
      soldMonth: '',
      createdAt: isoHoursAgo(680),
      updatedAt: isoHoursAgo(18),
    },
    {
      id: 'prop-green-villa',
      ownerId,
      code: '103',
      name: 'Green Villa',
      address: '89 Cypress Lane, Austin, TX',
      propertyType: 'Villa',
      moduleType: 'real_estate',
      price: 385000,
      paidAmount: 50000,
      status: 'Reserved',
      paymentStatus: 'Partial',
      clientName: 'Elena Rostova',
      clientEmail: 'elena.r@example.com',
      clientPhone: '+1 (512) 555-0188',
      description:
        'Single-story architectural limestone villa with floor-to-ceiling glass, reflection courtyard pool, and mature privacy hedging.',
      bedrooms: 3,
      bathrooms: 3,
      imageUrl: SEED_IMAGES.greenVilla,
      soldMonth: '',
      createdAt: isoHoursAgo(540),
      updatedAt: isoHoursAgo(26),
    },
    {
      id: 'prop-cedar-duplex',
      ownerId,
      code: '104',
      name: 'Cedar Ridge Duplex',
      address: '12 Cedar Ridge Ave, Portland, OR',
      propertyType: 'Duplex',
      moduleType: 'real_estate',
      price: 540000,
      paidAmount: 540000,
      status: 'Sold',
      paymentStatus: 'Fully Paid',
      clientName: 'David & Maya Lin',
      clientEmail: 'lin.family@example.com',
      clientPhone: '+1 (503) 555-0171',
      description:
        'Two-unit contemporary cedar-and-slate duplex townhome with independent garages, glass balconies, and clean architectural rooflines.',
      bedrooms: 4,
      bathrooms: 3,
      imageUrl: SEED_IMAGES.cedarDuplex,
      soldMonth: thisMonth,
      createdAt: isoHoursAgo(960),
      updatedAt: isoHoursAgo(52),
    },
    {
      id: 'prop-skyline-penthouse',
      ownerId,
      code: '105',
      name: 'Skyline Penthouse',
      address: '900 Summit Tower, Denver, CO',
      propertyType: 'Penthouse',
      moduleType: 'real_estate',
      price: 890000,
      paidAmount: 890000,
      status: 'Sold',
      paymentStatus: 'Fully Paid',
      clientName: 'Horizon Holdings LLC',
      clientEmail: 'acquisitions@horizon.example',
      clientPhone: '+1 (303) 555-0129',
      description:
        'Top-floor residence featuring expansive travertine terrace, frameless glass balustrades, outdoor kitchen, and sweeping skyline horizon.',
      bedrooms: 3,
      bathrooms: 3.5,
      imageUrl: SEED_IMAGES.skylinePenthouse,
      soldMonth: lastMonth,
      createdAt: isoHoursAgo(1440),
      updatedAt: isoHoursAgo(260),
    },
    {
      id: 'prop-maple-retail',
      ownerId,
      code: '106',
      name: 'Maple Court Retail',
      address: '214 Maple Court, Chicago, IL',
      propertyType: 'Commercial',
      moduleType: 'real_estate',
      price: 710000,
      paidAmount: 710000,
      status: 'Sold',
      paymentStatus: 'Fully Paid',
      clientName: 'Atelier North Co.',
      clientEmail: 'leasing@ateliernorth.example',
      clientPhone: '+1 (312) 555-0165',
      description:
        'Boutique limestone commercial retail storefront along a tree-lined avenue with double-height blackened aluminum window bays.',
      bedrooms: 0,
      bathrooms: 2,
      imageUrl: SEED_IMAGES.mapleRetail,
      soldMonth: twoMonthsAgo,
      createdAt: isoHoursAgo(1800),
      updatedAt: isoHoursAgo(500),
    },
  ];
}

export function createSeedLeads(ownerId: string): Lead[] {
  return [
    {
      id: 'lead-seed-1',
      ownerId,
      name: 'John Carter',
      email: 'john.carter@example.com',
      phone: '+1 (650) 555-0142',
      contactType: 'Buyer',
      stage: 'Offer Made',
      source: 'Direct Inquiry',
      propertyId: 'prop-oak-street',
      propertyName: 'Oak Street House',
      budget: 460000,
      notes: 'Pre-approved financing; requested closing timeline of 30 days.',
      preferredDate: '2027-01-06',
      assignedTo: 'Alex Mercer',
      createdAt: isoHoursAgo(120),
      updatedAt: isoHoursAgo(4),
    },
    {
      id: 'lead-seed-2',
      ownerId,
      name: 'Claire Bennett',
      email: 'claire.bennett@example.com',
      phone: '+1 (206) 555-0193',
      contactType: 'Buyer',
      stage: 'Viewing Scheduled',
      source: 'Website Bot',
      propertyId: 'prop-harbor-loft',
      propertyName: 'Harbor Loft 102',
      budget: 650000,
      notes: 'Asked via website widget about waterfront parking and HOA dues.',
      preferredDate: '2027-01-04',
      assignedTo: 'Sarah Chen',
      widgetId: 'est_mercer_demo01',
      botName: 'Mercer Concierge',
      createdAt: isoHoursAgo(36),
      updatedAt: isoHoursAgo(12),
    },
    {
      id: 'lead-seed-3',
      ownerId,
      name: 'Omar Al-Mansoor',
      email: 'omar@crescentcap.example',
      phone: '+1 (415) 555-0177',
      contactType: 'Investor',
      stage: 'New',
      source: 'Website Bot',
      propertyId: '',
      propertyName: '',
      budget: 1200000,
      notes: 'Interested in multi-unit duplexes or boutique retail assets.',
      preferredDate: '',
      assignedTo: 'Unassigned',
      widgetId: 'est_mercer_demo01',
      botName: 'Mercer Concierge',
      createdAt: isoHoursAgo(8),
      updatedAt: isoHoursAgo(8),
    },
    {
      id: 'lead-seed-4',
      ownerId,
      name: 'Hannah Brooks',
      email: 'hannah.b@example.com',
      phone: '+1 (512) 555-0155',
      contactType: 'Seller',
      stage: 'Contacted',
      source: 'Referral',
      propertyId: '',
      propertyName: '',
      budget: 780000,
      notes: 'Looking to list a contemporary 4BR home in West Austin next month.',
      preferredDate: '2027-01-12',
      assignedTo: 'Alex Mercer',
      createdAt: isoHoursAgo(190),
      updatedAt: isoHoursAgo(48),
    },
  ];
}

export function createSeedTransactions(ownerId: string): FinancialTransaction[] {
  return [
    {
      id: 'tx-seed-1',
      ownerId,
      propertyId: 'prop-cedar-duplex',
      propertyName: 'Cedar Ridge Duplex',
      type: 'Sale',
      status: 'Completed',
      amount: 540000,
      partyName: 'David & Maya Lin',
      paymentMethod: 'Wire',
      referenceCode: 'TX-2026-1041',
      notes: 'Full closing settlement received in escrow.',
      idempotencyKey: 'seed-tx-1041',
      occurredAt: isoHoursAgo(52),
      createdAt: isoHoursAgo(52),
    },
    {
      id: 'tx-seed-2',
      ownerId,
      propertyId: 'prop-green-villa',
      propertyName: 'Green Villa',
      type: 'Reservation Deposit',
      status: 'Completed',
      amount: 50000,
      partyName: 'Elena Rostova',
      paymentMethod: 'Bank Transfer',
      referenceCode: 'TX-2026-1039',
      notes: 'Refundable earnest money deposit holding Green Villa for 14 days.',
      idempotencyKey: 'seed-tx-1039',
      occurredAt: isoHoursAgo(26),
      createdAt: isoHoursAgo(26),
    },
    {
      id: 'tx-seed-3',
      ownerId,
      propertyId: 'prop-skyline-penthouse',
      propertyName: 'Skyline Penthouse',
      type: 'Sale',
      status: 'Completed',
      amount: 890000,
      partyName: 'Horizon Holdings LLC',
      paymentMethod: 'Escrow',
      referenceCode: 'TX-2026-0988',
      notes: 'Closed penthouse acquisition.',
      idempotencyKey: 'seed-tx-0988',
      occurredAt: isoHoursAgo(260),
      createdAt: isoHoursAgo(260),
    },
    {
      id: 'tx-seed-4',
      ownerId,
      propertyId: 'prop-maple-retail',
      propertyName: 'Maple Court Retail',
      type: 'Sale',
      status: 'Completed',
      amount: 710000,
      partyName: 'Atelier North Co.',
      paymentMethod: 'Wire',
      referenceCode: 'TX-2026-0912',
      notes: 'Commercial retail storefront closing.',
      idempotencyKey: 'seed-tx-0912',
      occurredAt: isoHoursAgo(500),
      createdAt: isoHoursAgo(500),
    },
  ];
}

export function createDefaultWebsiteBot(ownerId: string, customIndex = 0): WebsiteBotConfig {
  const widgetId =
    ownerId === 'demo-tenant' && customIndex === 0
      ? 'est_mercer_demo01'
      : `est_${ownerId.slice(0, 8).replace(/[^a-zA-Z0-9]/g, '')}_bot${customIndex > 0 ? customIndex + 1 : ''}`;
  return {
    id: customIndex === 0 ? `bot-${ownerId}` : `bot-${ownerId}-${customIndex + 1}`,
    ownerId,
    widgetId,
    botName: customIndex === 0 ? 'Mercer Concierge' : `Mercer Advisor ${customIndex + 1}`,
    description:
      customIndex === 0
        ? 'Primary brokerage website assistant answering listing inquiries and scheduling tours.'
        : 'Dedicated regional listing & viewing booking assistant.',
    welcomeMessage:
      'Hi! Ask me about available listings, pricing, or schedule a private viewing with Mercer Real Estate.',
    brandColor: '#111318',
    avatarUrl: '',
    theme: 'light',
    position: 'bottom-right',
    personality: 'professional',
    aiModel: 'openai/gpt-oss-20b',
    temperature: 0.2,
    businessSummary:
      'Mercer Real Estate Group represents architectural residences, waterfront lofts, and boutique commercial spaces across Palo Alto, Seattle, Austin, and Denver.',
    faqs: [
      {
        id: 'faq-1',
        question: 'How do I schedule a property viewing?',
        answer:
          'Share your name, email, and preferred date in the inquiry form and our team will confirm your private tour within 2 business hours.',
      },
      {
        id: 'faq-2',
        question: 'Do you assist with financing or cash offers?',
        answer:
          'Yes. We coordinate with preferred mortgage lenders and escrow partners for both financed and all-cash closings.',
      },
      {
        id: 'faq-3',
        question: 'Are reservation deposits refundable?',
        answer:
          'Standard earnest money deposits hold a property off-market during inspection and follow the agreed purchase contract terms.',
      },
    ],
    allowedDomains: ['mercerestates.example', 'localhost'],
    enabled: true,
    includeSoldListings: false,
    collectPhone: true,
    bookingEnabled: true,
    domainVerificationStatus: 'verified',
    verifiedDomain: 'localhost',
    verifiedAt: isoHoursAgo(12),
    totalConversations: 14,
    totalMessages: 46,
    totalLeadsCaptured: 2,
    lastActiveAt: isoHoursAgo(8),
    createdAt: isoHoursAgo(300),
    updatedAt: isoHoursAgo(8),
  };
}

export function createSeedWebsiteBots(ownerId: string): WebsiteBotConfig[] {
  const primary = createDefaultWebsiteBot(ownerId, 0);
  if (ownerId !== 'demo-tenant') {
    return [primary];
  }
  const secondary: WebsiteBotConfig = {
    ...createDefaultWebsiteBot(ownerId, 1),
    id: `bot-${ownerId}-rentals`,
    widgetId: 'est_mercer_concierge02',
    botName: 'Waterfront Luxury Desk',
    description: 'Dedicated concierge for waterfront apartments, private tours, and investor inquiries.',
    welcomeMessage: 'Welcome to our Waterfront Desk. Ask about Harbor Loft availability or private viewings.',
    brandColor: '#0F766E',
    theme: 'light',
    position: 'bottom-right',
    personality: 'luxury',
    allowedDomains: ['waterfront.mercerestates.example', 'localhost'],
    enabled: true,
    domainVerificationStatus: 'pending',
    verifiedDomain: '',
    verifiedAt: '',
    totalConversations: 5,
    totalMessages: 14,
    totalLeadsCaptured: 1,
    lastActiveAt: isoHoursAgo(24),
    createdAt: isoHoursAgo(140),
    updatedAt: isoHoursAgo(24),
  };
  return [primary, secondary];
}

export function createSeedVisitorConversations(ownerId: string, widgetId: string): VisitorConversation[] {
  return [
    {
      id: 'vconv-1',
      ownerId,
      widgetId,
      botName: 'Mercer Concierge',
      visitorName: 'Claire Bennett',
      visitorEmail: 'claire.bennett@example.com',
      visitorPhone: '+1 (206) 555-0193',
      visitorDomain: 'mercerestates.example',
      interestedProperty: 'Harbor Loft 102',
      leadCaptured: true,
      createdAt: isoHoursAgo(36),
      updatedAt: isoHoursAgo(35),
      messages: [
        {
          id: 'vm-1',
          role: 'visitor',
          content: 'What waterfront apartments or lofts do you have available?',
          createdAt: isoHoursAgo(36),
        },
        {
          id: 'vm-2',
          role: 'assistant',
          content: 'We currently feature Harbor Loft 102 in Seattle listed at $620,000. Would you like to book a viewing?',
          createdAt: isoHoursAgo(36),
        },
      ],
    },
    {
      id: 'vconv-2',
      ownerId,
      widgetId,
      botName: 'Mercer Concierge',
      visitorName: 'Omar Al-Mansoor',
      visitorEmail: 'omar@crescentcap.example',
      visitorPhone: '+1 (415) 555-0177',
      visitorDomain: 'mercerestates.example',
      interestedProperty: 'Portfolio Investment',
      leadCaptured: true,
      createdAt: isoHoursAgo(8),
      updatedAt: isoHoursAgo(8),
      messages: [
        {
          id: 'vm-3',
          role: 'visitor',
          content: 'Do you work with investors buying multi-unit properties?',
          createdAt: isoHoursAgo(8),
        },
        {
          id: 'vm-4',
          role: 'assistant',
          content:
            'Yes, we represent residential and commercial investors. Share your contact details and budget to connect with an advisor.',
          createdAt: isoHoursAgo(8),
        },
      ],
    },
  ];
}

export function createSeedAuditLogs(ownerId: string): AuditLog[] {
  return [
    {
      id: 'log-seed-1',
      ownerId,
      actor: 'user',
      action: 'sale_completed',
      entityType: 'property',
      entityId: 'prop-cedar-duplex',
      entityName: 'Cedar Ridge Duplex',
      summary: 'Marked Cedar Ridge Duplex as Sold ($540,000, Fully Paid).',
      amount: 540000,
      createdAt: isoHoursAgo(52),
    },
    {
      id: 'log-seed-2',
      ownerId,
      actor: 'user',
      action: 'payment_recorded',
      entityType: 'payment',
      entityId: 'prop-green-villa',
      entityName: 'Green Villa',
      summary: 'Recorded $50,000 reservation deposit from Elena Rostova.',
      amount: 50000,
      createdAt: isoHoursAgo(26),
    },
    {
      id: 'log-seed-3',
      ownerId,
      actor: 'website_bot',
      action: 'lead_captured',
      entityType: 'lead',
      entityId: 'lead-seed-3',
      entityName: 'Omar Al-Mansoor',
      summary: 'Captured new investor inquiry via public Website AI Bot.',
      amount: 0,
      createdAt: isoHoursAgo(8),
    },
    {
      id: 'log-seed-4',
      ownerId,
      actor: 'user',
      action: 'listing_updated',
      entityType: 'property',
      entityId: 'prop-oak-street',
      entityName: 'Oak Street House',
      summary: 'Assigned prospective buyer John Carter to Oak Street House.',
      amount: 0,
      createdAt: isoHoursAgo(3),
    },
  ];
}

export function createSeedMessages(ownerId: string): ChatMessage[] {
  return [
    {
      id: 'msg-welcome',
      ownerId,
      role: 'assistant',
      content:
        'Welcome to ESTSETUP AI Operations. Add listings, record sales, search your portfolio, or update buyers in plain language—for example: "Add a new three-bedroom house in Kandy for 25 million", "Oak Street house sold. Full payment received.", or "Show me all available houses under 30 million."',
      provider: 'system',
      model: 'estsetup-core',
      intent: 'welcome',
      status: 'sent',
      createdAt: isoHoursAgo(1),
    },
  ];
}

export function createInitialUsage(ownerId: string): UsageMetric {
  return {
    ownerId,
    monthKey: getMonthKey(),
    messagesUsed: 0,
    groqCalls: 0,
    openRouterFallbackCalls: 0,
    localPreviewCalls: 0,
    widgetMessagesUsed: 46,
    tokensEstimated: 0,
    updatedAt: new Date().toISOString(),
  };
}
