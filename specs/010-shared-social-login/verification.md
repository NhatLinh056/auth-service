# Feature 010 verification — 2026-12-12

## PASS

- Prisma schema validated; generated Prisma 7 client from schema, without hand-editing generated files.
- Additive local migration `20261212130000_add_oauth_credential_mode` applied to `auth_service_db`; `prisma migrate status` reported schema up to date. Existing rows default to `APP_CONFIGURED` by SQL.
- Auth Service backend build and frontend build passed. New provider mode UI is included in `auth-service/public/assets/index-B-5XvSp3.js`.
- Auth Service Vitest: 35 files, 466 tests passed after the additional provider-list test.
- SDK: 54 tests passed, build passed, and NestJS quickstart smoke test passed including one-button `/auth/login` flow.
- Shared provider tests cover central credential resolution, missing central secret availability, legacy app-configured isolation, mode switching without clearing stored credentials, signed credential binding and safe same-Meta-App-ID identity linking.

## NOT VERIFIED / remaining gates

- Real Google and Facebook browser login using the Auth Service central clients. The provider consoles must allowlist both local callbacks under `http://localhost:2410`: `/auth/platform/oauth/{provider}/callback` and `/auth/oauth/{provider}/callback`. Public HTTPS callbacks require separate registration later. No external provider console was changed in this implementation.
- Row-by-row audit of current app credentials and branding; no real `.env`, secret or app token was read or printed. Existing apps were left in `APP_CONFIGURED` deliberately.
- Multi-instance/production capacity: current pending OAuth state is process-local. A shared state store or verified sticky-session policy plus load test is required before HA deployment.
- Public deployment and owner browser acceptance remain pending.

## Rollback

For a shared provider, disable it or switch that app to its previously stored `APP_CONFIGURED` pair. This is an additive migration: retain the new column on rollback, and do not delete User, OAuthIdentity or AppUser records. Never silently fall back to another provider client.
