# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Widget Domain Bypass | `server/widgetRegistry.ts` | 253 | Empty domain allowlists and arbitrary `*.run.app` origins were accepted unconditionally on widget config, chat, and lead endpoints. | High | Fixed | Removed wildcard `.run.app` and empty-allowlist bypasses; enforced explicit origin/allowlist matching via `evaluateDomainAccess`. |
| Unauthenticated Bot Registration | `server.ts` | 484 | Client chatbot registration accepted anonymous requests for non-demo widget IDs. | High | Fixed | Required a cryptographically verified Firebase ID token on `/api/widget/register` for non-demo bots and enforced owner binding in `registerWidgetSnapshot`. |
| Unprotected Bot Leads & Transcripts | `server.ts` | 781 | Leads and visitor conversation endpoints allowed unauthenticated access to client chatbot records. | High | Fixed | Required Bearer Firebase auth and verified widget ownership on `/api/widget/:widgetId/leads`, `/conversations`, `/verify`, `DELETE /api/widget/:widgetId`, and `/api/security/logs`. |
| SSRF in Domain Verification | `server/widgetRegistry.ts` | 583 | Live website verification could probe internal or cloud metadata IP addresses supplied by a client. | High | Fixed | Added `isSafePublicVerificationHost` to block loopback, RFC-1918 private subnets, `.internal`/`.local`, and `169.254.169.254` metadata hosts before remote fetch. |
| Unsafe Cross-Window `postMessage` | `src/components/PublicWidgetApp.tsx` | 158 | Embedded widget sent close events using wildcard `'*'` target origin. | Medium | Fixed | Validated `http:`/`https:` `hostOrigin` via `getSafeHostOrigin` and targeted only the verified parent origin. |
| Allowlist Disclosure | `server/widgetRegistry.ts` | 226 | Public widget config endpoint exposed the bot's internal `allowedDomains` rules. | Low | Fixed | Added `toSanitizedPublicConfig` to strip `allowedDomains` from `/api/widget/:widgetId/config` responses. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/aiProvider.ts` | Groq and OpenRouter API keys are read strictly from server `process.env` and never bundled into client assets. |
| Multi-Tenant Database Isolation | `firestore.rules` | Every tenant document (`organizations`, `properties`, `leads`, `transactions`, `websiteBots`, `visitorConversations`, `auditLogs`, `usage`) enforces authenticated `isOwner(userId)` rules and validates immutable ownership fields. |
| Spam & Duplicate Lead Protection | `server/widgetRegistry.ts` | Public lead capture validates emails with Zod, rejects invisible honeypot submissions and excessive external links (`400`), rate-limits per IP/widget (`429`), and suppresses duplicate inquiries within 30 minutes (`409`). |
| CSV Formula Injection Protection | `src/lib/reportExport.ts` | `sanitizeCsvCell` prefixes dangerous leading characters (`=`, `+`, `-`, `@`, `\t`) with an apostrophe while escaping RFC-4180 quotes and newlines. |

## PoC Verification

### 1. Cross-Origin & Wildcard `.run.app` Widget Bypass Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Domain Access Control |
| Impact | High |
| Affected File | `server/widgetRegistry.ts:253` |
| Test Scenario | `GET /api/widget/est_mercer_demo01/config` and `POST /api/widget/est_mercer_demo01/chat` sent with `Origin: https://attacker.run.app` or from an unlisted domain |

#### How It Was Fixed
Removed the unconditional `.run.app` suffix acceptance and empty-allowlist fallback in `evaluateDomainAccess`, requiring an exact, `www.`-normalized, or explicitly configured wildcard domain match (plus local development preview only for `localhost`/`127.0.0.1` in non-production).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Untrusted request arrives at `/api/widget/:widgetId/config` or `/chat` (`server.ts:577`, `625`) | `evaluateDomainAccess` extracts and normalizes `Origin` |
| 2 | `server/widgetRegistry.ts:299` checks `normalizedAllowlist` rules | `attacker.run.app` fails rule check |
| 3 | Route logs `domain_blocked` security event and returns HTTP `403` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unauthorized domains—including arbitrary `.run.app` subdomains—receive HTTP `403` and cannot load widget config, invoke AI inference, or submit leads.

---

### 2. Unauthenticated Non-Demo Bot Registration & Cross-Tenant Reads Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authentication & Ownership Check |
| Impact | High |
| Affected File | `server.ts:509`, `server.ts:799` |
| Test Scenario | Unauthenticated `POST /api/widget/register` or `GET /api/widget/custom_client_bot/leads` without a valid owner Firebase Bearer token |

#### How It Was Fixed
Enforced `verifyBearerToken` on non-demo widget creation/updates, deletion, verification, lead retrieval, and visitor conversation retrieval, binding every non-demo widget to `verified.uid`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request without Bearer token hits `server.ts:509` or `server.ts:799` | `!verified && !isDemo` evaluates true |
| 2 | Server immediately returns HTTP `401` before accessing or mutating `store.widgets` / `store.leads` | Request rejected |
| 3 | Valid token from another tenant hits `ownerUid !== verified.uid` (`server.ts:805`, `server/widgetRegistry.ts:120`) | **Handled Safely (HTTP 403)** |

#### Conclusion
**Fix Verified** - Client chatbots and their captured leads/transcripts are strictly isolated to their authenticated owner UID.

---

### 3. SSRF Prevention in Live Website Verification

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery (SSRF) |
| Impact | High |
| Affected File | `server/widgetRegistry.ts:583` |
| Test Scenario | `POST /api/widget/:widgetId/verify` with `domain: "169.254.169.254"` or `"10.0.0.5"` |

#### How It Was Fixed
Added `isSafePublicVerificationHost` before any outbound `fetch`, rejecting RFC-1918 subnets, loopback/link-local metadata IPs (`169.254.x.x`), `.internal`/`.local` suffixes, and invalid hostnames.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `{ domain: "169.254.169.254" }` enters `verifyWidgetInstallation` (`server/widgetRegistry.ts:627`) | Normalized to `169.254.169.254` |
| 2 | `isSafePublicVerificationHost` matches `/^169\.254\./` at line 589 | Returns `{ safe: false }` |
| 3 | `verifyWidgetInstallation` returns early without issuing any outbound HTTP request | **Handled Safely** |

#### Conclusion
**Fix Verified** - Internal network and cloud metadata endpoints cannot be probed via domain verification.
