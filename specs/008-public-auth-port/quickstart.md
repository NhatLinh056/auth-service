# Feature 008 validation and public rollout guide

## Local acceptance first

1. In ignored `auth-service/.env`, set `PORT=2410` and `AUTH_PUBLIC_URL=http://localhost:2410`. Keep the dedicated Auth Service Google pair in `ACCOUNT_GOOGLE_*`. The Owner will enter a dedicated Auth Service Meta pair in `ACCOUNT_FACEBOOK_*`; until then, Facebook Console login is not accepted as verified.
2. In the Google Web OAuth client for Auth Service, add the exact local callback `http://localhost:2410/auth/platform/oauth/google/callback`. The old `:3000` callback cannot serve this new local flow. For Auth Service's Meta app, add `http://localhost:2410/auth/platform/oauth/facebook/callback` when its pair is installed.
   In the Google Cloud project containing `ACCOUNT_GOOGLE_CLIENT_ID`, set **Google Auth Platform → Branding → App name** to `Auth Service System` (or the final public product name). Check **Draft Branding** against **Published Branding**; a saved name may require **Verify Branding** and **Publish branding** before users see it. OAuth client names do not set the Google consent-screen name. The current Auth Service and Demo Google Client IDs have the same project-number prefix; confirm whether both appear under the same **Google Auth Platform → Clients** project. If they do and both must retain different consent names, create a separate project and new Web OAuth client for Auth Service. Replace only `ACCOUNT_GOOGLE_*` with the new Auth credentials and register the platform callback; leave Demo's `OAuthProvider` record intact. For Meta, set the dedicated Auth Service app's **Settings → Basic → Display Name** to the same product name.
3. Start Auth Service and open `http://localhost:2410`. Test email/password, Google and (after dedicated Meta setup) Facebook Console sign-in and `/console/account` linking. Confirm an application login still starts from its own one-button route, opens the shared Auth Service screen, and requires active method selection.
4. Run `npm --prefix auth-service/frontend run build`, `npm --prefix auth-service run build`, `npm --prefix demo-service run build`, and focused tests. Inspect the built Console and copied Quickstart guidance for stray `localhost:3000`/`localhost:3001` strings.

## Separate credentials and callbacks

| Purpose | Secret location | Provider callback |
|---|---|---|
| Auth Service Console Google/Meta | Auth Service backend `ACCOUNT_*` | `${AUTH_PUBLIC_URL}/auth/platform/oauth/{provider}/callback` |
| Optional client app, including Demo | That application's `OAuthProvider` record | `${AUTH_PUBLIC_URL}/auth/oauth/{provider}/callback` |
| Client app return after Auth Service login | Client app backend AppID/AppToken; callback in its `Application.allowedRedirectUris` | `https://<app-domain>/auth/callback` (or a registered local URI during development) |

The Auth Service root login (`/`, without `signin`) uses `ACCOUNT_*`. A client login (`/?signin=...`) uses that application's `OAuthProvider` credentials; seeing a Demo application name there is expected. Google and Meta set their own consent-screen branding outside this repository.

Never put provider secrets or AppToken in the Console frontend, SDK example, Git, or this document. The Console must not reuse a client app's Google/Meta keys.

## Public rollout after Owner acceptance

1. Obtain the actual HTTPS Auth Service domain and TLS/reverse proxy configuration from the Owner. Configure proxy `443 -> 127.0.0.1:2410` and keep `2410` as the internal service port.
2. Set `NODE_ENV=production`, `PORT=2410`, `AUTH_PUBLIC_URL=https://<auth-domain>`, database and secret variables on the server. Configure `CORS_ORIGIN` only for a required browser origin; without it, production CORS is restricted to the Auth Service public origin.
3. Build the frontend into `auth-service/public/` and build the NestJS backend. Start the built backend, verify `/health`, Console assets, and that API calls use the same HTTPS origin. Do not require Demo Service on this server.
4. Add exact public Console callbacks at the Auth Service Google/Meta clients. For each independently deployed client app, add its own provider callback at its own Google/Meta app and its final HTTPS return URI to `Application.allowedRedirectUris`.
5. Test real browser login from the public HTTPS origin, callback, account linking, application login, logout, and rejected cross-app/token cases. Record each as `PASS`, `NOT RUN`, or `NOT VERIFIED`; public deployment is not complete from a local build alone.
