# Feature 009: Link Auth Service Google login to an existing Google identity

## Problem

The local database contains client-application Google identities whose Users have no password. Auth Service Console uses a different Google OAuth client and identity scope. Its first login finds the same email but requests an existing password, which those Users cannot provide.

## Requirements

- When Auth Service receives a verified Google identity with a `sub` already bound to exactly one User in another Google identity scope, link the new Console identity to that same User and sign in. Preserve User role, tenant, AppUser records and password state.
- If that `sub` belongs to multiple Users, refuse automatic linking. If no matching `sub` exists, retain existing account-link proof requirements for email collisions.
- A live platform session for a different User must not override the `sub` ownership proof.
- Facebook identities remain scoped to their Meta app. Do not link by matching Facebook email or create a password from an unverified email claim.
- After a successful Google Console login, the existing Account page allows the authenticated User to set a password when their email is verified. Password creation is optional; Google login does not require it.
- Provider consent-screen names are configured in Google/Meta developer consoles. Auth Service Console uses `ACCOUNT_*`; client app login uses its own `OAuthProvider` records.

## Acceptance

1. Same Google `sub` across app and Console scopes links one User without password and without creating another User.
2. Different Google `sub` with the same email still requires proof.
3. Ambiguous old Google `sub` and conflicting platform session are rejected.
4. No Facebook email auto-merge, database migration, seed or credential exposure.
