# Feature 010 implementation plan: shared social login with custom opt-in

## Technical context

NestJS/NodeNext backend, React/Vite frontend, PostgreSQL/Prisma 7, existing `OAuthProvider` per app and `ACCOUNT_GOOGLE_*` / `ACCOUNT_FACEBOOK_*` server configuration. `OAuthService` currently reads only per-app credentials; `PlatformOAuthService` reads central credentials. Auth Service owns both callback routes under `AUTH_PUBLIC_URL`; client apps only redirect to Auth Service and receive an app-scoped authorization code. SDK and one-button app integration need no protocol change.

## Constitution check

Maintain exactly eight models and existing ownership/tenant rules. Add only one column to `OAuthProvider`; no identity migration or destructive schema operation. Keep browser-bound signed state, PKCE, redirect allowlist, one-time code, backend AppToken and app-scoped JWT. No email-based User merge, no secret in frontend/logs, no automatic Console SSO. **Gate**: AGENTS.md requires Owner approval of migration scope and safe execution before running it.

## Design

1. **Persist an explicit mode**: Add `OAuthCredentialMode { APP_CONFIGURED, SHARED }` and `OAuthProvider.credentialMode @default(APP_CONFIGURED)`. Existing rows remain `APP_CONFIGURED`, including incomplete legacy rows. `createDefaultProviders` explicitly creates `SHARED` rows for new apps, with `isEnabled` true only when the central pair is healthy. If central config is missing, new row remains disabled and UI gives a remedy. Keep existing app-configured fields untouched when mode changes. The mode identifies credential source, not project ownership or branding.
2. **Single credential resolver**: In `OAuthProvidersService`, resolve selected mode plus readiness on the server. `APP_CONFIGURED` uses its row's ID/Secret; `SHARED` uses the matching `ACCOUNT_*` pair. Reject placeholders/partial pairs. Use the same resolver for owner status, toggles, public provider list and internal OAuth config. Never return central secrets or ID in owner/public API; existing app-configured secret exposure should be removed or masked as part of this UI/API change while preserving update semantics.
3. **Flow isolation**: `OAuthService` keeps app-specific flow/tickets and callback `/auth/oauth/{provider}/callback`; shared mode uses central client pair there. Add both client-app callback URLs to the corresponding Google/Meta allowlists alongside existing Console callbacks. Bind `credentialMode` and a non-secret client identifier/fingerprint to signed state and pending flow, then re-check at callback. Fail closed after provider config or credential rotation. Use shared Google scope `platform:google` and shared Facebook scope `platform:facebook:<central App ID>` so Console and shared app login resolve the same provider identity. `APP_CONFIGURED` retains existing scope rules; link only with verified proof.
4. **Owner UI**: In `AppOAuthSubTab`, show two choices per provider: “Dùng cấu hình Auth Service” (recommended) and “Dùng ID/Secret đã nhập cho app”. Display selected mode, effective readiness and exact Auth Service callback URL. Enable toggle only when selected mode is ready; switching modes does not clear stored app-configured values. Explain that consent branding is defined by the selected Google project or Meta app: two Google clients in one project can have the same brand. Update frontend types, API DTO and quickstart copy. Demo Service and SDK continue to expose only one login action.
5. **Rollout**: First add additive migration with default `APP_CONFIGURED` and verify existing effective availability. Deploy backend mode support before enabling new-app shared defaults/UI; avoid an interval where the UI promises unavailable login. Test local Auth Service on port 2410 with real Google/Meta test users and both callbacks. Compare existing and central client IDs securely to identify duplicate configuration; if the same pair is used, offer explicit owner opt-in to `SHARED` without changing the project or brand. For public deployment, register HTTPS callback URLs, verify Auth Service branding/policies, then run cross-app browser acceptance and load/capacity checks. No production deployment in this plan.

## Main files

- `auth-service/prisma/schema.prisma`, additive migration SQL under `auth-service/prisma/migrations/`
- `auth-service/src/oauth-providers/oauth-providers.service.ts`, `dto/update-oauth-provider.dto.ts`, controller/API tests
- `auth-service/src/auth/oauth.service.ts`, login flow/callback and identity tests; reuse existing Platform OAuth central config policy
- `auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`, `frontend/src/types/provider.types.ts`, quickstart and translations
- `auth-service/.env.example`, `auth-service/README.md`, `auth-client/README.md`; no real `.env` write

## Scale and operations

The number of client apps does not itself require a Google/Meta client per app when Auth Service is the genuine OAuth-facing application. All traffic, provider policy/review, quota and credential rotation then converge on Auth Service. Existing login-flow and OAuth nonce/ticket maps are process-local and capped; multiple Auth Service instances need a shared short-lived state store (or a deliberately verified sticky-session arrangement) before HA claims. Set capacity targets from expected concurrency, test them, observe provider error/rate-limit signals, and document response to central credential outage. App-configured mode permits a separate client or project when operational separation or distinct branding is needed. Google recommends separate projects for distinct brands; the selected project's branding must accurately identify the OAuth-facing service.

## Verification and rollback

Run focused backend tests, typecheck/build, frontend build and local browser flows for two apps, both providers and modes. Include disabled/missing credentials, changed mode during flow, callback mismatch, replay, duplicate email, unsafe Facebook linking and token cross-use. Report real Google/Meta flows as NOT VERIFIED until completed. Rollback disables shared mode for affected apps and restores owner selection; additive column/default stays. Do not delete identities or revert to another OAuth client silently.
