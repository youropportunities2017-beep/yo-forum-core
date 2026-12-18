# Pending tasks

Verify current implementation before changing anything.
- [ ] Allow authorized chat members and owners to post without pre-approval; preserve server-side permissions, reporting and moderation.
- [ ] Display actual subscriber counts on community headers.
- [ ] Add category selection to community creation/editing.
- [ ] Add administrator-only category management.
- [ ] Test permissions, mobile UI and deployment.

## Closed communities (first-stage group-based access)
- Admin creation preset: closed forum, administrator-only by default; explicitly grant selected existing user groups using the existing permission matrix. No new database migration.
- This is not per-community membership or a join-request workflow; these remain separate requirements.
- Before production use, verify access across direct URLs, search, discovery, profiles, attachments, SEO, cache and moderation. Do not use existing public content as a private venue without reviewing cached copies.
- Youth-facing communities must not be activated until independent safety review, age separation, privacy-safe profiles, reporting, accountable moderation, and server-side blocking of private messaging are in place. Existing private-message code is unchanged; hiding its UI does not disable its API.

## Bidirectional community membership pilot
- Per-community invitation and membership request status, voluntary acceptance/approval, withdrawal/revocation; no change to the global group, no private message or applicant personal details.
- Pilot is disabled by default. Existing admin-created forums have no independent owner role yet; administration is site-admin only. Do not promote ordinary users to admin to give them ownership.
- Block production and youth use: public SEO prerender/generation currently need authoritative access restrictions before any closed community contains real posts. Also review caches, files, quoting, notifications, profile metadata, reporting, safeguarding, and private-message endpoints. No real invitations have been sent.
- Tests must verify unauthenticated access, invitation/request state transitions, revoked member denial, cross-community access, no disclosure of member lists, and owner-specific authorization before broader rollout.

- Draft security hardening: crawler HTML, sitemap, llms.txt and indexing pushes must use current public-only D1 visibility; content-bearing crawler responses bypass shared caches. Restricted boards are deliberately not indexed even when group read access is granted. This is not a complete privacy audit: authenticated read paths, attachments, profile metadata, cache invalidation, and youth safeguarding are still launch blockers. Existing external search-engine copies cannot be retroactively erased by this change.
