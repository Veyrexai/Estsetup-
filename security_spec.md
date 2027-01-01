# ESTSETUP Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every organization document at `/organizations/{orgId}` is strictly owned by `orgId == request.auth.uid`.
2. Every subcollection document (`members`, `properties`, `images`, `leads`, `transactions`, `websiteBots`, `visitorConversations`, `chatMessages`, `chatThreads`, `auditLogs`, `usage`) must match `request.auth.uid == orgId` AND `incoming().ownerId == request.auth.uid` (or `orgId` for `members`).
3. `ownerId`, `widgetId` (on bots), and `createdAt` are immutable on update.
4. `auditLogs` are append-only: clients cannot update or delete existing audit records.
5. `websiteBots` enforce bounded `faqs` (<= 20 items) and `allowedDomains` (<= 15 entries), plus strict enums for `theme`, `position`, `personality`, and `domainVerificationStatus`.
6. `visitorConversations` enforce bounded `messages` (<= 60 items) and require parent organization membership (`exists(...)`).
7. Organization owners can only update business profile, AI preferences (`aiSettings`), security preferences (`securitySettings`), and notification toggles; billing tier/pricing fields remain restricted to platform admin (`email_verified == true`).
8. All writes require verified email (`request.auth.token.email_verified == true`), explicit string `.size()` bounds, and valid document ID regex (`^[a-zA-Z0-9_\-]+$`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Cross-tenant read on `/organizations/otherUserUid/websiteBots/bot1` by `attackerUid`.
2. Cross-tenant list on `/organizations/otherUserUid/visitorConversations` by `attackerUid`.
3. Identity spoofing on create: writing `ownerId: "victimUid"` into `/organizations/attackerUid/websiteBots/bot1`.
4. Shadow field injection on websiteBot create: adding `isVerified: true` or `bypassAllowlist: true`.
5. Shadow field injection on organization update: adding `role: "superadmin"` or mutating `monthlyFee: 0`.
6. Negative metrics poisoning: setting `totalMessages: -100` or `temperature: 5` on websiteBot update.
7. Value poisoning: setting `personality: "rogue"` or `theme: "rainbow"` on websiteBot update.
8. Audit log tampering: attempting `update` or `delete` on `/organizations/uid/auditLogs/log1`.
9. Unverified email write: `email_verified: false` creating a chatbot or visitor conversation.
10. ID poisoning: creating `/organizations/uid/websiteBots/invalid$id!with*badchars`.
11. Timestamp forgery: sending a fake past `createdAt` instead of `request.time`.
12. Cross-bot ID reassignment on update: mutating immutable `widgetId` or `ownerId` on an existing `websiteBots` document.

## 3. Business Care AI, Consultations & Customer Success Invariants
1. `carePreferences` and `onboardingState` on `/organizations/{orgId}` validate strict schema allowlists (`digestFrequency in ['realtime', 'daily', 'weekly']`, bounded arrays/strings) and are editable only by verified organization owners (`isVerifiedOwner(orgId)`).
2. `consultations` under `/organizations/{orgId}/consultations/{consultationId}` enforce `orgId == request.auth.uid` on create, immutable `orgId` and `createdAt`, and split update permissions so tenant owners can only adjust `date`, `timeSlot`, `timezone`, `notes`, `status`, and `updatedAt` while platform admins (`buyern16@gmail.com` with verified email) manage `videoMeetingUrl`, `videoProviderConfigured`, and `assignedSpecialist`.
3. `supportCases` under `/organizations/{orgId}/supportCases/{caseId}` enforce `humanVerified == false` on tenant creation, prevent tenant owners from setting `humanVerified: true` or `assignedRep`, and never permit delete (`allow delete: if false`).
4. `errorEvents` under `/organizations/{orgId}/errorEvents/{errorId}` are immutable append-only telemetry records created by verified owners with bounded fields and `occurredAt == request.time`.
5. Attack Payloads Blocked:
   - Tenant attempting to create a pre-verified support case (`humanVerified: true`).
   - Tenant attempting to escalate `assignedRep` or flip `humanVerified` on update.
   - Cross-tenant read/write on `/organizations/otherUid/consultations/*` or `supportCases/*`.
   - Unverified email creating consultations, support cases, or error telemetry.
   - Client attempting to delete support cases, consultations, or error telemetry records.

