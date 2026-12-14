# Feature 012 implementation plan

## Architecture

- Add nullable `AppUser.lastLoginAt DateTime?` through one additive Prisma migration. Existing rows remain null.
- In `OAuthGrantsService.exchange`, after PKCE/code validation, identity resolution and JWT signing succeed, call scoped `SharedIdentityService.recordAppLogin(appUserId, appId)`. Update by membership id and application appId; reject if no row. This covers centralized and direct OAuth exchanges and prevents pre-exchange views from counting as login.
- Return existing AppUser fields plus `lastLoginAt`; no new public endpoint. Add the table column and locale formatting in `AppUsersSubTab`.
- Simplify Quickstart copy and hierarchy without changing SDK behavior; show actual local origin only when running locally, and use neutral address language for deployment.

## Constitution check

Exactly eight models remain. Migration is additive and nullable, with no data reset. AppToken stays server-only; app-scoped code/PKCE/state/redirect checks remain. Existing owner guard remains on AppUser list. No server deployment.

## Files and checks

- `auth-service/prisma/schema.prisma`, `prisma/migrations/.../migration.sql`: field.
- `auth-service/src/auth/shared-identity.service.ts`, `oauth-grants.service.ts`: scoped record after successful exchange.
- `auth-service/src/auth/oauth-grants.service.spec.ts` (new or existing), `applications.service.spec.ts`: success/rejection/API contract.
- `auth-service/frontend/src/types/application.types.ts`, `AppUsersSubTab.tsx`, `QuickstartPage.tsx`, `QuickstartPage.css`: UI.
- Backend unit tests, frontend build/lint, Prisma generate/migration status, local migration only after destination check, diff check.
