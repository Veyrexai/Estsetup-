export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'AED' | 'CAD';
export type AssetModule = 'real_estate' | 'hotel';
export type PropertyType =
  | 'House'
  | 'Villa'
  | 'Apartment'
  | 'Duplex'
  | 'Penthouse'
  | 'Commercial'
  | 'Land'
  | 'Hotel Room';
export type PropertyStatus = 'Available' | 'Reserved' | 'Sold';
export type PaymentStatus = 'Unpaid' | 'Partial' | 'Fully Paid';

export type MemberRole = 'owner' | 'admin' | 'agent';
export type MemberStatus = 'active' | 'invited' | 'suspended';
export type SubscriptionStatus = 'active' | 'trial' | 'past_due' | 'suspended';

export type LeadStage = 'New' | 'Contacted' | 'Viewing Scheduled' | 'Offer Made' | 'Won' | 'Lost';
export type LeadSource = 'Website Bot' | 'Direct Inquiry' | 'Referral' | 'AI Chat' | 'Portal';
export type ContactType = 'Buyer' | 'Seller' | 'Investor' | 'Tenant';

export type TransactionType = 'Sale' | 'Reservation Deposit' | 'Installment Payment' | 'Refund' | 'Commission';
export type TransactionStatus = 'Completed' | 'Pending' | 'Cancelled';

export type ChatProvider = 'groq' | 'openrouter' | 'local_preview' | 'system' | 'user';
export type ChatMessageStatus =
  | 'sent'
  | 'executed'
  | 'awaiting_confirmation'
  | 'cancelled'
  | 'error';

export type AuditActor = 'user' | 'ai_groq' | 'ai_openrouter' | 'local_preview' | 'website_bot' | 'platform_admin';
export type AuditEntityType =
  | 'property'
  | 'payment'
  | 'lead'
  | 'transaction'
  | 'member'
  | 'website_bot'
  | 'settings'
  | 'subscription'
  | 'system';

export type BotPersonality = 'professional' | 'friendly' | 'concise' | 'luxury';
export type WidgetTheme = 'light' | 'dark';
export type WidgetPosition = 'bottom-right' | 'bottom-left';
export type DomainVerificationStatus = 'pending' | 'verified' | 'failed';

export interface OrganizationAiSettings {
  defaultProvider: 'groq' | 'openrouter';
  groqModel: string;
  openRouterModel: string;
  defaultTemperature: number;
  monthlyMessageLimit: number;
}

export interface OrganizationSecuritySettings {
  enforceDomainAllowlist: boolean;
  requireOriginHeader: boolean;
  spamProtectionEnabled: boolean;
}

export interface Organization {
  id: string;
  ownerId: string;
  businessName: string;
  ownerName: string;
  contactEmail: string;
  contactPhone: string;
  currency: CurrencyCode;
  timezone: string;
  assetModule: AssetModule;
  planName: string;
  subscriptionStatus?: SubscriptionStatus;
  setupFee: number;
  monthlyFee: number;
  includedMessages: number;
  overagePerMessage: number;
  notifySales: boolean;
  notifyPayments: boolean;
  notifyUsage: boolean;
  aiSettings?: OrganizationAiSettings;
  securitySettings?: OrganizationSecuritySettings;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationMember {
  id: string;
  orgId: string;
  userId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PropertyImageItem {
  id: string;
  url: string;
  isCover: boolean;
  name: string;
  sizeBytes: number;
  contentType: string;
  storageBackend?: 'supabase' | 'firestore' | 'indexeddb' | 'external' | 'bundled';
  storagePath?: string;
  createdAt: string;
}

export interface Property {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  address: string;
  propertyType: PropertyType;
  moduleType: AssetModule;
  price: number;
  paidAmount: number;
  status: PropertyStatus;
  paymentStatus: PaymentStatus;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  sellerName?: string;
  sellerEmail?: string;
  sellerPhone?: string;
  description: string;
  imageUrl: string;
  imageCount?: number;
  soldMonth: string; // YYYY-MM or ''
  createdAt: string;
  updatedAt: string;
}

export type PropertyDraft = Omit<Property, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export interface Lead {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  phone: string;
  contactType: ContactType;
  stage: LeadStage;
  source: LeadSource;
  propertyId: string;
  propertyName: string;
  budget: number;
  notes: string;
  preferredDate: string;
  assignedTo: string;
  widgetId?: string;
  botName?: string;
  createdAt: string;
  updatedAt: string;
}

export type LeadDraft = Omit<Lead, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>;

export interface FinancialTransaction {
  id: string;
  ownerId: string;
  propertyId: string;
  propertyName: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: number;
  partyName: string;
  paymentMethod: 'Bank Transfer' | 'Wire' | 'Card' | 'Check' | 'Cash' | 'Escrow';
  referenceCode: string;
  notes: string;
  idempotencyKey: string;
  occurredAt: string;
  createdAt: string;
}

export type TransactionDraft = Omit<FinancialTransaction, 'id' | 'ownerId' | 'createdAt'>;

export interface WebsiteBotFaq {
  id: string;
  question: string;
  answer: string;
}

export interface WebsiteBotConfig {
  id: string;
  ownerId: string;
  widgetId: string;
  botName: string;
  description?: string;
  welcomeMessage: string;
  brandColor: string;
  avatarUrl?: string;
  theme?: WidgetTheme;
  position?: WidgetPosition;
  personality?: BotPersonality;
  aiModel?: string;
  temperature?: number;
  businessSummary: string;
  faqs: WebsiteBotFaq[];
  allowedDomains: string[];
  enabled: boolean;
  includeSoldListings: boolean;
  collectPhone: boolean;
  bookingEnabled: boolean;
  domainVerificationStatus?: DomainVerificationStatus;
  verifiedDomain?: string;
  verifiedAt?: string;
  totalConversations: number;
  totalMessages: number;
  totalLeadsCaptured: number;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface VisitorConversationMessage {
  id: string;
  role: 'visitor' | 'assistant';
  content: string;
  createdAt: string;
}

export interface VisitorConversation {
  id: string;
  ownerId: string;
  widgetId: string;
  botName?: string;
  visitorName: string;
  visitorEmail: string;
  visitorPhone?: string;
  visitorDomain: string;
  interestedProperty?: string;
  leadCaptured: boolean;
  messages: VisitorConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicPropertyListing {
  id: string;
  code: string;
  name: string;
  address: string;
  propertyType: PropertyType;
  price: number;
  status: PropertyStatus;
  description: string;
  imageUrl: string;
}

export interface PublicWidgetSnapshot {
  widgetId: string;
  botName: string;
  description?: string;
  welcomeMessage: string;
  brandColor: string;
  avatarUrl?: string;
  theme?: WidgetTheme;
  position?: WidgetPosition;
  personality?: BotPersonality;
  aiModel?: string;
  temperature?: number;
  businessSummary: string;
  businessName: string;
  currency: CurrencyCode;
  faqs: WebsiteBotFaq[];
  allowedDomains: string[];
  enabled: boolean;
  collectPhone: boolean;
  bookingEnabled: boolean;
  monthlyMessageLimit?: number;
  publicListings: PublicPropertyListing[];
  updatedAt: string;
}

export type StructuredToolName =
  | 'search_properties'
  | 'create_property'
  | 'update_property'
  | 'update_property_status'
  | 'search_contacts'
  | 'create_lead'
  | 'record_transaction'
  | 'record_payment'
  | 'get_business_summary';

export type ProposedOperationType =
  | 'mark_sold'
  | 'mark_reserved'
  | 'mark_available'
  | 'add_property'
  | 'update_price'
  | 'update_property'
  | 'record_payment'
  | 'record_transaction'
  | 'create_lead'
  | 'update_client'
  | 'delete_property'
  | 'query_properties'
  | 'query_contacts'
  | 'query_revenue';

export interface ProposedOperation {
  type: ProposedOperationType;
  toolName?: StructuredToolName;
  idempotencyKey?: string;
  propertyId?: string;
  propertyName?: string;
  code?: string;
  address?: string;
  propertyType?: PropertyType;
  price?: number;
  paymentAmount?: number;
  paymentStatus?: PaymentStatus;
  status?: PropertyStatus;
  clientName?: string;
  clientEmail?: string;
  clientPhone?: string;
  description?: string;
  filterStatus?: PropertyStatus;
  // Lead / contact tool fields
  leadName?: string;
  leadEmail?: string;
  leadPhone?: string;
  contactType?: ContactType;
  budget?: number;
  preferredDate?: string;
  notes?: string;
  // Transaction tool fields
  transactionType?: TransactionType;
  paymentMethod?: FinancialTransaction['paymentMethod'];
  referenceCode?: string;
  requiresConfirmation: boolean;
  confirmationReason?: string;
  summary: string;
}

export interface ChatConversation {
  id: string;
  ownerId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  conversationId?: string;
  role: 'user' | 'assistant';
  content: string;
  provider: ChatProvider;
  model: string;
  intent: string;
  toolName?: StructuredToolName;
  status: ChatMessageStatus;
  proposedOperation?: ProposedOperation;
  retryPrompt?: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  actor: AuditActor;
  action: string;
  entityType: AuditEntityType;
  entityId: string;
  entityName: string;
  summary: string;
  amount: number;
  createdAt: string;
}

export interface UsageMetric {
  ownerId: string;
  monthKey: string;
  messagesUsed: number;
  groqCalls: number;
  openRouterFallbackCalls: number;
  localPreviewCalls: number;
  widgetMessagesUsed?: number;
  tokensEstimated: number;
  updatedAt: string;
}

export interface AIStatusResponse {
  groqConfigured: boolean;
  openRouterConfigured: boolean;
  groqModel: string;
  openRouterModel: string;
  activeProvider: 'groq' | 'openrouter' | 'none';
  supabaseConfigured: boolean;
  message: string;
}

export interface ProviderHealthEntry {
  id: string;
  timestamp: string;
  agentContext: 'internal' | 'public_widget';
  provider: 'groq' | 'openrouter';
  model: string;
  status: 'ok' | 'fallback' | 'error';
  latencyMs: number;
  tokensEstimated: number;
  errorMessage?: string;
}

export interface PlatformOrgSummary {
  id: string;
  businessName: string;
  ownerName: string;
  contactEmail: string;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  monthlyFee: number;
  includedMessages: number;
  messagesUsed: number;
  widgetCount: number;
  propertyCount: number;
  leadsCount: number;
  lastActiveAt: string;
}

export interface AdminOverviewResponse {
  authorized: boolean;
  platformAdminsConfigured: boolean;
  pricing: {
    planName: string;
    setupFee: number;
    monthlyFee: number;
    includedMessages: number;
    overagePerMessage: number;
  };
  providerHealth: {
    groqConfigured: boolean;
    openRouterConfigured: boolean;
    groqModel: string;
    openRouterModel: string;
    totalRequests: number;
    fallbackCount: number;
    errorCount: number;
    avgLatencyMs: number;
    recentEvents: ProviderHealthEntry[];
  };
  domains: Array<{
    host: string;
    role: string;
    status: 'ready' | 'redirect' | 'pending_dns';
    description: string;
  }>;
  estimatedInfraCostMonthly: number;
}

export interface MonthlyTimelinePoint {
  month: string;
  label: string;
  revenue: number;
  cumulativeRevenue: number;
  portfolioValue: number;
  propertyCount: number;
  soldCount: number;
}

export interface PortfolioStats {
  totalProperties: number;
  availableProperties: number;
  reservedProperties: number;
  soldProperties: number;
  totalPortfolioValue: number;
  activeInventoryValue: number;
  soldVolumeValue: number;
  collectedPayments: number;
  monthlyRevenue: number;
  outstandingReceivables: number;
  soldThisMonthCount: number;
  statusBreakdown: Array<{ name: PropertyStatus; count: number; value: number }>;
  revenueByMonth: Array<{ month: string; label: string; revenue: number; count: number }>;
  typeBreakdown: Array<{ name: string; count: number; value: number }>;
}

export interface BusinessInsight {
  id: string;
  headline: string;
  detail: string;
  tone: 'positive' | 'neutral' | 'attention';
}

export type AppRoute =
  | 'home'
  | 'chatbots'
  | 'bot'
  | 'conversations'
  | 'leads'
  | 'install'
  | 'profile'
  | 'portfolio'
  | 'chat'
  | 'transactions'
  | 'analytics'
  | 'team'
  | 'admin';

export type WorkspaceMode = 'demo' | 'cloud';
export type SurfaceMode = 'landing' | 'workspace' | 'widget';
