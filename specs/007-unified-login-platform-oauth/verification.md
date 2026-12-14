# Feature 007 verification — 2026-12-12

## Implemented and checked

- Console and client sign-in share the card, credentials form, provider buttons, and account-link proof panel. Console OAuth uses separate `ACCOUNT_*` credentials and a platform session. Client applications keep their own credentials and one-button `/auth/login` flow.
- Console OAuth uses browser-bound state, browser PKCE, Google upstream PKCE, a single-use confirmation code, bounded in-memory pending state, and platform-only account linking. Facebook-first accounts use private `@oauth.invalid` email, with `emailVerifiedAt = null` and public `email: null`.
- Console account page supports linking providers with an existing platform session. SDK and Demo accept nullable email. Demo distinguishes an authenticated session from verified email.
- Frontend production build was written to `auth-service/public/`. The SDK tarball was packed to `auth-service/public/sdk/auth-service-client-1.1.0.tgz`, reinstalled in Demo, and confirmed by the installed TypeScript declaration.

## Automated evidence

| Check | Result |
| --- | --- |
| `auth-service`: `vitest run src` | PASS — 34 files, 454 tests |
| `auth-client`: `npm test` | PASS — 2 files, 54 tests |
| `demo-service`: `vitest run src` | PASS — 7 files, 54 tests |
| `auth-service`, `auth-client`, `demo-service`: `npm run build` | PASS |
| `auth-service/frontend`: `npm run build` | PASS — Vite bundle generated; size warning for 522.13 kB JS chunk |
| `auth-service`: `npm run lint` | PASS |
| `auth-service/frontend`: `npm run lint` | PASS with existing React warnings; exit code 0 |
| `git diff --check` for source paths | PASS — no whitespace errors; Git reports line-ending conversion notices |

## Outstanding acceptance

- **NOT RUN:** PostgreSQL E2E tests and read-only legacy Facebook audit. `DATABASE_URL` is unset in the current shell and the Docker daemon is unavailable, so no dedicated test database was confirmed. Tests must not run against development or production data.
- **NOT VERIFIED:** live Google/Facebook login with real provider accounts and public HTTPS callbacks; browser validation at 320 px, 375 px, and desktop sizes.
- Remaining open tasks in `tasks.md` include broader E2E/security regressions, full null-email UI audit, and browser acceptance. Feature 007 is **not closed**.
- Production use of this in-memory OAuth state requires one Auth Service process. Multi-instance deployment needs shared, atomic short-lived state before scaling out.
- The new test files are explicitly unignored in `.gitignore`. This verification file is marked intent-to-add because the local `.git/info/exclude` hides `specs/`; no commit or push was made.

## 2026-12-12 live sign-in follow-up

- Live `GET /auth/platform/oauth/providers` returned both providers enabled. `POST /begin` returned 201 for both. `GET /start` returned 302 to Google/Facebook with a browser-bound cookie; Google included upstream PKCE.
- The live Google request uses `http://localhost:3000/auth/platform/oauth/google/callback`. The Owner reported Google `Error 400: redirect_uri_mismatch`. This is an OAuth client allowlist mismatch in Google Cloud; the callback must be registered there exactly. **Live Google login remains NOT VERIFIED.**
- Facebook reached `ACCOUNT_LINK_REQUIRED` because an existing Auth Service account claims the same email. The UI text was shortened and now directs OAuth-only users to sign in with their original method and link Facebook in Account. This does not waive proof of account ownership. **Live Facebook completion remains NOT VERIFIED.**
## 2026-12-12 Auth Service Google credential cutover — partial evidence

- Owner confirmed the previously configured `ACCOUNT_*` values belong to a different seeded application and supplied a newly created Google pair specifically for Auth Service. No credential values are recorded here.
- Read-only database audit: neither previous `ACCOUNT_GOOGLE_*` nor previous `ACCOUNT_FACEBOOK_*` pair matched any current `OAuthProvider` row. The seeded application currently appears as `Demo Service` and has independently configured provider rows. This audit did not change database records. It does not establish whether an external AppSeed account uses the old pair outside this database.
- Local ignored `auth-service/.env`: replaced only the two `ACCOUNT_GOOGLE_*` values with the new Auth Service pair and added `AUTH_PUBLIC_URL=http://localhost:3000`; `ACCOUNT_FACEBOOK_*` remained unchanged. `auth-service/.env` is ignored by Git and no secret was added to tracked files.
- Restarted the Auth Service process at port 3000. Fresh `GET /auth/platform/oauth/providers` reported Google enabled; `POST /auth/platform/oauth/google/begin` and `GET /auth/platform/oauth/start` returned a 302 Google authorization URL whose Client ID matches the Owner's newly created Auth Service client and whose callback is exactly `http://localhost:3000/auth/platform/oauth/google/callback`. Values and signed state were not logged.
- **NOT VERIFIED:** Google Cloud Authorized redirect URI configuration, full browser login/callback/token exchange, and existing-user identity continuity. **NOT STARTED:** dedicated Auth Service Meta credential cutover. T039 and T041 remain open until their full acceptance checks complete; T040 documentation correction is complete.
