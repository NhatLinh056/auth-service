# Feature 008: Auth Service public readiness and port 2410

**Status:** In progress. Public deployment awaits the Owner's complete local acceptance and server/domain details.

## Intent and boundaries

Auth Service is the primary identity platform and serves its own Console frontend. Demo Service is an optional client example, with the same integration contract as any other application. Deploying Auth Service must not depend on deploying Demo Service.

| Context | Google/Meta credentials | Login result |
|---|---|---|
| Auth Service Console | Dedicated `ACCOUNT_GOOGLE_*` and `ACCOUNT_FACEBOOK_*` in Auth Service backend environment | Platform session for `User`; no `AppUser` created solely by Console login |
| Client application, including Demo | Dedicated `OAuthProvider` records for that `Application`; `AppID`/`AppToken` are separate service trust credentials | User actively signs in on shared Auth Service page; one-time code returned to that app, then app-scoped session and `AppUser` |

Console and client-app Google/Meta provider callbacks are distinct. Neither flow inherits credentials from the other. New client apps keep social providers disabled until their own credentials are configured. Existing anti-account-takeover, PKCE, state, app-scoped token, and per-app reauthentication rules remain.

## Requirements

- **FR-001:** Auth Service listens on port `2410` by default; `PORT` can override it. Vite's development proxy targets port `2410` by default.
- **FR-002:** `AUTH_PUBLIC_URL` is the externally reachable origin. Production requires an explicit HTTPS origin; the internal listen port does not appear in public OAuth callbacks when behind an HTTPS reverse proxy. Local development can use `http://localhost:2410` for predeployment tests.
- **FR-003:** The production Console frontend is served by Auth Service on the same public origin and uses relative API requests. Copyable integration guidance must derive the Auth Service origin from the browser and derive a client callback from the selected application's allowlist when available; otherwise show a clearly editable HTTPS example. It must not insert `localhost:3000`/`localhost:3001` into a production example.
- **FR-004:** Console Google/Meta credentials are independent of every client app. The previously supplied Google pair belongs to Auth Service; the currently configured Console Facebook pair has not been established as Auth Service-owned and must not be represented as ready for public deployment. No credential value is written to tracked docs or frontend assets.
- **FR-005:** Demo Service remains optional and independently configured. Its development Auth Service default tracks port `2410`; production must receive an explicit Auth Service URL and its own public callback if Demo is deployed.
- **FR-006:** Production CORS must allow only a configured origin list or the Auth Service public origin; credentials must not be reflected to arbitrary origins.
- **FR-007:** Public rollout is a separate gate: Owner supplies public HTTPS domain, reverse proxy/TLS, DB and server configuration after local acceptance; provider redirect allowlists and client-app callbacks are updated exactly. No automatic deployment, migration, seed overwrite, or secret exposure occurs in this feature.

## Acceptance

1. On a clean local configuration without `PORT`, Auth Service binds `2410`; with `AUTH_PUBLIC_URL=http://localhost:2410`, Console Google authorization uses the new Auth Service client and `/auth/platform/oauth/google/callback` on that origin.
2. A production build of the Console contains no hard-coded `localhost:3000`/`localhost:3001` in its integration UI; API calls remain same-origin. The copyable client configuration uses a registered callback or a clearly editable HTTPS placeholder.
3. Console Google/Meta visibility depends only on `ACCOUNT_*`; changing these values cannot enable or mutate a client's `OAuthProvider`. Demo remains optional and the one-button integration still works when configured.
4. Unit/build checks and local browser acceptance are recorded separately from public HTTPS OAuth, which remains `NOT VERIFIED` until the Owner deploys and tests it.

## Constraints

Exactly eight existing models; zero database migration. No account merge by email, no JWT in URL, no Console SSO into client apps. Real `.env`, tokens, passwords, OAuth secrets and AppTokens stay out of Git and reports.
