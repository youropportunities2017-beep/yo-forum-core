# YO Community — protected initial administrator

The public demo and the closed application API gate are unchanged. Only the new /yo-admin endpoint is enabled after configuration; it displays a protected login and server-rendered Armenian administration panel. It manages real spaces (chat, topic chat, channel), titles and descriptions, topic trees up to three levels, publication drafts, status, pinning and archiving through existing YO services. All action forms require the verified reserved admin's current session and CSRF nonce. List views use cursor pagination. Public reads, registration, posting and the separate upstream APIs remain disabled. Publishing in this panel sets the stored state; it does not expose anything to public visitors until public read integration is separately enabled.

Set YO_ADMIN_PASSWORD as a Cloudflare runtime Secret (unique, at least 16 characters). The existing ADMIN_JWT_SECRET, or JWT_SECRET if no independent admin key is configured, must be a random secret of at least 32 characters. Never store the secrets in git or share them in chat. Remove the old YO_SETUP_SECRET after enabling this route; /yo-setup is disabled when YO_ADMIN_PASSWORD is configured.

A successful password check on a completely empty bbs_user table creates a single reserved YOAdmin account (gid=1) with an internal, non-deliverable .invalid email address and independently random hashed legacy password. It never promotes a member, selects an unrelated administrator, or creates a second account. An existing reserved account must still have gid=1 and no ban. Do not manually repurpose the reserved account.

The endpoint uses the forum's existing signed admin token, a secure HttpOnly SameSite=Strict cookie, a one-hour expiration, token_version and role checks, host-only double-submit CSRF nonce on every POST (including WebViews that omit Origin or send null; explicit cross-origin and cross-site requests still rejected), bounded request body, atomic D1 cache rate limits, and a no-store response. Logout increments the account token version to revoke all current admin tokens. Changing only the secret password does not instantly revoke already issued tokens; use logout or increment the reserved account token version if compromise is suspected.

After deploying via the existing manual GitHub Actions deployment gate:
1. Open HTTPS Worker URL + /yo-admin.
2. Enter the unique configured password. Confirm the protected management page is displayed.
3. Confirm exactly one bbs_user row with username YOAdmin and gid 1.
4. Verify wrong password, unauthorized browser, logout, and existing public demo behavior.
5. Do not open public registration, member posting, or the old admin APIs as part of this milestone.

Local isolated Node/SQLite integration tests exercised provisioning, wrong password, login, duplicate prevention, rate limiting, explicit origin rejection, missing/null Origin with valid CSRF nonce, missing/mismatched nonce rejection, cross-site rejection, logout revocation, and refusal to promote an unrelated member. Local tests also used the actual YO SQL migration for space/topic/message creation, editing, archived visibility, cross-space access rejection, guest mutation blocking, and HTML escaping. Full repository CI and real Worker deployment test are still required.
