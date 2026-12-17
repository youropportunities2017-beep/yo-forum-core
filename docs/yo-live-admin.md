# Live community administration and member participation

- The existing protected YO admin login enables a live admin toolbar on public communities. Guests and ordinary members never receive an admin context or administration controls.
- `GET /api/yo/admin-context` requires a valid current admin session; its response is not cacheable and supplies a separate short-lived CSRF nonce. Mutations use same-origin POST with that nonce, secure cookies, freshly verified account identity and scope checks.
- Live controls publish in visible chats, topics and channels as Ադմին (YOAdmin), edit the administrator's own messages, pin/unpin or hide public messages, edit community title/description/category, hide/archive a community, and create/hide/archive visible topics. Advanced administration remains in the existing protected admin panel. There are no permanent deletion or upload controls.
- Approved ordinary members can write immediately in a public chat or visible topic only while subscribed. Community owners retain their posting rights without requiring a subscription. The global member posting switch and account-state checks still apply. Subscription is checked inside the INSERT, so leaving immediately prevents further ordinary posts. Other users can read public messages. Channel posting remains limited to authorized channel publishers and existing moderation workflow.
- No new migration beyond the category/subscription migration 1005. Apply outstanding migrations before deploying this version; do not reseed.
- Campaigns and advertising are separate future features, not part of this change.

## Interactive administrator account page

- The bottom "My Page" entry resolves the dedicated administrator session server-side at `/yo-account`, giving a valid administrator precedence over a coexisting member session, and otherwise directing to the member page.
- The protected admin login supports `/yo-admin?return=profile`; after successful authentication it opens `/?view=admin` within the community shell. The ordinary member login and account page explicitly link to this administrator sign-in.
- The profile shows authenticated-only real pending/active account, report, publication, community request and space totals; registration and member posting switches, community creation, public community navigation, logout, and direct access to every full admin panel. Detailed forms remain in the existing protected dashboard. No administrative controls appear based on the URL alone.
- The profile summary is private, no-store and only available to the dedicated verified admin; account checks and CSRF validation also protect the quick actions. Logout invalidates the existing admin token without signing the separate member account out.
- No new database migration is required. Apply any previously outstanding migrations (including 1007); never reseed on an existing deployment.
