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
