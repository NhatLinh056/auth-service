# Provider mode API contract

Owner `GET /applications/:id/auth-methods` returns each provider with `credentialMode`, `isEnabled`, `isConfigured` (selected mode), `sharedAvailable`, `hasSecret` (app-configured credential present), and `callbackUrl`. Shared Client ID/Secret are omitted; all Client Secret values are masked. Public provider list continues to return only provider/name/effective enabled.

Owner update accepts `credentialMode?: 'SHARED' | 'APP_CONFIGURED'`, optional `isEnabled`, and app-configured `clientId/clientSecret` fields. Backend validates the *resulting* selected mode and rejects attempts to enable an unavailable provider. A mode switch preserves stored app-configured values. Toggle uses the same validation. Existing endpoints and one-button SDK protocol remain stable.

Error contract: unavailable central config, incomplete custom config, and changed mode during pending OAuth flow produce distinct safe errors; no secret values appear in responses or logs. App owner and System Admin authorization remain mandatory.
