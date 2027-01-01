# ESTSETUP Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every organization document at `/organizations/{orgId}` is strictly owned by `orgId == request.auth.uid`.
2. Every subcollection document (`properties`, `chatMessages`, `auditLogs`, `usage`) must match `request.auth.uid == orgId` AND `incoming().ownerId == request.auth.uid`.
3. `ownerId` and `createdAt` are immutable on update.
4. `auditLogs` are append-only: clients cannot update or delete existing audit records.
5. All string fields enforce explicit `size()` limits and valid document IDs match `^[a-zA-Z0-9_\\-]+$`.
6. Financial fields (`price`, `paidAmount`, `setupFee`, `monthlyFee`, `overagePerMessage`, `amount`) must be valid non-negative numbers.
7. Subscription billing fields cannot be lowered or mutated to bypass pricing constraints by arbitrary non-owner accounts; owner can only update safe profile/notification/business fields (pricing fields locked on client updates).
8. Email verification (`request.auth.token.email_verified == true`) is required for all writes.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. Cross-tenant read on `/organizations/otherUserUid/properties/p1` by `attackerUid`.
2. Cross-tenant list on `/organizations/otherUserUid/properties` by `attackerUid`.
3. Identity spoofing on create: writing `ownerId: "victimUid"` into `/organizations/attackerUid/properties/p1`.
4. Shadow field injection on property create: adding `isVerified: true` or `adminOverride: true`.
5. Shadow field injection on organization update: adding `role: "superadmin"`.
6. Negative price poisoning: setting `price: -50000` on property create/update.
7. Value poisoning: setting `status: "Free"` or `price: "four hundred"` on property update.
8. Audit log tampering: attempting `update` or `delete` on `/organizations/uid/auditLogs/log1`.
9. Unverified email write: `email_verified: false` creating a property.
10. ID poisoning: creating `/organizations/uid/properties/invalid$id!with*badchars`.
11. Timestamp forgery: sending a fake past `createdAt` instead of `request.time`.
12. Ownership reassignment on update: changing `ownerId` from `uid` to `otherUid`.
