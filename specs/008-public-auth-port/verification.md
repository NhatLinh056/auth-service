# Feature 008 verification

Status: local implementation checked; Owner browser acceptance and public HTTPS deployment remain open.

## PASS — local checks on 2026-12-12

- `auth-service`: focused Vitest suite (`oauth-public-url`, platform OAuth service, provider configuration policy): 3 files / 41 tests passed. `npm run build` and `npm run lint` passed.
- `auth-service/frontend`: production `npm run build` passed and produced the current asset in `auth-service/public/`. `npm run lint` exited 0 with existing React effect warnings. The current JS asset contains no `localhost:` string and no supplied OAuth Secret prefix; the SDK example has an editable HTTPS callback placeholder.
- `demo-service`: `npm run build` passed; focused controller/client tests: 2 files / 8 tests passed.
- Live local Auth Service on `2410`: `/health` and `/` returned HTTP 200. Google provider was enabled; `/begin` followed by `/start` returned HTTP 302 to Google with the Owner's Auth Service Client ID and exact `http://localhost:2410/auth/platform/oauth/google/callback`. Neither full URL, code, state, nor secret was recorded.
- Rechecked after the Owner changed Google branding: the live `/auth/platform/oauth/google/start` redirect still carries the dedicated Auth Service Client ID and platform callback. A read-only comparison found different Auth Service and Demo Google Client IDs with the **same project-number prefix**, strongly indicating that both clients were created in the same Google Cloud project. Confirm in **Google Auth Platform → Clients**. Separate client IDs in one project share project-level consent branding. Google can also keep a saved brand change as Draft until it is verified and published. To retain distinct Auth/Demo brand names, create the Auth Service Web OAuth client in its own Google Cloud project, then replace only `ACCOUNT_GOOGLE_*` and register the platform callback there.
- Live local Demo Service on `3001`: its ignored `.env` was changed only to target `http://localhost:2410`; `/status` returned `ONLINE` and handshake `SUCCESS`; the one-button `/auth/login` returned HTTP 302 to the shared Auth Service screen at `http://localhost:2410/?signin=...`. Demo is optional and its own AppID/AppToken and OAuthProvider records were not changed.
- Read-only database audit found zero Console users linked to the old `ACCOUNT_FACEBOOK_CLIENT_ID` scope and zero Facebook-only users on that scope. No database write, seed, or migration was performed. The Owner will enter the dedicated Auth Service Meta pair; current Facebook Console credentials are not accepted as public-ready.
- The same read-only inventory found legacy `Scale` provider rows with raw `isEnabled=true` but no Client ID/Secret. The current API sanitization treats them as unavailable; no provider row was changed. Resolve this separately if `Scale` is intended to use social login before public rollout.

## NOT VERIFIED / held

- Full browser Google callback and account creation/linking after the port change. Register `http://localhost:2410/auth/platform/oauth/google/callback` in the new Auth Service Google Web client before this test; the old `:3000` URI is insufficient.
- Google consent-screen name `Auth Service System` is NOT VERIFIED. The live Console redirect uses the dedicated Auth Service Client ID and `/auth/platform/oauth/google/callback`; a displayed `Demo Auth Service` name must be corrected in the Google Cloud project's Auth Platform Branding, not in the frontend or the OAuth client label. If Demo shares that Google Cloud project, split projects to keep separate branding.
- Full browser Facebook Console login after the Owner enters the dedicated Meta pair and registers `http://localhost:2410/auth/platform/oauth/facebook/callback`.
- Manual Console Quickstart copy interaction and responsive browser review. The generated bundle and callback selection code were checked, but no authenticated browser interaction was performed.
- Public HTTPS domain, reverse proxy, provider allowlists, cross-origin CORS behavior in a deployed server, production cookies and full client-app OAuth. These require Owner's server/domain details and local acceptance before T009.
