# YO Community — communication engine

Status: proposed implementation contract, not deployed.

## Alpha scope
One space model with kinds `chat`, `topic_chat`, `channel`. Public visitors read published spaces and messages only. Registration and member posting remain disabled until explicitly enabled and tested. No direct messages, media upload, payments or external login in this phase.

## Data model
Reuse upstream accounts and authentication. Inspect upstream forum/thread/post models before choosing reuse versus separate tables; do not duplicate identities. Spaces have stable ID, kind, title, description, slug, visibility, status, sort order and timestamps. Topic nodes belong to exactly one topic_chat; parent must belong to the same space; maximum three topic levels, no cycles. Messages belong to a space and optionally a topic; author is server-derived, never supplied as authority by the client. Channels accept publishing only by authorized staff. Use pagination, soft moderation and audit records. All public reads exclude drafts, hidden spaces and removed messages.

## Permissions
Guest: public read only. Member (future): read and post to enabled chats, never create spaces. Scoped moderator: moderate assigned spaces only; channel publishing requires explicit grant. Administrator: create/configure spaces, assign permissions, publish and moderate. Deny by default on missing configuration or unknown role. Validate scope and identity server-side on every write; UI hiding is not authorization. Do not expose private email, credentials or internal moderation records in public responses.

## Delivery order
1. Inspect upstream schema and routes; decide minimal reuse and migration plan.
2. Implement read model, space/topic constraints and public listing with pagination.
3. Implement permission checks and tests for guest, member, scoped moderator and admin; leave registration disabled.
4. Build Armenian mobile-first navigation and message views.
5. Resolve administrator bootstrap before opening public routes; test production bindings and deployment.

## Acceptance tests
Guest cannot write via any API; channel member cannot publish; moderator cannot act outside assigned scope; invalid or cross-space topic parents and depth >3 rejected; hidden data never returned; anonymous requests never see private account data; migrations preserve existing accounts and content. No production deployment until checks pass.
