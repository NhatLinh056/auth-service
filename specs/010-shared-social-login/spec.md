# Feature 010: Shared social login for client applications

**Status**: Implemented locally; real Google/Meta login and Owner acceptance pending
**Created**: 2026-12-12
**Input**: Make Auth Service the default Google/Facebook OAuth client for many integrated applications, while allowing each app owner to use separate credentials when needed.

## User scenarios and testing

### Story 1 — New application uses Auth Service login (P1)

An application owner registers an app, adds its redirect URI and backend App ID/Token, and can offer one Login button. Auth Service displays the common login page and Google/Facebook options backed by its own platform credentials. The app owner does not need a Google Cloud or Meta developer project for this default route.

**Independent test**: Create a new app, complete the SDK authorization-code handshake, choose Google or Facebook, return to the app with an app-scoped session; repeat with another app and require a fresh method choice.

**Acceptance**:

1. A new app defaults each provider to `SHARED`; the provider is enabled only if the corresponding Auth Service credential is valid and configured. Missing credentials keep it unavailable and the toggle cannot falsely show ready.
2. Google/Meta authorization uses Auth Service's registered OAuth client and Auth Service callback. Provider consent branding accurately identifies Auth Service, while its login page names the requesting app.
3. Each app's redirect allowlist, PKCE, browser-bound state, single-use code, AppToken check and `app_user` token scope remain enforced. Entering a second app requires an explicit login method selection.
4. No provider access token, platform Client Secret, or AppToken reaches the client frontend.

### Story 2 — Existing app and optional app-configured credentials (P1)

An existing app continues to use the Google/Meta OAuth client ID currently stored in its provider row until its owner explicitly chooses the central mode. Owners can switch either provider to `APP_CONFIGURED` and enter a valid Client ID/Secret. This mode says where Auth Service reads credentials, not who owns the provider project or what brand appears: two Google clients in one Cloud project can show the same project branding. Switching modes never deletes stored app-configured credentials.

**Independent test**: Existing configured and incomplete apps retain their current effective status after migration; switch one provider between modes and confirm that the selected client is used.

**Acceptance**:

1. All existing rows are migrated to `APP_CONFIGURED`, including rows with `isEnabled=true` but incomplete credentials; these do not become enabled through fallback.
2. `SHARED` and `APP_CONFIGURED` are explicit per app and per provider. Enabling requires credentials for the selected mode. No automatic fallback when a selected mode is unavailable.
3. The owner UI explains credential source separately from provider project/brand, shows readiness, and never exposes shared secret values. Legacy app-configured credentials remain stored on mode switches.

### Story 3 — Safe identity and public rollout (P2)

The same person can authenticate through Auth Service for multiple apps without cross-app token reuse or account takeover. Operators can assess readiness before public deployment.

**Independent test**: Two apps and both provider modes, invalid redirect, replay, disabled provider, provider outage, email collision, and cross-app token rejection.

**Acceptance**:

1. Shared Google uses the same verified `sub` identity scope as Auth Service Console. Shared Facebook uses the Auth Service Meta App ID scope. A custom Meta App ID keeps its separate scope. Email equality alone never links Users.
2. An OAuth flow binds app, provider, selected mode/client and redirect to signed state; mode changes during the flow fail closed. Existing safe account-link proof remains available.
3. Release notes state that shared credentials concentrate provider outages, reviews and quota on Auth Service. Public deployment requires real provider callbacks, HTTPS, production branding, and an evaluated multi-instance state strategy.

## Functional requirements

- **FR-001**: Keep one Auth Service login UI for all client apps and the existing one-button SDK integration.
- **FR-002**: Resolve effective credentials on the backend from explicit `SHARED` or `APP_CONFIGURED` mode for each app/provider.
- **FR-003**: Preserve Console OAuth and existing app-specific OAuth behavior. Existing apps opt in to shared mode explicitly.
- **FR-004**: Block enable and login if selected credentials are absent, placeholders, invalid, or provider disabled; return a clear status to owner UI without leaking secrets.
- **FR-005**: Keep all eight current Prisma models. Any schema change must be additive, backward-compatible, reviewed before execution, and must not rewrite identity records.
- **FR-006**: Explain that OAuth provider branding comes from the Google Cloud project or Meta app used by the selected client. `APP_CONFIGURED` does not imply a different brand; a separate project/Meta app is needed only when distinct branding is desired.
- **FR-007**: Do not claim automatic creation of Google/Meta Client ID/Secret; custom setup remains manual unless an official supported provisioning API and rights are independently verified.

## Success criteria

- A new app with healthy central provider config can complete real Google/Facebook login without per-app provider credentials.
- Existing apps preserve their effective provider availability after migration.
- Negative tests reject misconfiguration, changed mode, replay, wrong redirect, unsafe email linking and cross-app token reuse.
- Backend/frontend builds and focused tests pass; real provider login is reported separately as PASS or NOT VERIFIED.

## Assumptions and superseded decisions

- Auth Service operates the provider projects and maintains correct public branding, policy, support and privacy links. Client apps trust it as an identity provider.
- This feature supersedes the per-app-only default of Features 006–008, while preserving their app-configured path and Feature 009's safe account-linking rules. Existing Demo/AppSeed credentials may belong to the same Google project and brand as Auth Service; verify by provider configuration before consolidating, without exposing secrets.
- No public deployment, database migration, or changes to real `.env` are authorized by this planning request.
