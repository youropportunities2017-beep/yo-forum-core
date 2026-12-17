# YO Community moderation preview

Apply migration 1002_yo_moderation.sql before running the preview. It is additive and leaves existing content, accounts, and settings intact. No seed or destructive resets.

- Registration and posting are separate switches; member posting defaults to closed. Only active, approved members can submit to published public chats or visible topics. New chat and visible-topic messages from approved accounts are published immediately while the posting switch is open. Channel posting remains restricted to authorized owners/moderators; channel submissions are drafts until review. Existing drafts are unchanged. The posting rate limit and report/hide workflows remain in force.
- Administrator: /yo-admin?panel=moderation (posting switch, pending posts and reports); /yo-admin?panel=roles (assign/revoke a moderator for one space).
- Moderators use /yo-member?view=moderation, have no admin access and cannot approve their own messages, alter accounts or manage staff posts. Report moderation of staff posts goes to the administrator.
- Public messages can be reported by approved members; only moderators of the relevant space and the administrator see the applicable queue. Member handles are public on approved posts. No private messaging or attachments.
- Public share URLs use only public numeric space/topic IDs. Reload, browser back and share actions preserve location. The original YO logo is used for the favicon.
- Before opening registration or posting to a real audience, verify the complete workflow with two test member accounts and the administrator, establish a staffed moderation process, review the community rules and keep personal/contact information out of public posts. Do not open posting if moderation isn't available. The public preview is not a security audit.
- Login from an anonymous compose/report link takes the user to their account; reopen the discussion/report after login.

- Admin console messages in public chats and fully visible topics are published directly; admin channel messages and non-public content still begin as drafts. No database migration is required for this change. The existing posting switch is not automatically enabled.

- Media placeholders: message composers reserve disabled file and image controls; admin creation/editing and owner/global-moderator management reserve a disabled community-photo control; local moderator roles alone do not expose the photo control. Public community lists and headers display a neutral empty avatar. No upload input, network request, URL attachment, migration or R2 dependency is introduced.
