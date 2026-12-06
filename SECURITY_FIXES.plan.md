# Security Fixes Implementation Plan - Drako House

## Source: Comprehensive Audit Report (Fases 1-2)
## Target: Production-ready security baseline (score 85+)

---

## Milestones

### M1: Quick Wins (Week 1 - Days 1-2)
- [ ] **M1.1** Fix VAPID key placeholder → environment variable
- [ ] **M1.2** Add rate limiting to `/api/notificar` (10 req/min/IP)
- [ ] **M1.3** Add Content-Security-Policy headers via `vercel.json`
- [ ] **M1.4** Move inline scripts to external modules (enable strict CSP)
- [ ] **M1.5** Remove `console.log` from production code

### M2: XSS Elimination (Week 1 - Days 3-5)
- [ ] **M2.1** Audit all `innerHTML` usages in `script.js` (15+ locations)
- [ ] **M2.2** Replace `innerHTML` with safe `el()` factory from `utils.js`
- [ ] **M2.3** Add DOMPurify fallback for any remaining dynamic HTML
- [ ] **M2.4** Add CSP `script-src 'self'` (no `'unsafe-inline'`)

### M3: Firebase Hardening (Week 2)
- [ ] **M3.1** Implement Firebase Custom Claims for admin role
- [ ] **M3.2** Update database rules to check `auth.token.admin === true`
- [ ] **M3.3** Migrate images from base64 in RTDB → Firebase Storage
- [ ] **M3.4** Add pagination to `clientes` listener (limitToLast(50))
- [ ] **M3.5** Sanitize FCM token key for Firebase path safety

### M4: Test Coverage & CI/CD (Week 3)
- [ ] **M4.1** Add TypeScript + Vite build pipeline
- [ ] **M4.2** Replace custom DOM mock with Playwright E2E
- [ ] **M4.3** Achieve 80%+ coverage (unit + integration + E2E)
- [ ] **M4.4** GitHub Actions CI pipeline (test + lint + typecheck)

---

## User Journeys & Acceptance Criteria

### J1: VAPID Key Configuration
**As a** DevOps engineer  
**I want** the VAPID key loaded from Vercel environment variables  
**So that** push notifications work in production without code changes  

**Acceptance Criteria:**
- [ ] `push.js` reads `VAPID_KEY` from `import.meta.env.VAPID_KEY`
- [ ] Fallback to placeholder only in development
- [ ] Vercel deployment succeeds with env var set
- [ ] Push notifications work end-to-end

### J2: Rate Limited Notification API
**As a** system owner  
**I want** `/api/notificar` rate limited to 10 requests/minute per IP  
**So that** FCM quota cannot be exhausted by malicious actors  

**Acceptance Criteria:**
- [ ] `@vercel/rate-limit` or custom limiter added
- [ ] 11th request in 60s returns 429 with `Retry-After` header
- [ ] Legitimate traffic (1 req/order) unaffected
- [ ] Test verifies rate limit enforcement

### J3: CSP Headers Active
**As a** security engineer  
**I want** Content-Security-Policy headers on all responses  
**So that** XSS impact is mitigated even if vulnerabilities exist  

**Acceptance Criteria:**
- [ ] `vercel.json` includes CSP header for all routes
- [ ] `script-src 'self' https://www.gstatic.com` (no `'unsafe-inline'`)
- [ ] Inline scripts moved to external modules
- [ ] CSP report-only mode validates no violations

### J4: XSS-Free Client Rendering
**As a** user  
**I want** all dynamic content rendered safely  
**So that** my session cannot be hijacked via malicious product data  

**Acceptance Criteria:**
- [ ] Zero `innerHTML` assignments with user-controlled data
- [ ] All rendering uses `utils.js:el()` factory (textContent-based)
- [ ] DOMPurify used for any legacy HTML injection points
- [ ] Test suite includes XSS attempt vectors

### J5: Admin Auth via Custom Claims
**As an** admin  
**I want** my admin status verified via ID token claims  
**So that** role changes take effect immediately without re-login  

**Acceptance Criteria:**
- [ ] Backend sets `admin: true` custom claim on admin users
- [ ] `admin.js` checks `user.getIdTokenResult().claims.admin`
- [ ] Database rules check `auth.token.admin === true`
- [ ] Role revocation works without sign-out

### J6: Images in Firebase Storage
**As a** restaurant owner  
**I want** product images stored in Firebase Storage with CDN  
**So that** bandwidth costs are low and images load fast  

**Acceptance Criteria:**
- [ ] Upload flow: file → Firebase Storage → download URL saved in RTDB
- [ ] No base64 images in RTDB (`produtos/{id}.foto` = URL)
- [ ] `utils-imagem.js` updated for Storage upload
- [ ] Existing base64 images migrated

---

## Test Mapping (Plan Task → Test Target)

| Task | Test File | Test Type | RED Command |
|------|-----------|-----------|-------------|
| M1.1 | `tests/security/vapid-key.test.mjs` | unit | `npm test -- vapid-key` |
| M1.2 | `tests/api/rate-limit.test.mjs` | integration | `npm test -- rate-limit` |
| M1.3 | `tests/security/csp-headers.test.mjs` | integration | `npm test -- csp-headers` |
| M2.1 | `tests/security/xss-audit.test.mjs` | unit | `npm test -- xss-audit` |
| M2.2 | `tests/client/safe-rendering.test.mjs` | unit | `npm test -- safe-rendering` |
| M3.1 | `tests/auth/custom-claims.test.mjs` | integration | `npm test -- custom-claims` |
| M3.3 | `tests/storage/image-upload.test.mjs` | integration | `npm test -- image-upload` |
| M3.4 | `tests/admin/pagination.test.mjs` | unit | `npm test -- pagination` |

---

## Evidence Report Location
`docs/releases/v1.1.0/SECURITY_FIXES.tdd.md`

---

## Validation Commands (Whitelisted)
- `npm test` - Run test suite
- `npm run lint` - ESLint (when added)
- `npx tsc --noEmit` - TypeScript check (when added)
- `npx playwright test` - E2E tests (when added)

---

## Risk Notes
- **M3.1/M3.2** require Firebase Admin SDK backend (Cloud Function or local script)
- **M3.3** requires data migration for existing base64 images
- **M1.3/M1.4** must be done together (CSP breaks with inline scripts)
- All changes must maintain backward compatibility with current Firebase data structure