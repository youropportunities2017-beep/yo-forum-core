# YO Community — text-only alpha release readiness

The scope is deliberately frozen: public directories, chats, flat topics, channels, categories, subscription counts, protected account and administrator access, scoped moderation, and text-only member interactions. Attachments, direct messages, push notifications and private member-only communities are not included.

## Final polish

- The public directory no longer shows false zero counts while loading or after an error. A failed listing can be retried and restores the requested URL; failed topic loads no longer remain stuck on a loading notice and can be retried without losing the community.
- Public information can be retried on failure. Default guide now matches the implemented direct chat posting and reviewed channel posting policy. Default rules reinforce not sharing personal/contact information and reporting concerning content. Any administrator-customized information stored in D1 remains unchanged.
- No database migrations or seed changes are required. The new UI smoke test covers content-security-policy hash, loading/error indicators, and directory/topic retries, and is included in CI.

## Release gate

1. Keep deploying from development/yo-forum-alpha. Run CI and require passing typecheck, tests, lint, schema and migration dry-run. Deploy without seed; no migrations are needed by this patch.
2. Verify public home, chat and channel listing, topic navigation, search, and visible-only subscriber counts; verify signed-out visitors can read but cannot post or see administration.
3. Before inviting a wider audience, use an approved test member and administrator to test sign-in, joining/leaving, writing/replying, reporting, moderation, and member suspension end-to-end. Verify no private account identifiers are exposed; check the layout on an actual mobile device.
4. Review current registration and posting switches, public community rules and moderator availability. Do not open registration or posting automatically just because a deployment succeeds.
5. Publish the Blogger navigation link only after the maintainer accepts the above checks. Keep unsupported features disabled.
