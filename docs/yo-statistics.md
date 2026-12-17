# YO Community aggregate statistics

The public page has a collapsible "Համայնքը թվերով" section. It fetches only aggregate counts on demand from GET /api/yo/stats; browser caching is limited to 60 seconds. Public space/topic/message counts respect publication, visibility, ancestor visibility and active member authors. Moderator counts are distinct people within each role (a person may hold both roles). No pending accounts, private spaces, user identifiers or report data are exposed.

The separately authenticated admin panel (?panel=stats) includes the public counts and internal totals for pending registrations, suspended accounts, draft/archived spaces, pending member messages and open reports. An owner count will be added once the ownership workflow is implemented.

Requires the existing migrations through 1003; no new migration for statistics.
