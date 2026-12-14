# Feature 009 verification

Status: code and focused tests checked; real provider login and Account page browser acceptance remain open.

## Read-only findings

- Local database: three client-scope Google identities, none of their Users has a password; zero Console-scope Google identities at inspection time. No personal identifiers were logged.
- The live Auth Service Google authorization uses the dedicated `ACCOUNT_GOOGLE_CLIENT_ID` and `/auth/platform/oauth/google/callback` on port `2410`.
- Google consent branding still depends on the Google Cloud project's Branding settings and is not verified here.

## Checks

- RED: 3 new tests failed before implementation: same-sub Google required a password, ambiguous sub created a User, and a conflicting session was accepted.
- GREEN: focused shared-identity/platform-OAuth tests passed, 3 files / 25 tests. Backend `npm run build` and `npm run lint` passed.
- The first full backend Vitest run exposed a stale source-copy assertion in `login-flow.service.spec.ts`. The link guidance was made actionable in both languages and the assertion was updated to check the actual Account-page route. A RED rerun failed on the new guidance before the copy was changed.
- Final full backend Vitest run: 34 files / 460 tests passed. Frontend production build passed; it emitted the existing bundle-size warning. Local provider availability endpoint returned enabled for both Google and Facebook.
- No database write, seed, migration, real Google/Facebook callback or public deployment was performed.

## Browser acceptance still required

1. Fix Auth Service Google Cloud project Branding to `Auth Service System`; ensure the dedicated Client ID and port `2410` callback remain configured.
2. Sign in at `http://localhost:2410/` with a Google account already linked through an application. Confirm the Console signs in as the same User without asking for a nonexistent password.
3. At `/console/account`, optionally set a password if the account email is verified, then use **Linked sign-in methods → Link Facebook** while signed in. Confirm the dedicated Auth Service Meta app is used. If the Facebook identity already belongs to another User, stop for a reviewed account merge; do not merge by email.
