# Research: Provider Provisioning Feasibility & Existing Login Flow

**Checked**: 2026-12-10. Official public API documentation has been reviewed; live Owner test accounts for Google Cloud / Meta Developers were not provided (`NOT VERIFIED`). Zero secrets or credentials are stored in this document.

> **Epistemic Standard (No Documented Public API Found vs. Proven Impossible)**:
> Where official public documentation directs general developers to manual Console / App Dashboard flows and does not expose a documented public creation/secret-retrieval endpoint, this research records **`NOT VERIFIED`** *(no documented public API found)* rather than asserting mathematical impossibility (`UNSUPPORTED` / proven impossible). Private, enterprise, or partner-gated programs that require live Owner credentials or allowlisted Business/Org permissions cannot be confirmed or ruled out without testing under an Owner account. Conversely, specific APIs explicitly documented by the vendor as shut down or scoped to a different product are marked non-applicable with direct evidence.

## Current Repository Baseline

- `AuthClient.beginLogin(redirectUri)` already generates PKCE (`verifier` + S256 `codeChallenge`) and browser `state`, calls `POST /auth/flows` with `X-App-Id`/`X-App-Token` from the backend, and returns `authorizeUrl` (`${authServiceUrl}/?signin=${flowId}`).
- `auth-client/src/nest/auth-callback.controller.ts` exposes `/auth/login` (centralized), `/auth/login/google`, `/auth/login/facebook`, `/auth/callback`, and `/auth/logout`.
- Auth Service `ClientSignIn` (`auth-service/frontend/src/components/auth/ClientSignIn.tsx`) already presents email/password sign-in/registration, platform SSO session continuation, enabled Google/Facebook buttons, and `ACCOUNT_LINK_REQUIRED` proof handling.
- `ApplicationsService.create` already issues `AppID`/`AppToken` owned by `Application.userId`. `AppOAuthSubTab` (`PATCH /applications/:id/auth-methods/:provider`) already supports manual per-app Client ID/Secret entry. Platform credential fallback exists in `OAuthProvidersService.getPlatformCredentials`, which does not satisfy per-app external credential isolation.

---

## T002 — Google Sign-In Web OAuth Client

- **Overall Status**: **`NOT VERIFIED`** *(no documented public API found for general developers; live Owner test account/permissions not tested)*
- **Confirmed Non-Applicable / Shut-Down APIs**:
  - **IAM Workforce OAuth Clients API** (`projects.locations.oauthClients` — [Manage Workforce Identity OAuth apps](https://cloud.google.com/iam/docs/workforce-manage-oauth-app)) is documented strictly for **Workforce Identity Federation** pools (enterprise workforce users signing into Google Cloud / Looker), NOT standard consumer Google Sign-In web clients.
  - **Legacy IAP OAuth Admin API** (`v1.projects.brands.identityAwareProxyClients.create` / `gcloud iap oauth-clients`) was specific to Identity-Aware Proxy (IAP) and is documented as **deprecated and shut down** (announced 2025-01-22, restricted for new projects 2026-01-19, shut down 2026-03-19) in favor of Google-managed IAP clients ([Google Cloud IAP Overview](https://cloud.google.com/iap/docs/concepts-overview)).

### Evidence & Constraints Observed in Public Docs
1. **Manual Console Flow in Public Docs**:
   - Official documentation ([Google Workspace: Create access credentials](https://developers.google.com/workspace/guides/create-credentials) and [Google Identity: Get your Google API client ID](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)) instructs developers to select/create a Google Cloud project in **Google Cloud Console** (`APIs & Services > Credentials > Create Credentials > OAuth client ID > Web application`) and register Authorized Redirect URIs manually.
   - No documented public Google Cloud Resource Manager or IAM REST API for general developers to provision a standard consumer Google Sign-In Web Client ID and retrieve its Client Secret was found in official documentation. Whether a private/partner provisioning surface exists outside public general-developer docs is `NOT VERIFIED`.
2. **Consent Screen, Redirect URI, and Production Gates**:
   - External OAuth consent screens start in **Testing** mode (capped at 100 manually listed Test Users; non-test users receive `Error 403: access_denied`) per [Google OAuth Verification Help](https://support.google.com/cloud/answer/10311615).
   - Switching to **In Production** requires Brand Verification for custom app name/logo and formal App Verification (including review/audit) for sensitive or restricted scopes; production web clients prohibit `localhost` redirect URIs.

---

## T003 — Meta Facebook Login App

- **Overall Status**: **`NOT VERIFIED`** *(no documented public API found for general developers to create a standalone Facebook Login app and retrieve App Secret; live Owner test account/Business Manager permissions not tested)*
- **Confirmed Non-Applicable / Misattributed Graph API Edges**:
  - [Graph API Application Reference](https://developers.facebook.com/docs/graph-api/reference/application/) does not document a general public `POST` endpoint to provision a new Facebook Login App ID + App Secret from scratch.
  - Business Management API edges `/{business_id}/owned_apps` and `/{business_id}/client_apps` manage Business Portfolio asset ownership/claiming relationships (returning `access_status`) and require Business Management Admin permissions rather than acting as a general self-serve Facebook Login app + App Secret exporter for third-party Auth Services. Graph API settings endpoints configure an *already existing* app when authorized with an App Access Token / System User Token.

### Evidence & Constraints Observed in Public Docs
1. **Manual App Dashboard Flow in Public Docs**:
   - Official [Meta Developer Docs](https://developers.facebook.com/docs) guide general developers to register and create apps inside the [Meta App Dashboard](https://developers.facebook.com/apps/) (selecting use cases such as *Facebook Login*), then copy the **App ID** and **App Secret** from **Settings > Basic**.
   - No documented public self-serve API for creating a brand-new Facebook Login app and retrieving its App Secret on behalf of arbitrary Owners was verified in public docs; whether specialized Meta Tech Provider / Business Manager partner capabilities apply under an Owner's verified Business account remains `NOT VERIFIED` without live account testing.
2. **Development Mode vs Live Mode & Review Gates**:
   - Per [Meta App Development Cycles](https://developers.facebook.com/docs/apps/managing-development-cycle), newly created Meta apps start in **Development Mode**, where **only users holding an explicit app role** (Administrator, Developer, Tester) can sign in via Facebook Login; general public users are blocked.
   - Switching to **Live Mode** requires configuring valid **Facebook Login Settings** (Valid OAuth Redirect URIs), a publicly reachable **Privacy Policy URL** (HTTP 200), **User Data Deletion** instructions or callback URL, and passing **App Review** for advanced permissions beyond standard `public_profile` / `email`.

---

## T004 — Provider Decision Matrix & Gate Verdict

| Dimension | Google Sign-In Web OAuth Client | Meta Facebook Login App |
|---|---|---|
| Documented public API to create new client/app | **No documented public API found** (public docs specify Google Cloud Console; IAP OAuth Admin API shut down 2026-03-19; Workforce API is non-consumer) | **No documented public API found** (public docs specify Meta App Dashboard; `owned_apps`/`client_apps` manage Business Portfolio asset ownership, not general app + App Secret export) |
| Documented public API to retrieve Client/App Secret | **No documented public API found** | **No documented public API found** (retrieved manually in App Dashboard > Settings > Basic) |
| Redirect URI & Consent/Product Setup | Authorized Redirect URIs + OAuth Consent Screen configured in Google Cloud Console | Facebook Login product + Valid OAuth Redirect URIs + Privacy Policy + Data Deletion URL in Meta App Dashboard |
| Live-Mode / Public End-User Gates | Starts in **Testing** (max 100 test users; others get `403 access_denied`); **In Production** requires brand/app verification where applicable; no `localhost` in prod | Starts in **Development Mode** (app-role users only); **Live Mode** requires Privacy Policy (HTTP 200), Data Deletion URL, and App Review for advanced scopes |
| Live Owner Account & Permission Verification | **`NOT VERIFIED`** (not proven impossible; no live Owner test account/credentials provided) | **`NOT VERIFIED`** (not proven impossible; no live Owner test account/Business Manager credentials provided) |
| **Phase 0 Gate Verdict** | **`NOT VERIFIED` — BLOCKED (STOP Create Branch)** | **`NOT VERIFIED` — BLOCKED (STOP Create Branch)** |

### Recommendations Presented to Owner
1. **Keep T012 Blocked (`NOT VERIFIED` — Gate Not Passed)**: Per FR-006, FR-007, and `plan.md`, only a `SUPPORTED` verdict backed by verified official APIs, actual permissions, and Owner approval can open the Create branch. Do NOT implement a functioning Create button, backend Create endpoint, or browser-automation workaround.
2. **Option A (Recommended Default — Already Supported)**: Continue using manual per-app credential entry (`AppOAuthSubTab` -> `PATCH /applications/:id/auth-methods/:provider`) with direct console links and copyable Callback/Redirect URIs so App Owners paste their own Google/Meta Client ID & Secret per application.
3. **Option B (Optional Fallback)**: For internal/demo apps that do not require isolated external credentials, retain the existing platform-level credential fallback in `OAuthProvidersService`.
4. **Option C (Future Re-evaluation)**: Reopen T012 only if Owner provides a live test account / Business Manager or GCP project with explicit permissions to test any enterprise/partner API surface, or if Google/Meta later documents a supported public provisioning API, followed by explicit Owner approval of the revised contract.
