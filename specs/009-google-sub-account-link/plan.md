# Feature 009 plan

1. Add focused failing tests to `shared-identity.platform.spec.ts` for same-sub linking and rejection paths.
2. In `SharedIdentityService.resolveIdentityUser`, only for verified Google, look up existing Google OAuth identities by `providerUserId` across scopes. Accept exactly one distinct `userId`; refuse multiple Users and a conflicting proven session. Continue the current transaction and create the Console identity for that User.
3. Keep the existing email/password proof path when there is no matching Google `sub`. Keep Facebook behavior and Account password policy unchanged.
4. Run focused and backend checks. Browser Google/Meta branding and full provider callbacks remain separate manual verification.

No new model, migration, dependency, seed, client credential or public deployment.
