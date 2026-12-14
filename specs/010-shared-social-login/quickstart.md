# Feature 010 local acceptance guide

1. Use a test database. Record existing app provider effective status; apply only the approved additive migration and confirm the status is unchanged.
2. Configure Auth Service Google/Meta pairs in backend environment without printing them. Register Console and client-app OAuth callbacks for local port `2410` in the correct provider projects.
3. Register two client applications with distinct redirect allowlists. New providers should show `SHARED` and only become enabled when central configuration is ready.
4. From each app's single Login button, open the common Auth Service UI, choose Google or Facebook, finish login, and verify the returned token belongs only to the requesting app. Enter the second app and explicitly choose a login method again.
5. Change one provider to `APP_CONFIGURED`, add a pair, and verify the selected provider client changes without deleting stored values. If the pair belongs to the same Google project, verify consent branding can stay the same. Check missing config, changed mode during flow, replay, wrong redirect, email collision and cross-app token rejection.
6. Record backend/frontend build output, focused tests and real browser results in this feature's `verification.md`. Mark external provider login `NOT VERIFIED` if it was not completed.
