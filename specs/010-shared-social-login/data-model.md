# Feature 010 data model

## Existing model changed additively

`OAuthProvider` gets `credentialMode OAuthCredentialMode @default(APP_CONFIGURED)` where enum values are `APP_CONFIGURED` and `SHARED`. All existing rows resolve to `APP_CONFIGURED` after migration. The new field is independent of `isEnabled`: effective availability requires both `isEnabled=true` and valid credentials in the selected mode. `APP_CONFIGURED` means the credential pair is read from that application's row; it does not assert a distinct provider project, account or brand.

`clientId` and `clientSecret` remain nullable app-configured fields. Switching to `SHARED` does not clear them. Central credentials remain server environment configuration and are not copied into database rows.

No new model, no User/AppUser/OAuthIdentity rewrite, and no destructive migration. Identity resolution for shared login uses existing `OAuthIdentity.providerScope`: Google `platform:google`, Facebook `platform:facebook:<central App ID>`.
