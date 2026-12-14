# Feature 010 research and decisions

- **Current behavior**: Client-app OAuth reads only each app's `OAuthProvider.clientId/clientSecret`; Console OAuth reads `ACCOUNT_*`. New apps receive disabled provider rows. The public provider list and owner UI currently require credentials stored in each app's row.
- **Decision**: Default new apps to explicit `SHARED`, keep existing rows `APP_CONFIGURED`. This avoids silently enabling legacy rows whose `isEnabled` flag is true but stored credentials are missing. An existing app can use another client in the same Google project and show the same brand; storage mode does not establish brand ownership.
- **Decision**: Reuse the existing Auth Service client-app callback and one-button SDK protocol. Register both Console and client-app callback URLs with the Auth Service Google/Meta projects. OAuth consent branding is set by the selected project/Meta app; distinct branding requires a distinct provider project/app, regardless of where Auth Service stores the credential pair.
- **Decision**: Store mode per app/provider. A central outage makes shared mode unavailable; no fallback to app-configured credentials. Keep app tokens and identity sessions isolated.
- **Open release gate**: Test real Google/Meta login, public branding/review, and concurrency. Existing in-memory OAuth state is unsuitable for unqualified multi-instance claims.

Provider policy references: [Google OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies), [Google Sign in best practices](https://developers.google.com/identity/siwg/best-practices), [Meta Facebook Login overview](https://developers.facebook.com/docs/facebook-login/overview/v2.1).
