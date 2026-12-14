# Feature 010 tasks

**Status**: Planned; no code or migration executed.

## Phase 1 — Foundation

- [ ] T001 Confirm current Console and client callback URLs, central credential readiness, and existing provider rows; identify whether existing client IDs belong to the same provider project/Meta app without exposing secrets (`auth-service/src/auth/oauth-public-url.ts`, `auth-service/src/oauth-providers/oauth-providers.service.ts`).
- [x] T002 Owner requested implementation after reviewing the additive migration plan; validated schema and SQL before applying to local database (`auth-service/prisma/schema.prisma`, `auth-service/prisma/migrations/`). No backup was created; the change adds only an enum and a column with a legacy-preserving default.
- [x] T003 Add enum/column defaulting legacy rows to `APP_CONFIGURED`; migration applied to local DB and schema validated (`auth-service/prisma/schema.prisma`, `auth-service/prisma/migrations/`). Existing availability is covered by service tests; row-by-row DB audit remains for T001.

## Phase 2 — Story 1 (P1): new app uses shared login

**Independent test**: Create an app without custom provider credentials; complete a real one-button login via Auth Service and receive only that app's token.

- [x] T004 Add central-credential readiness and effective-config resolution; shared secrets never appear in API (`auth-service/src/oauth-providers/oauth-providers.service.ts`, focused tests).
- [x] T005 Create new-app provider rows as `SHARED`, enabled only when selected central provider is ready; preserve existing rows (`auth-service/src/oauth-providers/oauth-providers.service.ts`, provider service tests).
- [x] T006 Bind selected mode/client to state, exchange provider code via selected client, and use canonical shared identity scope; reject config changes mid-flow (`auth-service/src/auth/oauth.service.ts`, focused tests).
- [ ] T007 Verify app-scoped code/token, PKCE, redirect allowlist, replay and fresh login selection across two apps (`auth-service/src/auth/login-flow.service.spec.ts`, OAuth tests, SDK smoke test).

## Phase 3 — Story 2 (P1): own credentials and owner UI

**Independent test**: Existing app configuration is unchanged; owner switches a provider between shared/app-configured modes, sees correct availability and consent client without losing stored fields. Same Google project may retain the same brand.

- [x] T008 Extend validated update DTO/API and toggle rules for explicit mode; reject incomplete selected credentials and never silently fall back (`auth-service/src/oauth-providers/dto/update-oauth-provider.dto.ts`, service/controller tests).
- [x] T009 Add mode selector, readiness and callback/branding guidance that distinguishes credential source from project brand; mask secrets and update client types (`auth-service/frontend/src/components/features/applications/AppOAuthSubTab.tsx`, `auth-service/frontend/src/types/provider.types.ts`).
- [x] T010 Update quickstart and docs: one login button, central default, app-configured option and provider callback setup (`auth-service/frontend/src/components/features/quickstart/QuickstartPage.tsx`, `auth-service/README.md`, `auth-client/README.md`).

## Phase 4 — Story 3 (P2): identity and rollout

**Independent test**: Two apps, Console and both modes retain identity/linking policy; public checklist identifies remaining verification gates.

- [x] T011 Test shared Google/Facebook identity scopes, existing account linking, email collisions and custom Meta isolation (`auth-service/src/auth/shared-identity.platform.spec.ts`, OAuth tests).
- [ ] T012 Register both Console and client OAuth callback URLs in Google/Meta test configuration; run real local browser login on port 2410 and record PASS or NOT VERIFIED without secrets (`specs/010-shared-social-login/verification.md`).
- [ ] T013 Measure expected concurrent flow capacity; decide shared ephemeral state or verified sticky sessions before multi-instance production, then test failure/replay behavior (`specs/010-shared-social-login/verification.md`).
- [ ] T014 Build backend/frontend, run focused tests and SDK smoke tests; review rollout and rollback evidence with Owner (`specs/010-shared-social-login/verification.md`).

## Dependencies and delivery

T001 → T002 → T003 → T004/T005 → T006/T007 → T008/T009/T010 → T011/T012/T013/T014. The MVP is T001–T007; app-configured mode and legacy compatibility are required before broad rollout. Independent UI/documentation tasks can proceed after the API contract is fixed. No task is marked complete without execution evidence.
