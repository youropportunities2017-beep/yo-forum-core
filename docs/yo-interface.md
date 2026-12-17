# YO Community interface refresh

- Mobile-first blue/green YO palette, compact logo header, clear bottom tabs, responsive spacing, light/dark color schemes and focus indicators.
- Home includes the community types (with real counts), categories, rules and statistics. Dedicated chat and channel directory URLs (`/?view=chats`, `/?view=channels`) expose the relevant lists; search and category filters are scoped to that list. Active community rows are marked on desktop.
- The conversation shows its title, subscriber count, role, and separate management disclosures. Topic navigation goes from community directory to selected discussion and back. The main message tools group search, filters, refresh, jump to latest and jump to the verified user's composer.
- Administrator and member composers follow messages. Admin publishing refreshes the same feed without navigating away. Attachment options remain visibly disabled behind their own disclosure.
- Admin profile groups management sections by function. A protected aggregate list of pending topic requests links directly to the matching community's topic management. All ordinary membership and moderation permissions remain server-side.
- Protected member and admin pages share the same responsive visual style. Member account shortcuts, own/scoped communities, moderation and account actions are grouped. No new schema or migration is needed for this UI update.
- Local checks include existing database/logic tests, JS syntax and CSP hash, and a mock-DOM guest/owner/admin navigation smoke test. Real desktop/mobile rendering and deployment CI still need verification.
